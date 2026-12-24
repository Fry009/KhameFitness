package com.khamebox.fitness;

import android.content.SharedPreferences;
import java.io.BufferedInputStream;
import java.io.DataInputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.net.DatagramPacket;
import java.net.DatagramSocket;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.Socket;
import java.net.SocketTimeoutException;
import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.security.cert.X509Certificate;
import java.util.Collections;
import java.util.LinkedHashSet;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import javax.net.ssl.SSLContext;
import javax.net.ssl.TrustManager;
import javax.net.ssl.X509TrustManager;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Abre el juego en el navegador de una tele LG (webOS) sin escribir la dirección: la busca en la red
 * y usa su mando a distancia por WiFi. La primera vez la tele pregunta si se permite.
 */
final class LgTv {
    private static final String SERVICE = "urn:lge-com:service:webos-second-screen:1";
    private final SharedPreferences keys;
    /** idle, searching, accept (hay que aceptar en la tele), done, none, denied, error. */
    volatile String state = "idle";

    LgTv(SharedPreferences keys) { this.keys = keys; }

    void open(String url) {
        if (state.equals("searching") || state.equals("accept")) return;
        state = "searching";
        new Thread(() -> {
            try {
                Set<InetAddress> found = search();
                if (found.isEmpty()) found = sweep(url);
                String result = "none";
                for (InetAddress tv : found) {
                    result = launch(tv, url);
                    if (result.equals("done")) break;
                }
                state = result;
            } catch (IOException e) {
                state = "error";
            }
        }, "tele-lg").start();
    }

    /** SSDP: se pregunta a toda la red quién es una tele LG. */
    private static Set<InetAddress> search() throws IOException {
        Set<InetAddress> found = new LinkedHashSet<>();
        byte[] ask = ("M-SEARCH * HTTP/1.1\r\nHOST: 239.255.255.250:1900\r\nMAN: \"ssdp:discover\"\r\nMX: 2\r\nST: " + SERVICE + "\r\n\r\n")
            .getBytes(StandardCharsets.US_ASCII);
        try (DatagramSocket s = new DatagramSocket()) {
            s.setSoTimeout(700);
            InetAddress group = InetAddress.getByName("239.255.255.250");
            long end = System.currentTimeMillis() + 4500;
            for (int i = 0; System.currentTimeMillis() < end; i++) {
                if (i % 2 == 0) s.send(new DatagramPacket(ask, ask.length, group, 1900));
                try {
                    DatagramPacket p = new DatagramPacket(new byte[2048], 2048);
                    s.receive(p);
                    String answer = new String(p.getData(), 0, p.getLength(), StandardCharsets.ISO_8859_1);
                    if (answer.contains(SERVICE) && p.getAddress().isSiteLocalAddress()) {
                        found.add(p.getAddress());
                        end = Math.min(end, System.currentTimeMillis() + 700);
                    }
                } catch (SocketTimeoutException ignored) { }
            }
        }
        return found;
    }

    /** Hay routers que no dejan pasar la búsqueda: se prueba el puerto del mando en cada dirección de la WiFi. */
    private static Set<InetAddress> sweep(String url) throws IOException {
        Set<InetAddress> found = Collections.synchronizedSet(new LinkedHashSet<>());
        String net = java.net.URI.create(url).getHost();
        net = net.substring(0, net.lastIndexOf('.') + 1);
        ExecutorService pool = Executors.newFixedThreadPool(48);
        for (int i = 1; i < 255; i++) {
            final String host = net + i;
            pool.execute(() -> {
                try (Socket s = new Socket()) {
                    s.connect(new InetSocketAddress(host, 3001), 600);
                    found.add(InetAddress.getByName(host));
                } catch (IOException ignored) { }
            });
        }
        pool.shutdown();
        try { pool.awaitTermination(8, TimeUnit.SECONDS); } catch (InterruptedException e) { throw new IOException(e); }
        return found;
    }

