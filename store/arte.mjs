// Icono, cabecera y capturas de la ficha, sacados del propio juego.
// Uso: con `npm run play` en marcha, `node store/arte.mjs`.
import { readFileSync } from 'node:fs';
import { chromium } from 'playwright-core';

const URL_ = 'http://127.0.0.1:8080';
const b = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--enable-gpu', '--autoplay-policy=no-user-gesture-required'] });
const HTML = `<style>*{margin:0}body{background:transparent;overflow:hidden}</style><script type="importmap">{"imports":{"three":"/nm/three/build/three.module.js"}}</script><canvas id=c></canvas>`;

/** Guante del modelo del juego, sin fondo. */
async function icon() {
  const p = await b.newPage({ viewport: { width: 1024, height: 1024 } });
  await p.route('**/icono', (r) => r.fulfill({ contentType: 'text/html', body: HTML }));
  await p.route('**/nm/**', (r) => r.fulfill({ contentType: 'text/javascript', body: readFileSync('node_modules/' + new URL(r.request().url()).pathname.slice(4)) }));
  await p.goto(URL_ + '/icono');
  const png = await p.evaluate(async () => {
    const T = await import('three');
    const { GLTFLoader } = await import('/nm/three/examples/jsm/loaders/GLTFLoader.js');
    const { scene: kit } = await new GLTFLoader().loadAsync('/models/fighter.glb');
    const glove = kit.getObjectByName('glove');
    glove.traverse((o) => { if (o.isMesh) { const c = { gloves: '#ef2f38', white: '#ffffff', accent: '#ffc531' }[o.material.name]; o.material = new T.MeshPhysicalMaterial({ color: c ?? '#fff', roughness: 0.32, clearcoat: 0.7, clearcoatRoughness: 0.25 }); } });
    const g = new T.Group(); glove.position.set(0, -0.1, 0); glove.rotation.set(0, 0, 0); g.add(glove); g.rotation.set(0.12, 0.5, -0.42);
    const s = new T.Scene(); s.add(g, new T.HemisphereLight('#ffffff', '#ff9a7a', 1.6));
    const key = new T.DirectionalLight('#fff6e4', 3.2); key.position.set(-2, 3, 4); const rim = new T.DirectionalLight('#8fd8ff', 2.5); rim.position.set(3, 1, -2); s.add(key, rim);
    const cam = new T.PerspectiveCamera(24, 1, 0.1, 10); cam.position.set(0, 0, 1);
    const r = new T.WebGLRenderer({ canvas: document.querySelector('#c'), alpha: true, antialias: true, preserveDrawingBuffer: true }); r.setSize(1024, 1024); r.toneMapping = T.ACESFilmicToneMapping; r.render(s, cam);
    return document.querySelector('#c').toDataURL();
  });
  const sky = 'radial-gradient(circle at 50% 35%, #8fe0ff 0%, #3fa9f0 55%, #1d6fd0 100%)';
  const draw = async (w, scale, bg, file) => {
    const q = await b.newPage({ viewport: { width: w, height: w } });
    await q.setContent(`<body style="margin:0;background:${bg};display:grid;place-items:center;height:100vh"><img src="${png}" style="width:${scale}%;filter:drop-shadow(0 ${w * 0.02}px ${w * 0.03}px rgba(10,40,90,.35))">`);
    await q.waitForTimeout(200);
    await q.screenshot({ path: file, omitBackground: bg === 'transparent' }); await q.close();
  };
  await draw(512, 104, sky, 'store/icon-512.png');
  await draw(432, 74, 'transparent', 'android/movil/res/mipmap-xxxhdpi/ic_front.png');
  await draw(432, 0, sky, 'android/movil/res/mipmap-xxxhdpi/ic_back.png');
  await p.close();
}

