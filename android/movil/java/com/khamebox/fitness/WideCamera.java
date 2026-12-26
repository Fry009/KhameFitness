package com.khamebox.fitness;

import android.content.Context;
import android.graphics.ImageFormat;
import android.graphics.Rect;
import android.graphics.YuvImage;
import android.hardware.camera2.CameraAccessException;
import android.hardware.camera2.CameraCaptureSession;
import android.hardware.camera2.CameraCharacteristics;
import android.hardware.camera2.CameraDevice;
import android.hardware.camera2.CameraManager;
import android.hardware.camera2.CaptureRequest;
import android.hardware.camera2.params.StreamConfigurationMap;
import android.media.Image;
import android.media.ImageReader;
import android.os.Build;
import android.os.Handler;
import android.os.HandlerThread;
import android.util.Range;
import android.util.Size;
import android.util.SizeF;
import android.view.Surface;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.nio.ByteBuffer;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.concurrent.SynchronousQueue;
import java.util.concurrent.TimeUnit;
import java.util.function.IntSupplier;

/**
 * Gran angular («0,6x»), trasero o frontal. El WebView solo ve las cámaras que el fabricante lista, y muchos
 * móviles esconden esta aunque dejan abrirla: aquí se busca por su óptica y se envía como JPEG.
 * Delante vale también la frontal de siempre si deja alejar el zoom por debajo de 1.
 */
final class WideCamera {
    /** Una lente que abarca al menos esto más que la principal; descarta macro y profundidad. */
    private static final double MIN_GAIN = 1.25;
    private static final int LAST_ID = 9;
    private static final double FRONT_GAIN = 1.12;

    private static final class Lens {
        String id;
        float zoom;
        /** Mitad del campo visual horizontal, como tangente: crece con lo que cabe en la imagen. */
        double reach;
        int sensor;
        boolean front;
        Size size;
        Range<Integer> fps;
    }

    private final CameraManager manager;
    private List<Lens> wide;
    private List<Lens> wideFront;
    private double mainReach;
    private double frontReach;

    WideCamera(Context context) {
        manager = (CameraManager) context.getSystemService(Context.CAMERA_SERVICE);
    }

    /** Aumento respecto a la cámara principal (0.6), o 0 si no hay gran angular. */
    synchronized double zoom() {
        List<Lens> found = find();
        return found.isEmpty() ? 0 : mainReach / found.get(0).reach;
    }

    /** Lo mismo con la cámara frontal: 0 si no abarca más que la frontal normal. */
    synchronized double frontZoom() {
        find();
        return wideFront.isEmpty() ? 0 : frontReach / wideFront.get(0).reach;
    }

    private synchronized List<Lens> find() {
        if (wide != null) return wide;
        List<Lens> rear = new ArrayList<>();
        List<Lens> front = new ArrayList<>();
        // Solo se leen las características: abrir a ciegas las cámaras ocultas puede tumbar el servicio de cámara.
        for (int i = 0; i <= LAST_ID; i++) {
            try {
                Lens lens = read(String.valueOf(i));
                if (lens == null) continue;
                List<Lens> side = lens.front ? front : rear;
                // La primera de cada lado es siempre la principal; su campo sin alejar es la referencia.
                if (side.isEmpty()) { if (lens.front) frontReach = lens.reach * lens.zoom; else mainReach = lens.reach * lens.zoom; }
                side.add(lens);
            } catch (CameraAccessException | RuntimeException ignored) { }
        }
        rear.removeIf(l -> l.reach < mainReach * MIN_GAIN);
        rear.sort((a, b) -> Double.compare(b.reach, a.reach));
        // Delante basta con algo menos de ganancia: cualquier palmo cuenta en una habitación pequeña.
        front.removeIf(l -> l.reach < frontReach * FRONT_GAIN);
        front.sort((a, b) -> Double.compare(b.reach, a.reach));
        wideFront = front;
        return wide = rear;
    }

