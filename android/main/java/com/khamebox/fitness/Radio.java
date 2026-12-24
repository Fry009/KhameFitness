package com.khamebox.fitness;

import java.util.UUID;

/** Identificadores que comparten las dos apps para encontrarse. */
final class Radio {
    static final String SERVICE_TYPE = "_khamebox._tcp.";
    static final UUID BLUETOOTH = UUID.fromString("6b8f0c52-3a5e-4d0e-9a51-7f2d1c9b4e10");
    static final int PORT = 8787;
    /** Puerto del servidor del PC (server/index.mjs). */
    static final int PC_PORT = 8080;

    private Radio() { }

    static String json(String s) {
        StringBuilder b = new StringBuilder("\"");
        for (char c : (s == null ? "" : s).toCharArray()) {
            if (c == '"' || c == '\\') b.append('\\').append(c);
            else if (c < 32) b.append(' ');
            else b.append(c);
        }
        return b.append('"').toString();
    }
}