    private String launch(InetAddress tv, String url) {
        String id = "lg-" + tv.getHostAddress();
        try (Socket s = connect(tv)) {
            DataInputStream in = new DataInputStream(new BufferedInputStream(s.getInputStream()));
            OutputStream out = s.getOutputStream();
            out.write(("GET / HTTP/1.1\r\nHost: " + tv.getHostAddress() + "\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n"
                + "Sec-WebSocket-Key: S2hhbWVCb3hGaXRuZXNzIQ==\r\nSec-WebSocket-Version: 13\r\n\r\n").getBytes(StandardCharsets.US_ASCII));
            out.flush();
            StringBuilder head = new StringBuilder();
            while (head.indexOf("\r\n\r\n") < 0) {
                head.append((char) in.readUnsignedByte());
                if (head.length() > 4096) return "error";
            }
            if (!head.toString().startsWith("HTTP/1.1 101")) return "error";

            JSONObject manifest = new JSONObject("{\"manifestVersion\":1,\"permissions\":[\"LAUNCH\",\"LAUNCH_WEBAPP\"]}");
            JSONObject hello = new JSONObject().put("forcePairing", false).put("pairingType", "PROMPT").put("manifest", manifest);
            String known = keys.getString(id, null);
            if (known != null) hello.put("client-key", known);
            send(out, new JSONObject().put("type", "register").put("id", "hola").put("payload", hello));
            s.setSoTimeout(60_000); // tiempo para coger el mando y aceptar
            while (true) {
                JSONObject m = read(in, out);
                String type = m.optString("type");
                JSONObject payload = m.optJSONObject("payload");
                if (type.equals("registered")) {
                    if (payload != null) keys.edit().putString(id, payload.optString("client-key")).apply();
                    s.setSoTimeout(8000);
                    send(out, new JSONObject().put("type", "request").put("id", "abrir").put("uri", "ssap://system.launcher/open")
                        .put("payload", new JSONObject().put("target", url)));
                } else if (type.equals("error")) {
                    return m.optString("error").startsWith("403") ? "denied" : "error";
                } else if (m.optString("id").equals("abrir")) {
                    return payload != null && payload.optBoolean("returnValue", true) ? "done" : "error";
                } else if (payload != null && payload.has("pairingType")) {
                    state = "accept";
                }
            }
        } catch (IOException | JSONException e) {
            return state.equals("accept") ? "denied" : "error";
        }
    }

    /** Las teles nuevas solo admiten TLS, con un certificado que firma la propia LG para cada aparato. */
    private static Socket connect(InetAddress tv) throws IOException {
        try {
            TrustManager any = new X509TrustManager() {
                @Override public void checkClientTrusted(X509Certificate[] c, String a) { }
                @Override public void checkServerTrusted(X509Certificate[] c, String a) { }
                @Override public X509Certificate[] getAcceptedIssuers() { return new X509Certificate[0]; }
            };
            // Solo para esta conexión, dentro de casa: lo único que se envía es la dirección del juego.
            SSLContext tls = SSLContext.getInstance("TLS");
            tls.init(null, new TrustManager[] {any}, new SecureRandom());
            Socket plain = new Socket();
            plain.connect(new InetSocketAddress(tv, 3001), 3000);
            plain.setSoTimeout(5000);
            return tls.getSocketFactory().createSocket(plain, tv.getHostAddress(), 3001, true);
        } catch (IOException | java.security.GeneralSecurityException e) {
            Socket s = new Socket();
            s.connect(new InetSocketAddress(tv, 3000), 3000);
            s.setSoTimeout(5000);
            return s;
        }
    }

    private static void send(OutputStream out, JSONObject json) throws IOException { frame(out, 1, json.toString().getBytes(StandardCharsets.UTF_8)); }

    private static void frame(OutputStream out, int opcode, byte[] data) throws IOException {
        java.io.ByteArrayOutputStream b = new java.io.ByteArrayOutputStream();
        b.write(0x80 | opcode);
        if (data.length < 126) b.write(0x80 | data.length);
        else {
            b.write(0x80 | 126);
            b.write(data.length >> 8);
            b.write(data.length);
        }
        byte[] mask = new byte[4];
        new SecureRandom().nextBytes(mask);
        b.write(mask);
        for (int i = 0; i < data.length; i++) b.write(data[i] ^ mask[i & 3]);
        out.write(b.toByteArray());
        out.flush();
    }

    private static JSONObject read(DataInputStream in, OutputStream out) throws IOException, JSONException {
        while (true) {
            int opcode = in.readUnsignedByte() & 15;
            int len = in.readUnsignedByte() & 127;
            if (len == 126) len = in.readUnsignedShort();
            else if (len == 127) throw new IOException("mensaje demasiado largo");
            byte[] data = new byte[len];
            in.readFully(data);
            if (opcode == 8) throw new IOException("cerrada por la tele");
            if (opcode == 9) frame(out, 10, data);
            if (opcode == 1) return new JSONObject(new String(data, StandardCharsets.UTF_8));
        }
    }
}
