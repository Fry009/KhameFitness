/** Lo que dice un QR de KhameBox: la app de la tele o la página del PC. */
export type QrTarget =
  | { kind: 'tv'; host: string; port: number; bt?: string }
  /** `port` falta en los QR antiguos, que llevaban a la versión del navegador. */
  | { kind: 'pc'; host: string; port?: number; room: string; url: string; bt?: string };

const IP = /^\d{1,3}(\.\d{1,3}){3}$/;

/** Interpreta el texto de un QR; null si no es de KhameBox. */
export function parseQr(text: string): QrTarget | null {
  const raw = text.trim();
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return null;
  }
  // Nombre Bluetooth de la pantalla, por si no se llega por WiFi.
  const name = u.searchParams.get('bt')?.slice(0, 80);
  const bt = name ? { bt: name } : {};
  if (u.protocol === 'khamebox:') {
    // khamebox://tv?h=192.168.1.20&p=8787 (algunos lectores ponen «tv» como ruta y no como host)
    const host = u.searchParams.get('h') ?? '';
    const port = Number(u.searchParams.get('p'));
    if (!IP.test(host) || !Number.isInteger(port) || port < 10 || port > 65535) return null;
    return { kind: 'tv', host, port, ...bt };
  }
  if (u.protocol === 'http:' || u.protocol === 'https:') {
    const room = u.searchParams.get('sala')?.toUpperCase() ?? '';
    if (!/^[A-Z0-9]{5}$/.test(room) || !/^\/(movil|abrir)\/?$/.test(u.pathname)) return null;
    if (u.pathname.startsWith('/abrir')) return { kind: 'pc', host: u.hostname, port: Number(u.port) || 80, room, url: raw, ...bt };
    return { kind: 'pc', host: u.hostname, room, url: raw };
  }
  return null;
}
