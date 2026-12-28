package com.khamebox.fitness;

import android.Manifest;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothManager;
import android.bluetooth.BluetoothServerSocket;
import android.bluetooth.BluetoothSocket;
import android.content.Context;
import android.content.pm.PackageManager;
import android.net.nsd.NsdManager;
import android.net.nsd.NsdServiceInfo;
import android.os.Build;
import android.os.Bundle;
import java.io.IOException;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.NetworkInterface;
import java.util.Collections;

/** App de Android TV: dibuja el juego y hace de servidor para el móvil, por WiFi y por Bluetooth. */
public final class MainActivity extends GameActivity {
    private LocalServer server;
    private NsdManager nsd;
    private NsdManager.RegistrationListener registration;
    private volatile BluetoothServerSocket bluetooth;
    private volatile String bluetoothName = "";

    @Override protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        try {
            server = new LocalServer(getAssets(), true, new int[] {Radio.PORT, 8788, 8789, 0}, new GameRelay(), this::info);
        } catch (IOException e) {
            throw new IllegalStateException("No se pudo abrir el servidor local", e);
        }
        announce();
        if (needsBluetoothPermission()) requestPermissions(new String[] {Manifest.permission.BLUETOOTH_CONNECT}, 1);
        else listenBluetooth();
        openGame(server.port(), "/");
    }

    private String info() {
        String ip = lanAddress();
        String pair = "khamebox://tv?h=" + ip + "&p=" + server.port() + (bluetoothName == null ? "" : "&bt=" + android.net.Uri.encode(bluetoothName));
        return "{\"phoneUrls\":[],\"pair\":" + Radio.json(pair) + ",\"bluetooth\":" + Radio.json(bluetoothName) + "}";
    }

    private static String lanAddress() {
        String found = "";
        try {
            for (NetworkInterface n : Collections.list(NetworkInterface.getNetworkInterfaces())) {
                if (!n.isUp() || n.isLoopback() || n.isPointToPoint()) continue;
                for (InetAddress a : Collections.list(n.getInetAddresses())) {
                    if (!(a instanceof Inet4Address) || !a.isSiteLocalAddress()) continue;
                    if (n.getName().startsWith("wlan") || n.getName().startsWith("eth")) return a.getHostAddress();
                    found = a.getHostAddress();
                }
            }
        } catch (IOException ignored) { }
        return found;
    }

    /** Se anuncia en la red para que el móvil la encuentre sin escanear nada. */
    private void announce() {
        nsd = (NsdManager) getSystemService(Context.NSD_SERVICE);
        if (nsd == null) return;
        NsdServiceInfo s = new NsdServiceInfo();
        s.setServiceName("KhameBox " + Build.MODEL);
        s.setServiceType(Radio.SERVICE_TYPE);
        s.setPort(server.port());
        registration = new NsdManager.RegistrationListener() {
            @Override public void onRegistrationFailed(NsdServiceInfo i, int e) { registration = null; }
            @Override public void onUnregistrationFailed(NsdServiceInfo i, int e) { }
            @Override public void onServiceRegistered(NsdServiceInfo i) { }
            @Override public void onServiceUnregistered(NsdServiceInfo i) { }
        };
        nsd.registerService(s, NsdManager.PROTOCOL_DNS_SD, registration);
    }

    private boolean needsBluetoothPermission() {
        return Build.VERSION.SDK_INT >= 31 && checkSelfPermission(Manifest.permission.BLUETOOTH_CONNECT) != PackageManager.PERMISSION_GRANTED;
    }

    @Override public void onRequestPermissionsResult(int code, String[] names, int[] results) {
        if (!needsBluetoothPermission()) listenBluetooth();
    }

    private void listenBluetooth() {
        BluetoothManager m = (BluetoothManager) getSystemService(Context.BLUETOOTH_SERVICE);
        BluetoothAdapter adapter = m == null ? null : m.getAdapter();
        if (adapter == null || !adapter.isEnabled()) return;
        new Thread(() -> {
            try {
                bluetooth = adapter.listenUsingRfcommWithServiceRecord("KhameBox", Radio.BLUETOOTH);
                String name = adapter.getName();
                bluetoothName = name == null ? "tu TV" : name;
                while (true) {
                    BluetoothSocket s = bluetooth.accept();
                    // A partir de aquí es una conexión más del mismo servidor.
                    server.serve(new LocalServer.Conn(s.getInputStream(), s.getOutputStream(), false, s));
                }
            } catch (IOException | SecurityException e) {
                bluetoothName = "";
            }
        }, "bluetooth").start();
    }

    @Override protected void onDestroy() {
        if (nsd != null && registration != null) nsd.unregisterService(registration);
        try {
            if (bluetooth != null) bluetooth.close();
        } catch (IOException ignored) { }
        if (server != null) server.close();
        super.onDestroy();
    }
}
