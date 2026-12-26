package com.khamebox.fitness;

import android.content.Context;
import com.google.mediapipe.framework.image.ByteBufferImageBuilder;
import com.google.mediapipe.framework.image.MPImage;
import com.google.mediapipe.tasks.components.containers.Landmark;
import com.google.mediapipe.tasks.components.containers.NormalizedLandmark;
import com.google.mediapipe.tasks.core.BaseOptions;
import com.google.mediapipe.tasks.core.Delegate;
import com.google.mediapipe.tasks.vision.core.RunningMode;
import com.google.mediapipe.tasks.vision.poselandmarker.PoseLandmarker;
import com.google.mediapipe.tasks.vision.poselandmarker.PoseLandmarkerResult;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.util.List;

/**
 * El mismo detector de la web, pero en los núcleos del procesador y sin pasar por el navegador:
 * no compite con el juego por la gráfica. La imagen no sale de la memoria del móvil.
 *
 * Empieza con el modelo preciso, que coloca bastante mejor las muñecas. Si el móvil no llega a 25 lecturas por
 * segundo pasa al ligero: en los golpes rápidos importa más verlos a tiempo.
 */
final class BodyDetector {
    private static final int POINTS = 33;
    private static final String FINE = "pose/pose_landmarker_full.task", LIGHT = "www/pose/pose_landmarker_lite.task";
    private static final long LIMIT_US = 40_000;
    private static final int WINDOW = 40;
    private final Context context;
    private PoseLandmarker landmarker;
    private boolean broken;
    private ByteBuffer pixels = ByteBuffer.allocateDirect(0);
    private long last;
    private boolean fine;
    /** El ligero, ya cargado y esperando su turno: cambiar no corta la partida. */
    private PoseLandmarker spare;
    private final long[] times = new long[WINDOW];
    /** Negativo: las primeras lecturas preparan el modelo y no cuentan. */
    private int timed = -10;
    private android.os.PerformanceHintManager.Session hint;

    BodyDetector(Context context) { this.context = context; }

    /** Falso si este Android no puede con la librería: entonces detecta el navegador. */
    synchronized boolean ready() {
        if (landmarker != null) return true;
        if (broken) return false;
        try {
            landmarker = create(FINE);
            return fine = true;
        } catch (Exception | LinkageError e) {
            android.util.Log.w("KhameBox", "Sin el modelo preciso", e);
        }
        try {
            landmarker = create(LIGHT);
            return true;
        } catch (Exception | LinkageError e) {
            android.util.Log.w("KhameBox", "Sin detector nativo", e);
            broken = true;
            return false;
        }
    }

    private PoseLandmarker create(String model) throws IOException {
        return PoseLandmarker.createFromOptions(context, PoseLandmarker.PoseLandmarkerOptions.builder()
                .setBaseOptions(BaseOptions.builder().setModelAssetBuffer(model(model)).setDelegate(Delegate.CPU).build())
                .setRunningMode(RunningMode.VIDEO)
                .setNumPoses(1)
                .setMinPoseDetectionConfidence(0.55f)
                .setMinPosePresenceConfidence(0.55f)
                .setMinTrackingConfidence(0.5f)
                .build());
    }

    /**
     * Los hilos de MediaPipe nacen con menos prioridad que el dibujo del juego y se quedaban esperando: la lectura pasaba de
     * 40 a 65 ms al jugar. Se ponen por delante y, desde Android 12, se avisa al sistema de lo que tienen que tardar.
     */
    private void hurry() {
        String[] all = new java.io.File("/proc/self/task").list();
        if (all == null) return;
        List<Integer> own = new java.util.ArrayList<>();
        for (String id : all) {
            try (java.io.BufferedReader r = new java.io.BufferedReader(new java.io.FileReader("/proc/self/task/" + id + "/comm"))) {
                String name = r.readLine();
                if (name == null || !(name.startsWith("drishti") || name.startsWith("Thread-"))) continue;
                int tid = Integer.parseInt(id);
                android.os.Process.setThreadPriority(tid, android.os.Process.THREAD_PRIORITY_URGENT_DISPLAY);
                own.add(tid);
            } catch (IOException | RuntimeException gone) { /* el hilo ya terminó */ }
        }
        if (android.os.Build.VERSION.SDK_INT < 31 || own.isEmpty()) return;
        try {
            if (hint != null) hint.close();
            hint = null;
            android.os.PerformanceHintManager m = context.getSystemService(android.os.PerformanceHintManager.class);
            int[] tids = new int[own.size()];
            for (int i = 0; i < tids.length; i++) tids[i] = own.get(i);
            if (m != null) hint = m.createHintSession(tids, 25_000_000L);
        } catch (RuntimeException e) {
            android.util.Log.w("KhameBox", "Sin aviso de rendimiento", e);
        }
    }