    private Lens read(String id) throws CameraAccessException {
        CameraCharacteristics c = manager.getCameraCharacteristics(id);
        Integer facing = c.get(CameraCharacteristics.LENS_FACING);
        float[] focal = c.get(CameraCharacteristics.LENS_INFO_AVAILABLE_FOCAL_LENGTHS);
        SizeF sensor = c.get(CameraCharacteristics.SENSOR_INFO_PHYSICAL_SIZE);
        StreamConfigurationMap map = c.get(CameraCharacteristics.SCALER_STREAM_CONFIGURATION_MAP);
        Integer turn = c.get(CameraCharacteristics.SENSOR_ORIENTATION);
        if (facing == null || facing == CameraCharacteristics.LENS_FACING_EXTERNAL || focal == null || focal.length == 0 || sensor == null || map == null) return null;
        Lens lens = new Lens();
        lens.id = id;
        lens.front = facing == CameraCharacteristics.LENS_FACING_FRONT;
        lens.sensor = turn == null ? (lens.front ? 270 : 90) : turn;
        lens.zoom = 1;
        if (Build.VERSION.SDK_INT >= 30) {
            Range<Float> z = c.get(CameraCharacteristics.CONTROL_ZOOM_RATIO_RANGE);
            if (z != null) lens.zoom = Math.min(1, z.getLower());
        }
        lens.reach = sensor.getWidth() / (2 * focal[0]) / lens.zoom;
        Size[] sizes = map.getOutputSizes(ImageFormat.YUV_420_888);
        if (sizes == null) return null;
        // 4:3 usa el sensor entero; 16:9 recortaría justo la altura que hace falta.
        for (Size s : sizes) {
            if (s.getWidth() * 3 != s.getHeight() * 4 || s.getWidth() < 480) continue;
            if (lens.size == null || Math.abs(s.getWidth() - 640) < Math.abs(lens.size.getWidth() - 640)) lens.size = s;
        }
        if (lens.size == null) return null;
        Range<Integer>[] rates = c.get(CameraCharacteristics.CONTROL_AE_AVAILABLE_TARGET_FPS_RANGES);
        if (rates != null) for (Range<Integer> r : rates) {
            // 30 fijos si puede: con poca luz, bajar a 15 haría perder los golpes rápidos.
            if (r.getUpper() == 30 && (lens.fps == null || r.getLower() > lens.fps.getLower())) lens.fps = r;
        }
        return lens;
    }

    /** Envía fotogramas hasta que el lector cierre: [longitud int][giro int][JPEG]. */
    void stream(LocalServer.Conn conn, IntSupplier display, boolean front) throws IOException {
        IOException last = new IOException("sin gran angular");
        List<Lens> tries = new ArrayList<>();
        // Dos intentos por lente: la cámara que se acaba de soltar puede tardar un momento en quedar libre.
        find();
        for (Lens lens : front ? wideFront : wide) Collections.addAll(tries, lens, lens);
        for (Lens lens : tries) {
            try (Session s = new Session(lens)) {
                s.open();
                byte[] frame = s.next(2500);
                if (frame == null) throw new IOException("la cámara no entrega imagen");
                OutputStream out = conn.out;
                out.write("HTTP/1.1 200 OK\r\nContent-Type: application/octet-stream\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n".getBytes("US-ASCII"));
                try {
                    for (; frame != null; frame = s.next(3000)) {
                        out.write(ByteBuffer.allocate(8).putInt(frame.length).putInt(lens.front ? (lens.sensor + display.getAsInt()) % 360 : (lens.sensor - display.getAsInt() + 360) % 360).array());
                        out.write(frame);
                        out.flush();
                    }
                } catch (IOException closed) { /* el juego ha soltado la cámara */ }
                return;
            } catch (IOException e) {
                last = e;
            }
        }
        throw last;
    }

    private final class Session implements AutoCloseable {
        private final Lens lens;
        private final HandlerThread thread = new HandlerThread("gran-angular");
        private Handler handler;
        private ImageReader reader;
        private CameraDevice device;
        private boolean closed;
        // Sin cola: si el lector va lento se pierden fotogramas, nunca se acumula retraso.
        private final SynchronousQueue<byte[]> frames = new SynchronousQueue<>();
        private byte[] nv21;

