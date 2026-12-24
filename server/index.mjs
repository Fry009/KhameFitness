// Servidor local de KhameBox Fitness.
//   HTTP  (8080) -> televisión: sin avisos de certificado en navegadores de Smart TV.
//   HTTPS (8443) -> móvil: el navegador solo da acceso a la cámara en contexto seguro.
import http from 'node:http';
import https from 'node:https';
import os from 'node:os';
import path from 'node:path';
import { createReadStream, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import selfsigned from 'selfsigned';
import { announceWifi, listenBluetooth, watchCable } from './links.mjs';
import { createRelay } from './relay.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');
const WASM = path.join(ROOT, 'node_modules/@mediapipe/tasks-vision/wasm');
const DEV = process.argv.includes('--dev');
const HTTP_PORT = Number(process.env.PORT ?? 8080);
const HTTPS_PORT = Number(process.env.HTTPS_PORT ?? 8443);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.wasm': 'application/wasm',
  '.glb': 'model/gltf-binary',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.task': 'application/octet-stream',
};

function lanAddresses() {
  let nets = {};
  try {
    nets = os.networkInterfaces();
  } catch {
    // Algunos entornos (Termux/PRoot) no permiten enumerar interfaces.
  }
  const all = Object.entries(nets)
    .filter(([name]) => !/^(docker|br-|veth|virbr|vmnet|tun|tap)/.test(name))
    .flatMap(([, list]) => list ?? [])
    .filter((n) => n.family === 'IPv4' && !n.internal)
    .map((n) => n.address);
  const rank = (ip) => (ip.startsWith('192.168.') ? 0 : ip.startsWith('10.') ? 1 : 2);
  return all.sort((a, b) => rank(a) - rank(b));
}

async function certificate(ips) {
  if (process.env.KB_CERT && process.env.KB_KEY) {
    return { cert: readFileSync(process.env.KB_CERT), key: readFileSync(process.env.KB_KEY) };
  }
  const dir = path.join(ROOT, '.cert');
  const file = path.join(dir, 'cert.json');
  if (existsSync(file)) {
    const saved = JSON.parse(readFileSync(file, 'utf8'));
    if (saved.expires > Date.now() && ips.every((ip) => saved.ips.includes(ip))) return saved;
  }
  const names = [
    { type: 2, value: 'localhost' },
    { type: 7, ip: '127.0.0.1' },
    ...ips.map((ip) => ({ type: 7, ip })),
  ];
  const notAfterDate = new Date(Date.now() + 365 * 864e5);
  const pems = await selfsigned.generate([{ name: 'commonName', value: 'KhameBox Fitness' }], {
    keySize: 2048,
    algorithm: 'sha256',
    notAfterDate,
    extensions: [{ name: 'subjectAltName', altNames: names }],
  });
  const saved = { cert: pems.cert, key: pems.private, ips, expires: +notAfterDate - 864e5 };
  mkdirSync(dir, { recursive: true });
  writeFileSync(file, JSON.stringify(saved), { mode: 0o600 });
  return saved;
}

function sendFile(res, file, cache) {
  res.writeHead(200, {
    'Content-Type': MIME[path.extname(file)] ?? 'application/octet-stream',
    'Content-Length': statSync(file).size,
    'Cache-Control': cache,
    // Solo se habla con este servidor: MediaPipe intentaría mandar estadísticas de uso a Google.
    'Content-Security-Policy': "connect-src 'self' ws: wss: blob: data:",
    'X-Content-Type-Options': 'nosniff',
  });
  createReadStream(file).pipe(res);
}

function resolveInside(base, rel) {
  const file = path.normalize(path.join(base, rel));
  return file.startsWith(base + path.sep) && existsSync(file) && statSync(file).isFile() ? file : null;
}

let vite = null;
let info = {};

function handler(req, res) {
  let pathname;
  try {
    pathname = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  } catch {
    res.writeHead(400).end();
    return;
  }
  if (pathname === '/api/info') {
    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(info));
    return;
  }
  if (pathname.startsWith('/wasm/')) {
    const file = resolveInside(WASM, pathname.slice(6));
    if (file) return sendFile(res, file, 'public, max-age=86400');
  }
  if (vite) return vite.middlewares(req, res);
  const file = resolveInside(DIST, pathname);
  if (file) {
    const hashed = pathname.startsWith('/assets/');
    return sendFile(res, file, hashed ? 'public, max-age=31536000, immutable' : 'no-cache');
  }
  if (path.extname(pathname)) {
    res.writeHead(404).end();
    return;
  }
  sendFile(res, path.join(DIST, 'index.html'), 'no-cache');
}

if (!DEV && !existsSync(path.join(DIST, 'index.html'))) {
  console.error('Falta la compilación. Ejecuta primero: npm run build');
  process.exit(1);
}

const ips = process.env.KB_HOST ? [process.env.KB_HOST] : lanAddresses();
const certIps = ips.filter((ip) => /^\d+(\.\d+){3}$/.test(ip));
const httpServer = http.createServer(handler);
const httpsServer = https.createServer(await certificate(certIps), handler);

// PUBLIC_URL: para despliegues detrás de un dominio con HTTPS propio.
const phoneUrls = process.env.PUBLIC_URL
  ? [process.env.PUBLIC_URL.replace(/\/$/, '')]
  : (ips.length ? ips : ['localhost']).map((ip) => `https://${ip}:${HTTPS_PORT}`);
info = { phoneUrls };

if (DEV) {
  const { createServer } = await import('vite');
  vite = await createServer({
    root: ROOT,
    appType: 'spa',
    server: { middlewareMode: true, allowedHosts: true, hmr: { server: httpServer } },
  });
}

const atHome = !process.env.PUBLIC_URL;
createRelay([httpServer, httpsServer], { exclusive: !DEV, local: atHome });

for (const [server, port] of [[httpServer, HTTP_PORT], [httpsServer, HTTPS_PORT]]) {
  server.on('error', (err) => {
    console.error(err.code === 'EADDRINUSE' ? `El puerto ${port} ya está en uso. Prueba con otros: PORT=8090 HTTPS_PORT=8453 npm start` : err);
    process.exit(1);
  });
  server.listen(port, '0.0.0.0');
}

console.log('\n  KhameBox Fitness — Tu cuerpo es el mando. Tu salón es el gimnasio.\n');
for (const ip of ips.length ? ips : ['localhost']) console.log(`  Televisión:  http://${ip}:${HTTP_PORT}`);
for (const url of phoneUrls) console.log(`  Móvil:       ${url}/movil  (o escanea el QR de la TV)`);
if (!ips.length) console.log('\n  No se pudo detectar la IP local. Indícala con KB_HOST=192.168.x.x');
console.log('');

if (atHome) {
  const stops = [
    announceWifi(HTTP_PORT, certIps[0]),
    watchCable(HTTP_PORT),
    listenBluetooth(HTTP_PORT, (name) => {
      info.bluetooth = name ?? undefined;
      if (name) console.log(`  Bluetooth: listo. Empareja el móvil con «${name}» y elígelo en la app.`);
    }),
  ];
  for (const signal of ['SIGINT', 'SIGTERM']) {
    process.once(signal, () => {
      setTimeout(() => process.exit(0), 1000).unref();
      void Promise.all(stops.map((stop) => stop())).then(() => process.exit(0));
    });
  }
}
