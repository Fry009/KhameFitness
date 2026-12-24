import { Engine } from './engine';

const scope = self as unknown as { onmessage: (e: MessageEvent) => void; postMessage(m: unknown, move?: Transferable[]): void };
Engine.create().then((engine) => {
  scope.onmessage = ({ data: { image, now, aspect } }) => {
    let frame = null;
    try {
      frame = engine.detect(image, now, aspect);
    } catch {
      frame = null; // un fotograma corrupto no debe parar la partida
    }
    image.close();
    scope.postMessage({ frame });
  };
  scope.postMessage({ ready: true });
}, (e) => scope.postMessage({ fail: String(e) }));