        Session(Lens lens) { this.lens = lens; }

        void open() throws IOException {
            thread.start();
            handler = new Handler(thread.getLooper());
            reader = ImageReader.newInstance(lens.size.getWidth(), lens.size.getHeight(), ImageFormat.YUV_420_888, 3);
            reader.setOnImageAvailableListener(r -> {
                try (Image image = r.acquireLatestImage()) {
                    if (image != null) frames.offer(jpeg(image), 25, TimeUnit.MILLISECONDS);
                } catch (InterruptedException | RuntimeException ignored) { }
            }, handler);
            try {
                manager.openCamera(lens.id, new CameraDevice.StateCallback() {
                    @Override public void onOpened(CameraDevice d) {
                        synchronized (Session.this) {
                            if (closed) { d.close(); return; }
                            device = d;
                        }
                        start(d);
                    }
                    @Override public void onDisconnected(CameraDevice d) { d.close(); }
                    @Override public void onError(CameraDevice d, int e) { d.close(); }
                }, handler);
            } catch (CameraAccessException | SecurityException | IllegalArgumentException e) {
                throw new IOException(e);
            }
        }

        private void start(CameraDevice d) {
            Surface to = reader.getSurface();
            try {
                d.createCaptureSession(Collections.singletonList(to), new CameraCaptureSession.StateCallback() {
                    @Override public void onConfigured(CameraCaptureSession s) {
                        try {
                            CaptureRequest.Builder b = d.createCaptureRequest(CameraDevice.TEMPLATE_PREVIEW);
                            b.addTarget(to);
                            if (lens.fps != null) b.set(CaptureRequest.CONTROL_AE_TARGET_FPS_RANGE, lens.fps);
                            if (Build.VERSION.SDK_INT >= 30 && lens.zoom < 1) b.set(CaptureRequest.CONTROL_ZOOM_RATIO, lens.zoom);
                            s.setRepeatingRequest(b.build(), null, handler);
                        } catch (CameraAccessException | RuntimeException e) { d.close(); }
                    }
                    @Override public void onConfigureFailed(CameraCaptureSession s) { d.close(); }
                }, handler);
            } catch (CameraAccessException | RuntimeException e) { d.close(); }
        }

        byte[] next(long ms) throws IOException {
            try {
                return frames.poll(ms, TimeUnit.MILLISECONDS);
            } catch (InterruptedException e) {
                throw new IOException(e);
            }
        }

        private byte[] jpeg(Image image) {
            int w = image.getWidth();
            int h = image.getHeight();
            if (nv21 == null) nv21 = new byte[w * h * 3 / 2];
            Image.Plane[] p = image.getPlanes();
            ByteBuffer y = p[0].getBuffer();
            for (int row = 0; row < h; row++) {
                y.position(row * p[0].getRowStride());
                y.get(nv21, row * w, w);
            }
            ByteBuffer u = p[1].getBuffer();
            ByteBuffer v = p[2].getBuffer();
            int step = p[1].getPixelStride();
            int stride = p[1].getRowStride();
            int at = w * h;
            for (int row = 0; row < h / 2; row++) {
                for (int i = row * stride, end = i + w / 2 * step; i < end; i += step) {
                    nv21[at++] = v.get(i);
                    nv21[at++] = u.get(i);
                }
            }
            ByteArrayOutputStream out = new ByteArrayOutputStream(65536);
            new YuvImage(nv21, ImageFormat.NV21, w, h, null).compressToJpeg(new Rect(0, 0, w, h), 85, out);
            return out.toByteArray();
        }

        @Override public void close() {
            synchronized (this) {
                closed = true;
                if (device != null) device.close();
            }
            // En su propio hilo: así nunca se cierra el lector mientras convierte una imagen.
            if (handler != null) handler.post(() -> { if (reader != null) reader.close(); });
            thread.quitSafely();
        }
    }
}
