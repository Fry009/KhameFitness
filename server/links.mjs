// Las tres formas de que el móvil llegue a este PC: WiFi, cable y Bluetooth.
// Ninguna es imprescindible: si algo no está disponible, el juego sigue con las demás.
import { spawn, execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Bonjour } from 'bonjour-service';

/** WiFi: el PC se anuncia como una TV más y la app del móvil lo lista sola. */
export function announceWifi(port, ip, label = os.hostname()) {
  // Con varias tarjetas (VPN, máquinas virtuales) hay que decir cuál es la de casa, y escuchar en todas.
  const bonjour = new Bonjour(ip ? { interface: ip, bind: '0.0.0.0' } : undefined, (err) => console.log(`  WiFi: no se pudo anunciar el PC (${err.message})`));
  // Sin «.local» Android encuentra el servicio pero no su dirección.
  const host = `khamebox-${os.hostname().toLowerCase()}.local`;
  bonjour.publish({ name: `KhameBox ${label}`, type: 'khamebox', port, host, disableIPv6: true, probe: false });
  return () => new Promise((done) => bonjour.unpublishAll(() => bonjour.destroy(done)));
}

function findAdb() {
  const exe = process.platform === 'win32' ? 'adb.exe' : 'adb';
  const sdks = [process.env.ANDROID_HOME, process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Android/Sdk')];
  // El del PATH primero: dos versiones distintas de adb se matan el servidor entre sí.
  const dirs = [...(process.env.PATH ?? '').split(path.delimiter), ...sdks.filter(Boolean).map((d) => path.join(d, 'platform-tools'))];
  return dirs.filter(Boolean).map((d) => path.join(d, exe)).find((f) => existsSync(f));
}

/** Cable: rehace el túnel USB cada vez que aparece un móvil, porque se pierde al soltarse el cable. */
export function watchCable(port) {
  const adb = findAdb();
  if (!adb) return () => {};
  let child;
  let timer;
  let stopped = false;
  const ready = new Set();
  const refresh = () => execFile(adb, ['devices'], (err, out) => {
    if (err || stopped) return;
    const now = [...out.matchAll(/^(\S+)\tdevice\b/gm)].map((m) => m[1]);
    for (const s of ready) if (!now.includes(s)) ready.delete(s);
    for (const serial of now) {
      if (ready.has(serial)) continue;
      ready.add(serial);
      // --no-rebind: no pisa un túnel que otro proyecto tenga en ese puerto.
      execFile(adb, ['-s', serial, 'reverse', '--no-rebind', `tcp:${port}`, `tcp:${port}`], (e) => {
        if (!e) console.log(`  Cable: ${serial} listo. En el móvil: la app, o http://localhost:${port}/movil`);
      });
    }
  });
  const watch = () => {
    child = spawn(adb, ['track-devices'], { stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true });
    child.stdout.on('data', refresh);
    child.on('error', () => {});
    child.on('close', () => {
      ready.clear();
      if (!stopped) timer = setTimeout(watch, 5000);
    });
  };
  watch();
  return () => {
    stopped = true;
    clearTimeout(timer);
    child.kill();
  };
}

/** Bluetooth (solo Windows): Node no lo trae, así que lo recibe un ayudante y lo pasa al servidor. */
export function listenBluetooth(port, onReady) {
  if (process.platform !== 'win32') return () => {};
  const script = path.join(path.dirname(fileURLToPath(import.meta.url)), 'bluetooth.ps1');
  const child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', script, '-Port', String(port)],
    { stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true });
  child.stdin.on('error', () => {});
  child.on('error', () => {});
  child.on('close', () => onReady(null));
  child.stdout.on('data', (d) => {
    const line = d.toString().trim();
    if (line.startsWith('READY')) onReady(os.hostname());
    else if (line) console.log(`  Bluetooth: ${line}`);
  });
  return () => child.kill();
}
