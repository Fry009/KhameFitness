package com.khamebox.fitness;

import java.io.DataInputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.util.Map;

/**
 * Une el juego (WebView local) con el móvil. Mismo protocolo que server/relay.mjs, con una única sala por TV:
 * el juego entra desde 127.0.0.1 con role=tv y el móvil desde la red o por Bluetooth.
 */
public final class GameRelay implements LocalServer.WebSocketHandler {
    private static final String GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";
    private static final int MAX_FRAME = 65535; // el acuerdo de vídeo (SDP) ocupa varios KB

    private static final class Peer {
        final LocalServer.Conn conn;
        boolean tv;
        Peer(LocalServer.Conn conn) { this.conn = conn; }

        synchronized void send(int opcode, byte[] data) throws IOException {
            OutputStream o = conn.out;
            o.write(0x80 | opcode);
            if (data.length < 126) {
                o.write(data.length);
            } else {
                o.write(126);
                o.write(data.length >> 8);
                o.write(data.length);
            }
            o.write(data);
            o.flush();
        }

        void text(String json) {
            try {
                send(1, json.getBytes(StandardCharsets.UTF_8));
            } catch (IOException e) {
                conn.close();
            }
        }

        void kick(int code) {
            try {
                send(8, new byte[] {(byte) (code >> 8), (byte) code});
            } catch (IOException ignored) { }
            conn.close();
        }
    }

    /** El juego lo muestra un navegador de la red (tele sin app) en vez de este aparato. */
    public volatile boolean remoteScreen;
    private Peer tv;
    private Peer phone;

    @Override public void handle(LocalServer.Conn conn, Map<String, String> headers, byte[] head) throws IOException {
        String key = headers.get("sec-websocket-key");
        if (key == null || !trusted(headers.get("origin"), headers.get("host"))) return;
        String accept;
        try {
            byte[] sha = MessageDigest.getInstance("SHA-1").digest((key + GUID).getBytes(StandardCharsets.ISO_8859_1));
            accept = android.util.Base64.encodeToString(sha, android.util.Base64.NO_WRAP);
        } catch (GeneralSecurityException e) {
            throw new IOException(e);
        }
        conn.out.write(("HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: "
            + accept + "\r\n\r\n").getBytes(StandardCharsets.ISO_8859_1));
        conn.out.flush();

        Peer me = new Peer(conn);
        try {
            loop(me, new DataInputStream(conn.in));
        } finally {
            leave(me);
        }
    }

    /** Solo las propias apps (servidas desde 127.0.0.1): una web cualquiera de la red no puede colarse. */
    private boolean trusted(String origin, String host) {
        if (origin == null) return true;
        try {
            URI from = URI.create(origin);
            if ("127.0.0.1".equals(from.getHost())) return true;
            // La página que sirve este mismo móvil. Solo con IP: un dominio ajeno que apunte aquí no vale.
            return remoteScreen && from.getHost() != null && from.getHost().matches("\\d{1,3}(\\.\\d{1,3}){3}") && from.getAuthority().equals(host);
        } catch (IllegalArgumentException e) {
            return false;
        }
    }

    private void loop(Peer me, DataInputStream in) throws IOException {
        boolean joined = false;
        while (true) {
            int b0 = in.readUnsignedByte();
            int b1 = in.readUnsignedByte();
            int opcode = b0 & 15;
            int len = b1 & 127;
            if (len == 126) len = in.readUnsignedShort();
            // Los navegadores no fragmentan mensajes tan pequeños; lo demás no es nuestro cliente.
            if ((b0 & 0x80) == 0 || (b1 & 0x80) == 0 || len > MAX_FRAME || (b1 & 127) == 127) throw new IOException("trama no válida");
            byte[] mask = new byte[4];
            in.readFully(mask);
            byte[] data = new byte[len];
            in.readFully(data);
            for (int i = 0; i < len; i++) data[i] ^= mask[i & 3];

            if (opcode == 8) return;
            if (opcode == 9) {
                me.send(10, data);
            } else if (opcode == 1 || opcode == 2) {
                if (!joined) {
                    joined = opcode == 1 && join(me, new String(data, StandardCharsets.UTF_8));
                } else {
                    Peer peer;
                    synchronized (this) { peer = me.tv ? phone : tv; }
                    if (peer != null) {
                        try {
                            peer.send(opcode, data);
                        } catch (IOException e) {
                            peer.conn.close();
                        }
                    }
                }
            }
        }
    }

    private boolean join(Peer me, String hello) {
        if (!hello.contains("\"hello\"")) return false;
        me.tv = hello.contains("\"role\":\"tv\"");
        // Cada papel entra solo por donde le toca: así nadie de la red suplanta a la pantalla ni al jugador.
        if (me.tv ? !me.conn.local && !remoteScreen : remoteScreen && !me.conn.local) {
            me.conn.close();
            return false;
        }
        Peer old;
        Peer other;
        synchronized (this) {
            old = me.tv ? tv : phone;
            other = me.tv ? phone : tv;
            if (me.tv) tv = me; else phone = me;
        }
        if (old != null) old.kick(4001);
        me.text("{\"t\":\"joined\",\"room\":\"LOCAL\",\"peer\":" + (other != null) + "}");
        if (other != null) other.text("{\"t\":\"peer\",\"on\":true}");
        return true;
    }

    private void leave(Peer me) {
        Peer other = null;
        synchronized (this) {
            if (tv == me) {
                tv = null;
                other = phone;
            } else if (phone == me) {
                phone = null;
                other = tv;
            }
        }
        if (other != null) other.text("{\"t\":\"peer\",\"on\":false}");
    }
}
