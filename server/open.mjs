// Página a la que lleva el QR del PC cuando se lee con la cámara del móvil: abre la app ya conectada.
const STORE = 'https://play.google.com/store/apps/details?id=com.khamesoul.khamefitness';

/** `url` es la dirección completa del QR; `browser`, la versión HTTPS para jugar sin la app. */
export function openPage(url, browser) {
  const room = /^[A-Z0-9]{5}$/i.test(url.searchParams.get('sala') ?? '') ? url.searchParams.get('sala').toUpperCase() : '';
  const bt = url.searchParams.get('bt')?.slice(0, 80);
  const app = `intent://tv?h=${url.hostname}&p=${url.port || 80}${bt ? `&bt=${encodeURIComponent(bt)}` : ''}#Intent;scheme=khamebox;S.browser_fallback_url=${encodeURIComponent(STORE)};end`;
  const attr = (s) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;');
  return `<!doctype html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>KhameBox Fitness</title>
<style>
body{margin:0;min-height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:18px;padding:24px;box-sizing:border-box;font:600 17px/1.45 system-ui,sans-serif;text-align:center;color:#12304a;background:linear-gradient(#5cb8f2,#d9f1ff)}
h1{margin:0;font-size:34px}p{margin:0;max-width:340px}a{color:inherit}
.go{display:block;padding:20px 34px;border-radius:18px;background:#e5383b;color:#fff;font-size:21px;font-weight:800;text-decoration:none}
</style></head><body>
<h1>KhameBox</h1>
<p>Abre la app y este móvil será tu cámara y tu mando.</p>
<a class="go" href="${attr(app)}">Abrir KhameBox</a>
<p><a href="${STORE}">Instalar la app</a></p>
<p><a href="${attr(`${browser}/movil?sala=${room}`)}">Jugar en el navegador</a> (avisará del certificado: acepta para seguir)</p>
</body></html>`;
}
