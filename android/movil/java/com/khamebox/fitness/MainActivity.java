package com.khamebox.fitness;

import android.Manifest;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.BluetoothManager;
import android.bluetooth.BluetoothSocket;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.net.nsd.NsdManager;
import android.net.nsd.NsdServiceInfo;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.WebView;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.NetworkInterface;
import java.net.Socket;
import java.util.ArrayDeque;
import java.util.Collections;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;

/** App móvil y de tablet: cámara, detección del cuerpo y túnel hacia la TV por WiFi o Bluetooth. */
public final class MainActivity extends GameActivity {
    private static final String CABLE = "cable-usb";
    private static final int ASK_CAMERA = 1;
    private static final int ASK_BLUETOOTH = 2;

    private interface Dialer { LocalServer.Conn dial() throws IOException; }

    private LocalServer server;
    private final GameRelay allInOne = new GameRelay();
    /** Une el juego, que se dibuja aquí, con la tele que lo enseña: solo pasa el acuerdo de la emisión. */
    private final GameRelay cast = new GameRelay();
    private volatile Dialer target;
    /** Dirección en la WiFi del PC que está al otro lado del cable, por si se suelta. */
    private volatile InetSocketAddress cablePc;
    private static final java.util.regex.Pattern PC_OPEN = java.util.regex.Pattern.compile("\"open\":\"http://(\\d{1,3}(?:\\.\\d{1,3}){3}):(\\d{2,5})/");
    private volatile String scanned = "null";
    private final Map<String, String> found = new ConcurrentHashMap<>();
    private NsdManager nsd;
    private NsdManager.DiscoveryListener discovery;
    private final ArrayDeque<NsdServiceInfo> pending = new ArrayDeque<>();
    private boolean resolving;
    private int resolveTurn;
    private final Handler main = new Handler(Looper.getMainLooper());
    private volatile boolean visible;
    private PermissionRequest cameraRequest;
    private WideCamera wide;
    /** Servidor para la tele sin app; solo existe mientras se juega así. */
    private LocalServer screen;
    private LgTv lg;
    private BodyDetector detector;
    /** Sin esta clave, otra app del móvil podría pedir la imagen al servidor local sin permiso de cámara. */
    private final String cameraKey = UUID.randomUUID().toString();
    private volatile CountDownLatch cameraAnswer;
    private volatile LocalServer.Conn wideConn;