    /** Mira lo que tarda de verdad, con el juego en marcha, y se pasa al ligero si no llega. */
    private void judge(long us) {
        if (hint != null) hint.reportActualWorkDuration(Math.max(1, us * 1000));
        if (timed == -6) hurry(); // tras unas lecturas ya están todos creados
        if (timed++ < 0) return;
        times[timed - 1] = us;
        if (timed < WINDOW) return;
        timed = 0;
        long[] sorted = times.clone();
        java.util.Arrays.sort(sorted);
        long typical = sorted[WINDOW / 2];
        android.util.Log.i("KhameBox", (fine ? "preciso " : "ligero ") + typical / 1000 + " ms");
        if (!fine || typical <= LIMIT_US) return;
        fine = false;
        new Thread(() -> {
            try {
                PoseLandmarker light = create(LIGHT);
                synchronized (this) {
                    if (broken) light.close();
                    else spare = light;
                }
            } catch (Exception | LinkageError e) {
                android.util.Log.w("KhameBox", "Sin el modelo ligero", e);
            }
        }, "detector-ligero").start();
    }

    private ByteBuffer model(String path) throws IOException {
        try (InputStream in = context.getAssets().open(path)) {
            ByteArrayOutputStream out = new ByteArrayOutputStream(10_000_000);
            byte[] buf = new byte[65536];
            for (int n; (n = in.read(buf)) > 0; ) out.write(buf, 0, n);
            ByteBuffer b = ByteBuffer.allocateDirect(out.size());
            b.put(out.toByteArray()).rewind();
            return b;
        }
    }

    /** Imagen RGBA → 33 puntos en metros y 33 en la imagen (x, y, z, visibilidad), o vacío si no hay nadie. */
    synchronized byte[] detect(byte[] rgba, int width, int height) {
        if (width <= 0 || height <= 0 || rgba.length != width * height * 4 || !ready()) return new byte[0];
        android.os.Process.setThreadPriority(android.os.Process.THREAD_PRIORITY_DISPLAY); // el golpe no espera
        if (pixels.capacity() != rgba.length) pixels = ByteBuffer.allocateDirect(rgba.length);
        pixels.clear();
        pixels.put(rgba).rewind();
        if (spare != null) {
            landmarker.close();
            landmarker = spare;
            spare = null;
            timed = -10;
        }
        last = Math.max(last + 1, android.os.SystemClock.uptimeMillis());
        PoseLandmarkerResult result;
        long from = System.nanoTime();
        try (MPImage image = new ByteBufferImageBuilder(pixels, width, height, MPImage.IMAGE_FORMAT_RGBA).build()) {
            result = landmarker.detectForVideo(image, last);
        }
        judge((System.nanoTime() - from) / 1000);
        if (result.landmarks().isEmpty() || result.worldLandmarks().isEmpty()) return new byte[0];
        List<Landmark> world = result.worldLandmarks().get(0);
        List<NormalizedLandmark> flat = result.landmarks().get(0);
        ByteBuffer out = ByteBuffer.allocate(POINTS * 8 * 4).order(ByteOrder.LITTLE_ENDIAN);
        for (Landmark p : world) out.putFloat(p.x()).putFloat(p.y()).putFloat(p.z()).putFloat(p.visibility().orElse(1f));
        for (NormalizedLandmark p : flat) out.putFloat(p.x()).putFloat(p.y()).putFloat(p.z()).putFloat(p.visibility().orElse(1f));
        return out.array();
    }

    synchronized void close() {
        if (landmarker != null) landmarker.close();
        if (spare != null) spare.close();
        spare = null;
        if (hint != null) hint.close();
        hint = null;
        landmarker = null;
        broken = true;
    }
}
