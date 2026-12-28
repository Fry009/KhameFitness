/** Puente con las apps de Android. En un navegador normal no existe. */
interface Bridge {
  /** JSON con las TV encontradas por WiFi y los dispositivos Bluetooth emparejados. */
  devices(): string;
  connectWifi(host: string, port: number): void;
  connectBluetooth(address: string): void;
  /** JSON con el gran angular trasero, o null. Falta en versiones antiguas de la app. */
  wideCamera?(): string;
  /** Sirve el juego en la WiFi y devuelve JSON con su dirección, o null sin red. Falta en versiones antiguas. */
  shareTv?(): string;
  /** Abre esa dirección en una tele LG; `lgState` cuenta cómo va. */
  openLg?(): void;
  lgState?(): string;
  /** Tablet todo en uno: el juego se muestra aquí, sin TV. */
  playHere(): void;
  /** Pide permiso de Bluetooth y lista los emparejados. */
  enableBluetooth(): void;
  /** Abre los ajustes de Bluetooth para emparejar. Falta en versiones antiguas. */
  bluetoothSettings?(): void;
}
export interface NativeDevices {
  wifi: { name: string; host: string; port: number }[];
  bluetooth: { name: string; address: string }[];
  /** Enlace de emparejamiento leído del QR, si la app se abrió con él. */
  scanned: { host: string; port: number; bt?: string } | null;
}
export const native = (window as unknown as { KhameNative?: Bridge }).KhameNative ?? null;
/** Dirección que hay que abrir en la tele, o null si el móvil no está en una WiFi. */
export function shareTv(): string | null {
  try {
    return JSON.parse(native?.shareTv?.() ?? 'null');
  } catch {
    return null;
  }
}
/** Gran angular que abre la propia app; `key` autoriza a leer su imagen. */
export function nativeWide(): { zoom: number; front?: number; key: string } | null {
  try {
    return JSON.parse(native?.wideCamera?.() ?? 'null');
  } catch {
    return null;
  }
}
export function nativeDevices(): NativeDevices {
  try {
    return JSON.parse(native!.devices());
  } catch {
    return { wifi: [], bluetooth: [], scanned: null };
  }
}