    @Override protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        readLink(getIntent());
        try {
            // Puerto fijo si es posible: el progreso guardado en modo tablet va ligado a él.
            server = new LocalServer(getAssets(), false, new int[] {Radio.PORT, 8788, 8789, 0}, this::tunnel, () -> "{\"phoneUrls\":[]}");
        } catch (IOException e) {
            throw new IllegalStateException("No se pudo abrir el servidor local", e);
        }
        wide = new WideCamera(this);
        lg = new LgTv(getSharedPreferences("teles", MODE_PRIVATE));
        server.camera = this::streamWide;
        detector = new BodyDetector(getApplicationContext());
        server.body = (rgba, w, h) -> detector.ready() ? detector.detect(rgba, w, h) : null;
        openGame(server.port(), "/movil");
    }

    @Override protected void onWebReady(WebView web) {
        web.addJavascriptInterface(new Bridge(), "KhameNative");
    }

    @Override protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        readLink(intent);
        if (!scanned.equals("null") && web != null) web.reload();
    }

    /** Enlace del QR de la TV: khamebox://tv?h=192.168.1.20&p=8787 */
    private void readLink(Intent intent) {
        Uri u = intent == null ? null : intent.getData();
        if (u == null || !"khamebox".equals(u.getScheme())) return;
        String host = u.getQueryParameter("h");
        String port = u.getQueryParameter("p");
        if (host == null || port == null || !host.matches("\\d{1,3}(\\.\\d{1,3}){3}") || !port.matches("\\d{2,5}")) return;
        String bt = u.getQueryParameter("bt");
        scanned = "{\"host\":" + Radio.json(host) + ",\"port\":" + port + (bt == null ? "" : ",\"bt\":" + Radio.json(bt)) + "}";
    }

    private synchronized void stopSharing() {
        cast.remoteScreen = false;
        if (screen != null) screen.close();
        screen = null;
    }

    private static String wifiAddress() {
        try {
            for (NetworkInterface n : Collections.list(NetworkInterface.getNetworkInterfaces())) {
                if (!n.isUp() || !(n.getName().startsWith("wlan") || n.getName().startsWith("ap") || n.getName().startsWith("eth"))) continue;
                for (InetAddress a : Collections.list(n.getInetAddresses())) if (a instanceof Inet4Address && a.isSiteLocalAddress()) return a.getHostAddress();
            }
        } catch (IOException ignored) { }
        return null;
    }

    @SuppressWarnings("deprecation")
    private void streamWide(LocalServer.Conn conn, Map<String, String> headers, byte[] head) throws IOException {
        String status = "403 Forbidden";
        if (cameraKey.equals(headers.get("x-key")) && mayUseCamera()) {
            wideConn = conn;
            try {
                wide.stream(conn, () -> getWindowManager().getDefaultDisplay().getRotation() * 90, "front".equals(headers.get("x-lens")));
                return;
            } catch (IOException e) {
                status = "503 Unavailable";
            }
        }
        conn.out.write(("HTTP/1.1 " + status + "\r\nContent-Length: 0\r\nConnection: close\r\n\r\n").getBytes("US-ASCII"));
        conn.out.flush();
    }

    /** Pregunta si hace falta y espera la respuesta (se llama desde el hilo de la conexión). */
    private boolean mayUseCamera() throws IOException {
        if (checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) return true;
        CountDownLatch answer = cameraAnswer = new CountDownLatch(1);
        runOnUiThread(() -> requestPermissions(new String[] {Manifest.permission.CAMERA}, ASK_CAMERA));
        try {
            answer.await(60, TimeUnit.SECONDS);
        } catch (InterruptedException e) {
            throw new IOException(e);
        }
        return checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED;
    }

    private static LocalServer.Conn call(InetSocketAddress to) throws IOException {
        Socket s = new Socket();
        try {
            s.setTcpNoDelay(true);
            s.connect(to, 4000);
            return new LocalServer.Conn(s.getInputStream(), s.getOutputStream(), false, s);
        } catch (IOException e) {
            s.close();
            throw e;
        }
    }

    /** Copia la conexión del WebView hacia la TV, byte a byte y en los dos sentidos. */
    private void tunnel(LocalServer.Conn local, Map<String, String> headers, byte[] head) throws IOException {
        Dialer d = target;
        if (d == null) {
            allInOne.handle(local, headers, head); // tablet todo en uno: no hay otra pantalla
            return;
        }
        LocalServer.Conn tv = d.dial();
        try {
            tv.out.write(head);
            tv.out.flush();
            Thread back = new Thread(() -> pump(tv, local), "tv-movil");
            back.start();
            pump(local, tv);
        } finally {
            tv.close();
        }
    }

    private static void pump(LocalServer.Conn from, LocalServer.Conn to) {
        byte[] buf = new byte[4096];
        try {
            InputStream in = from.in;
            OutputStream out = to.out;
            for (int n; (n = in.read(buf)) > 0; ) {
                out.write(buf, 0, n);
                out.flush();
            }
        } catch (IOException ignored) {
        } finally {
            from.close();
            to.close();
        }
    }

    private BluetoothAdapter bluetooth() {
        BluetoothManager m = (BluetoothManager) getSystemService(Context.BLUETOOTH_SERVICE);
        return m == null ? null : m.getAdapter();
    }

    private boolean mayUseBluetooth() {
        return Build.VERSION.SDK_INT < 31 || checkSelfPermission(Manifest.permission.BLUETOOTH_CONNECT) == PackageManager.PERMISSION_GRANTED;
    }

    /** Lo que ve JavaScript como window.KhameNative (ver src/net/native.ts). */
    private final class Bridge {
        @JavascriptInterface public String devices() {
            StringBuilder bt = new StringBuilder();
            try {
                BluetoothAdapter a = mayUseBluetooth() ? bluetooth() : null;
                if (a != null && a.isEnabled()) {
                    for (BluetoothDevice d : a.getBondedDevices()) {
                        if (bt.length() > 0) bt.append(',');
                        bt.append("{\"name\":").append(Radio.json(d.getName())).append(",\"address\":").append(Radio.json(d.getAddress())).append('}');
                    }
                }
            } catch (SecurityException ignored) { }
            return "{\"wifi\":[" + String.join(",", found.values()) + "],\"bluetooth\":[" + bt + "],\"scanned\":" + scanned + "}";
        }

        /** Abre el juego a la WiFi y devuelve su dirección, o null si no hay red. */
        @JavascriptInterface public String shareTv() {
            String ip = wifiAddress();
            if (ip == null) return "null";
            synchronized (MainActivity.this) {
                try {
                    if (screen == null) {
                        screen = new LocalServer(getAssets(), true, new int[] {8000, 8888, 8899, 0}, cast, () -> "{\"phoneUrls\":[],\"direct\":true}");
                        screen.shared = true;
                        screen.home = "/ver";
                    }
                } catch (IOException e) {
                    return "null";
                }
                cast.remoteScreen = true;
                target = null;
                return Radio.json(ip + ":" + screen.port());
            }
        }

        @JavascriptInterface public void openLg() {
            String ip = wifiAddress();
            LocalServer s = screen;
            if (ip != null && s != null) lg.open("http://" + ip + ":" + s.port() + "/ver");
        }

        @JavascriptInterface public String lgState() { return lg.state; }

        @JavascriptInterface public void connectWifi(String host, int port) {
            stopSharing();
            scanned = "null";
            target = () -> {
                InetSocketAddress pc = cablePc;
                boolean cable = host.equals("127.0.0.1");
                try {
                    return call(new InetSocketAddress(host, port));
                } catch (IOException e) {
                    if (!cable || pc == null) throw e;
                    return call(pc); // se ha soltado el cable: se sigue por WiFi
                }
            };
        }

        @JavascriptInterface public void connectBluetooth(String address) {
            stopSharing();
            target = () -> {
                try {
                    BluetoothAdapter a = bluetooth();
                    if (a == null) throw new IOException("sin Bluetooth");
                    BluetoothSocket s = a.getRemoteDevice(address).createRfcommSocketToServiceRecord(Radio.BLUETOOTH);
                    s.connect();
                    return new LocalServer.Conn(s.getInputStream(), s.getOutputStream(), false, s);
                } catch (SecurityException e) {
                    throw new IOException(e);
                }
            };
        }

        /** Gran angular disponible: {"zoom":0.6,"front":0.8,"key":"…"} (0 si falta en ese lado), o null. */
        @JavascriptInterface public String wideCamera() {
            double zoom = wide.zoom();
            double front = wide.frontZoom();
            return zoom == 0 && front == 0 ? "null" : String.format(Locale.ROOT, "{\"zoom\":%.1f,\"front\":%.1f,\"key\":\"%s\"}", zoom, front, cameraKey);
        }

        @JavascriptInterface public void playHere() {
            stopSharing();
            target = null;
        }

        @JavascriptInterface public void bluetoothSettings() {
            runOnUiThread(() -> {
                try {
                    startActivity(new Intent(android.provider.Settings.ACTION_BLUETOOTH_SETTINGS));
                } catch (android.content.ActivityNotFoundException ignored) { }
            });
        }

        @JavascriptInterface public void enableBluetooth() {
            if (!mayUseBluetooth()) runOnUiThread(() -> requestPermissions(new String[] {Manifest.permission.BLUETOOTH_CONNECT}, ASK_BLUETOOTH));
        }
    }

    @Override protected void onCameraRequest(PermissionRequest request) {
        for (String r : request.getResources()) {
            if (!PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(r)) {
                request.deny(); // solo vídeo: el micrófono no se usa
                return;
            }
        }
        if (checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) {
            request.grant(request.getResources());
        } else {
            cameraRequest = request;
            requestPermissions(new String[] {Manifest.permission.CAMERA}, ASK_CAMERA);
        }
    }

    @Override public void onRequestPermissionsResult(int code, String[] names, int[] results) {
        if (code != ASK_CAMERA) return;
        if (cameraAnswer != null) cameraAnswer.countDown();
        if (cameraRequest == null) return;
        if (results.length > 0 && results[0] == PackageManager.PERMISSION_GRANTED) cameraRequest.grant(cameraRequest.getResources());
        else cameraRequest.deny();
        cameraRequest = null;
    }

    /** Con el cable, el PC redirige su puerto a este mismo aparato: si responde el juego, se ofrece en la lista. */
    private void probeCable() {
        while (visible) {
            boolean up = false;
            try (Socket s = new Socket()) {
                s.connect(new InetSocketAddress("127.0.0.1", Radio.PC_PORT), 500);
                s.setSoTimeout(1500);
                s.getOutputStream().write("GET /api/info HTTP/1.0\r\nHost: localhost\r\n\r\n".getBytes("US-ASCII"));
                byte[] buf = new byte[1024];
                StringBuilder answer = new StringBuilder();
                for (int n; answer.length() < 4096 && (n = s.getInputStream().read(buf)) > 0; ) answer.append(new String(buf, 0, n, "US-ASCII"));
                up = answer.indexOf("phoneUrls") >= 0;
                java.util.regex.Matcher m = PC_OPEN.matcher(answer);
                if (up && m.find()) cablePc = new InetSocketAddress(m.group(1), Integer.parseInt(m.group(2)));
            } catch (IOException ignored) { }
            if (up) found.put(CABLE, "{\"name\":\"PC\",\"host\":\"127.0.0.1\",\"port\":" + Radio.PC_PORT + "}");
            else found.remove(CABLE);
            try { Thread.sleep(2000); } catch (InterruptedException e) { return; }
        }
    }

    @Override protected void onResume() {
        super.onResume();
        if (!visible) {
            visible = true;
            new Thread(this::probeCable, "cable").start();
        }
        nsd = (NsdManager) getSystemService(Context.NSD_SERVICE);
        if (nsd == null || discovery != null) return;
        discovery = new NsdManager.DiscoveryListener() {
            @Override public void onStartDiscoveryFailed(String t, int e) { discovery = null; }
            @Override public void onStopDiscoveryFailed(String t, int e) { }
            @Override public void onDiscoveryStarted(String t) { }
            @Override public void onDiscoveryStopped(String t) { }
            @Override public void onServiceFound(NsdServiceInfo s) {
                runOnUiThread(() -> { pending.add(s); resolveNext(); });
            }
            @Override public void onServiceLost(NsdServiceInfo s) { found.remove(s.getServiceName()); }
        };
        nsd.discoverServices(Radio.SERVICE_TYPE, NsdManager.PROTOCOL_DNS_SD, discovery);
    }

    private void finishResolve(int turn) {
        if (!resolving || turn != resolveTurn) return;
        resolving = false;
        resolveNext();
    }

    /** Android solo resuelve un servicio a la vez: se hace en cola. */
    private void resolveNext() {
        if (resolving || pending.isEmpty()) return;
        resolving = true;
        final int turn = ++resolveTurn;
        nsd.resolveService(pending.poll(), new NsdManager.ResolveListener() {
            @Override public void onResolveFailed(NsdServiceInfo s, int e) { next(); }
            @Override public void onServiceResolved(NsdServiceInfo s) {
                if (s.getHost() instanceof Inet4Address) {
                    found.put(s.getServiceName(), "{\"name\":" + Radio.json(s.getServiceName().replace("KhameBox ", "")) + ",\"host\":"
                        + Radio.json(s.getHost().getHostAddress()) + ",\"port\":" + s.getPort() + "}");
                }
                next();
            }
            private void next() { runOnUiThread(() -> finishResolve(turn)); }
        });
        // Si el aparato se va a mitad, algunos Android no avisan nunca: sin este límite la cola se atasca.
        main.postDelayed(() -> finishResolve(turn), 6000);
    }

    @Override protected void onPause() {
        visible = false;
        LocalServer.Conn conn = wideConn;
        if (conn != null) conn.close(); // al volver, el juego la pide de nuevo
        if (nsd != null && discovery != null) nsd.stopServiceDiscovery(discovery);
        discovery = null;
        super.onPause();
    }

    @Override protected void onDestroy() {
        stopSharing();
        if (server != null) server.close();
        if (detector != null) new Thread(detector::close, "detector").start();
        super.onDestroy();
    }
}
