package com.khamebox.fitness;

import android.content.res.AssetManager;
import java.io.BufferedInputStream;
import java.io.BufferedOutputStream;
import java.io.ByteArrayOutputStream;
import java.io.Closeable;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Servidor HTTP mínimo dentro de la app: sirve el juego (assets/www) al WebView y entrega /ws a quien lo gestione.
 * Servirlo desde 127.0.0.1 hace que Android lo considere origen seguro y permita la cámara sin certificados.
 */
public final class LocalServer implements Closeable {
    /** Conexión genérica: da igual que llegue por WiFi (TCP) o por Bluetooth (RFCOMM). */
    public static final class Conn implements Closeable {
        public final InputStream in;
        public final OutputStream out;
        public final boolean local;
        private final Closeable owner;

        public Conn(InputStream in, OutputStream out, boolean local, Closeable owner) {
            this.in = new BufferedInputStream(in, 16384);
            this.out = new BufferedOutputStream(out, 16384);
            this.local = local;
            this.owner = owner;
        }

        @Override public void close() {
            try { owner.close(); } catch (IOException ignored) { }
        }
    }

    public interface WebSocketHandler {
        /** Bloquea mientras dure la conexión. `head` es la petición HTTP original completa. */
        void handle(Conn conn, Map<String, String> headers, byte[] head) throws IOException;
    }
    public interface Info { String json(); }
    public interface Detector { /** null si este aparato no puede. */ byte[] detect(byte[] rgba, int width, int height); }

    /** Cámara nativa en /camera; solo para el propio aparato. */
    public volatile WebSocketHandler camera;
    /** Detección del cuerpo en /pose; solo para el propio aparato. */
    public volatile Detector body;
    /** Sirve también el juego a la red de casa, no solo el canal de datos. */
    public volatile boolean shared;
    /** Página que ve quien entra por «/» desde la red. */
    public volatile String home;
    private final AssetManager assets;
    private final WebSocketHandler ws;
    private final Info info;
    private final ServerSocket server;
    private final ExecutorService pool = Executors.newCachedThreadPool();

    public LocalServer(AssetManager assets, boolean lan, int[] ports, WebSocketHandler ws, Info info) throws IOException {
        this.assets = assets;
        this.ws = ws;
        this.info = info;
        this.server = bind(lan ? null : InetAddress.getByName("127.0.0.1"), ports);
        pool.execute(this::acceptLoop);
    }

    private static ServerSocket bind(InetAddress address, int[] ports) throws IOException {
        IOException last = null;
        for (int port : ports) {
            try {
                ServerSocket s = new ServerSocket();
                s.setReuseAddress(true);
                s.bind(new InetSocketAddress(address, port));
                return s;
            } catch (IOException e) {
                last = e;
            }
        }
        throw last;
    }

    public int port() { return server.getLocalPort(); }

    private void acceptLoop() {
        while (!server.isClosed()) {
            try {
                Socket s = server.accept();
                s.setTcpNoDelay(true); // cada pose sale al momento, sin esperar a juntar paquetes
                serve(new Conn(s.getInputStream(), s.getOutputStream(), s.getInetAddress().isLoopbackAddress(), s));
            } catch (IOException e) {
                if (server.isClosed()) return;
            }
        }
    }

    public void serve(Conn conn) {
        pool.execute(() -> {
            try {
                while (handle(conn)) { /* keep-alive */ }
            } catch (IOException | RuntimeException ignored) {
                // cliente desconectado o petición mal formada
            } finally {
                conn.close();
            }
        });
    }

