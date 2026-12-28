import { useEffect, useRef, useState } from 'react';
import { parseQr, type QrTarget } from './qr';

interface Detector { detect(src: CanvasImageSource): Promise<{ rawValue: string }[]> }
type DetectorCtor = { new (o: { formats: string[] }): Detector; getSupportedFormats?: () => Promise<string[]> };

/** El lector del sistema si existe; si no, jsQR (se carga solo al abrir el lector). */
async function makeReader(): Promise<(c: HTMLCanvasElement) => Promise<string | null>> {
  const BD = (window as unknown as { BarcodeDetector?: DetectorCtor }).BarcodeDetector;
  try {
    if (BD && (await BD.getSupportedFormats?.())?.includes('qr_code')) {
      const d = new BD({ formats: ['qr_code'] });
      return async (c) => (await d.detect(c))[0]?.rawValue ?? null;
    }
  } catch { /* sigue con jsQR */ }
  const { default: jsQR } = await import('jsqr');
  return async (c) => {
    const ctx = c.getContext('2d', { willReadFrequently: true })!;
    const img = ctx.getImageData(0, 0, c.width, c.height);
    return jsQR(img.data, img.width, img.height, { inversionAttempts: 'attemptBoth' })?.data ?? null;
  };
}

/** Cámara trasera a pantalla completa que lee el QR de la tele o del PC. */
export function QrScan({ onFound, onClose }: { onFound: (t: QrTarget) => void; onClose: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [msg, setMsg] = useState('Apunta al código QR de la tele o del PC.');
  const [failed, setFailed] = useState(false);
  const done = useRef(onFound);
  done.current = onFound;

  useEffect(() => {
    let stream: MediaStream | null = null;
    let live = true;
    let timer = 0;
    const canvas = document.createElement('canvas');
    void (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
      } catch {
        if (live) { setFailed(true); setMsg('No se pudo abrir la cámara. Da permiso a la app y vuelve a intentarlo.'); }
        return;
      }
      if (!live) return stream.getTracks().forEach((t) => t.stop());
      const v = video.current!;
      v.srcObject = stream;
      await v.play().catch(() => {});
      const read = await makeReader();
      let wrong = '';
      const tick = async () => {
        if (!live) return;
        if (v.videoWidth) {
          const scale = Math.min(1, 800 / Math.max(v.videoWidth, v.videoHeight));
          canvas.width = Math.round(v.videoWidth * scale);
          canvas.height = Math.round(v.videoHeight * scale);
          canvas.getContext('2d', { willReadFrequently: true })!.drawImage(v, 0, 0, canvas.width, canvas.height);
          const text = await read(canvas).catch(() => null);
          if (!live) return;
          if (text) {
            const t = parseQr(text);
            if (t) {
              navigator.vibrate?.(60);
              done.current(t);
              return;
            }
            if (text !== wrong) { wrong = text; setMsg('Ese código no es de KhameBox. Busca el que sale en la pantalla de conectar.'); }
          }
        }
        timer = window.setTimeout(tick, 120);
      };
      void tick();
    })();
    return () => {
      live = false;
      clearTimeout(timer);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  return (
    <div className="ph ph-scan" role="dialog" aria-label="Escanear código QR">
      <video ref={video} playsInline muted />
      {!failed && <div className="ph-scan-box" aria-hidden />}
      <p role="status">{msg}</p>
      <button className="ph-main" onClick={onClose}>Cancelar</button>
    </div>
  );
}