const open = async (w = 1920, h = 1080) => {
  const p = await b.newPage({ viewport: { width: w, height: h } });
  await p.goto(URL_); await p.waitForTimeout(1500);
  await p.getByText('Probar con teclado').click(); await p.waitForTimeout(1200);
  return p;
};
const hidden = '.hud .cue,.warnbar{visibility:hidden}';
const shots = {
  async boxeo(p) { await p.locator('.mode.boxing').click(); await p.waitForTimeout(900); await p.locator('.btn.main').first().click(); await p.waitForTimeout(5600); await p.keyboard.press('KeyC'); await p.waitForTimeout(500); await p.keyboard.press('KeyI'); await p.waitForTimeout(190); },
  async patada(p) { await p.locator('.mode.boxing').click(); await p.waitForTimeout(900); await p.locator('.btn.main').first().click(); await p.waitForTimeout(8600); await p.keyboard.press('KeyX'); await p.waitForTimeout(260); },
  async aventura(p) { await p.locator('.mode.adventure').click(); await p.waitForTimeout(900); await p.locator('.world').first().click(); await p.waitForTimeout(1500); await p.keyboard.down('KeyW'); await p.waitForTimeout(3000); },
  async ritmo(p) { await p.locator('.mode.rhythm').click(); await p.waitForTimeout(900); await p.locator('.song').first().click(); await p.waitForTimeout(12000); await p.keyboard.press('KeyJ'); await p.waitForTimeout(90); },
  async gimnasio(p) { await p.locator('.mode.gym').click(); await p.waitForTimeout(900); await p.locator('.btn.main').first().click(); await p.waitForTimeout(7000); },
};
async function game(name) {
  const p = await open(); await shots[name](p); await p.addStyleTag({ content: hidden });
  await p.screenshot({ path: `store/capturas/${name}.png` }); await p.close();
}
/** El menú del móvil junto a la tele, conectados de verdad. */
async function phone() {
  const tv = await b.newPage({ viewport: { width: 1280, height: 720 } });
  await tv.route('**/api/info', (r) => r.fulfill({ json: { phoneUrls: [], direct: true } }));
  await tv.goto(URL_); await tv.waitForTimeout(1800);
  const ph = await b.newPage({ viewport: { width: 393, height: 760 }, deviceScaleFactor: 2 });
  await ph.goto(`${URL_}/movil?sala=${await tv.evaluate(() => sessionStorage.getItem('kb-room'))}&sim=1`); await ph.waitForTimeout(1500);
  const uri = async (p) => 'data:image/png;base64,' + (await p.screenshot()).toString('base64');
  const tvImg = await uri(tv); const phImg = await uri(ph);
  const q = await b.newPage({ viewport: { width: 1920, height: 1080 } });
  await q.setContent(`<body style="margin:0;height:100vh;background:linear-gradient(#5cb8f2,#cfeeff);position:relative"><img src="${tvImg}" style="position:absolute;left:60px;top:200px;width:1230px;border-radius:14px;border:14px solid #14182b"><img src="${phImg}" style="position:absolute;right:80px;top:120px;width:440px;border-radius:44px;border:12px solid #14182b">`);
  await q.waitForTimeout(300); await q.screenshot({ path: 'store/capturas/movil.png' });
  await Promise.all([tv, ph, q].map((x) => x.close()));
}
async function feature() {
  const p = await open(1024, 500);
  await p.addStyleTag({ content: '.screen>*:not(header),.topbar .stats,.warnbar{display:none!important}.topbar{position:absolute;left:52px;top:150px}.topbar .logo{font-size:76px!important;line-height:.95!important;width:480px}.topbar::after{content:"Tu cuerpo es el mando.";position:absolute;left:4px;top:170px;font-size:28px;font-weight:700;white-space:nowrap}' });
  await p.waitForTimeout(400); await p.screenshot({ path: 'store/cabecera-1024x500.png' }); await p.close();
}
const jobs = { icon, phone, feature, ...Object.fromEntries(Object.keys(shots).map((n) => [n, () => game(n)])) };
const wanted = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(jobs);
for (let i = 0; i < wanted.length; i += 3) await Promise.all(wanted.slice(i, i + 3).map((n) => jobs[n]().catch((e) => console.log(n, 'FALLO', e.message.slice(0, 200)))));
await b.close();
