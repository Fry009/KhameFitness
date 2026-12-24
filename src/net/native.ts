/** Puente con las apps de Android. En un navegador normal no existe. */
interface Bridge {
  /** JSON con las TV encontradas por WiFi y los dispositivos Bluetooth emparejados. */
  devices(): string;
  connectWifi(host: string, port: number): void;
  connectBluetooth(address: string): void;
  /** Tablet todo en uno: el juego se muestra aquí, sin TV. */
  playHere(): void;
  /** Pide permiso de Bluetooth y lista los emparejados. */
  enableBluetooth(): void;
}
export interface NativeDevices {
  wifi: { name: string; host: string; port: number }[];
  bluetooth: { name: string; address: string }[];
  /** Enlace de emparejamiento leído del QR, si la app se abrió con él. */
  scanned: { host: string; port: number } | null;
}
export const native = (window as unknown as { KhameNative?: Bridge }).KhameNative ?? null;
export function nativeDevices(): NativeDevices {
  try {
    return JSON.parse(native!.devices());
  } catch {
    return { wifi: [], bluetooth: [], scanned: null };
  }
}