    private boolean handle(Conn c) throws IOException {
        byte[] head = readHead(c.in);
        if (head == null) return false;
        String[] lines = new String(head, StandardCharsets.ISO_8859_1).split("\r\n");
        String[] request = lines[0].split(" ");
        Map<String, String> headers = new HashMap<>();
        for (int i = 1; i < lines.length; i++) {
            int k = lines[i].indexOf(':');
            if (k > 0) headers.put(lines[i].substring(0, k).trim().toLowerCase(Locale.ROOT), lines[i].substring(k + 1).trim());
        }
        String path = request.length > 1 ? request[1].split("\\?")[0] : "/";
        if (path.equals("/ws")) {
            ws.handle(c, headers, head);
            return false;
        }
        if (path.equals("/pose") && request[0].equals("POST") && c.local && body != null) {
            int size = Integer.parseInt(headers.getOrDefault("content-length", "0"));
            if (size < 0 || size > 4_000_000) return false;
            byte[] image = new byte[size];
            new java.io.DataInputStream(c.in).readFully(image);
            byte[] pose = body.detect(image, Integer.parseInt(headers.getOrDefault("x-width", "0")), Integer.parseInt(headers.getOrDefault("x-height", "0")));
            respond(c, pose == null ? 503 : 200, "application/x-pose", pose == null ? new byte[0] : pose, false);
            return true;
        }
        // Desde la red solo se acepta el canal del juego; los archivos son para el propio aparato.
        if (!(c.local || shared) || !request[0].equals("GET")) {
            respond(c, 403, "text/plain", new byte[0], false);
            return false;
        }
        if (path.equals("/camera") && camera != null && c.local) {
            camera.handle(c, headers, head);
            return false;
        }
        if (path.equals("/api/info")) {
            respond(c, 200, "application/json", info.json().getBytes(StandardCharsets.UTF_8), false);
            return true;
        }
        if (path.equals("/") && home != null) {
            c.out.write(("HTTP/1.1 302 Found\r\nLocation: " + home + "\r\nCache-Control: no-store\r\nContent-Length: 0\r\n\r\n").getBytes(StandardCharsets.ISO_8859_1));
            c.out.flush();
            return true;
        }
        path = path.equals("/") ? "/index.html" : URLDecoder.decode(path, "UTF-8");
        byte[] body = path.contains("..") ? null : asset("www" + path);
        if (body == null && path.lastIndexOf('.') <= path.lastIndexOf('/')) {
            path = "/index.html";
            body = asset("www/index.html");
        }
        if (body == null) respond(c, 404, "text/plain", new byte[0], false);
        else respond(c, 200, mime(path), body, path.startsWith("/assets/"));
        return true;
    }

    private static byte[] readHead(InputStream in) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream(1024);
        int state = 0;
        int b;
        while ((b = in.read()) >= 0) {
            out.write(b);
            state = b == (state % 2 == 0 ? '\r' : '\n') ? state + 1 : b == '\r' ? 1 : 0;
            if (state == 4) return out.toByteArray();
            if (out.size() > 16384) throw new IOException("cabecera demasiado larga");
        }
        return null;
    }

    private byte[] asset(String name) {
        try (InputStream in = assets.open(name)) {
            ByteArrayOutputStream out = new ByteArrayOutputStream(Math.max(32768, in.available()));
            byte[] buf = new byte[32768];
            for (int n; (n = in.read(buf)) > 0; ) out.write(buf, 0, n);
            return out.toByteArray();
        } catch (IOException e) {
            return null;
        }
    }

    private static void respond(Conn c, int status, String type, byte[] body, boolean cache) throws IOException {
        String head = "HTTP/1.1 " + status + (status == 200 ? " OK" : " Error") + "\r\nContent-Type: " + type
            + "\r\nContent-Length: " + body.length + "\r\nCache-Control: " + (cache ? "max-age=31536000, immutable" : "no-cache")
            // Solo se habla con este servidor: MediaPipe intentaría mandar estadísticas de uso a Google.
            + "\r\nContent-Security-Policy: connect-src 'self' ws: wss: blob: data:"
            + "\r\nX-Content-Type-Options: nosniff\r\n\r\n";
        c.out.write(head.getBytes(StandardCharsets.ISO_8859_1));
        c.out.write(body);
        c.out.flush();
    }

    private static String mime(String path) {
        String ext = path.substring(path.lastIndexOf('.') + 1);
        switch (ext) {
            case "html": return "text/html; charset=utf-8";
            case "js": return "text/javascript; charset=utf-8";
            case "css": return "text/css; charset=utf-8";
            case "wasm": return "application/wasm";
            case "svg": return "image/svg+xml";
            case "woff2": return "font/woff2";
            case "glb": return "model/gltf-binary";
            case "webp": return "image/webp";
            case "webmanifest": return "application/manifest+json";
            default: return "application/octet-stream";
        }
    }

    @Override public void close() {
        try { server.close(); } catch (IOException ignored) { }
        pool.shutdownNow();
    }
}
