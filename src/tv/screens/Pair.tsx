import QRCode from 'qrcode';
import { useEffect, useState } from 'react';
import { KEY_HELP } from '../../engine/keyboard';
import { useStore } from '../../engine/store';
import { app, go } from '../app';
import { castPort } from '../../cast/caster';
import { canUseWebcam, startWebcam } from '../connection';
import { useMenuScene } from '../MenuScene';
import { Btn, useMenu } from '../nav';

interface Info { phoneUrls: string[]; pair?: string; open?: string; bluetooth?: string; direct?: boolean }

export function Pair() {
  const { room, link, phone } = useStore(app, (s) => s);
  const [info, setInfo] = useState<Info | null>(null);
  const [qr, setQr] = useState('');
  const [help, setHelp] = useState(false);
  // La app de la tablet entra directa en modo todo en uno.
  useEffect(() => {
    if (!new URLSearchParams(location.search).has('todo') || !canUseWebcam()) return;
    history.replaceState(null, '', '/');
    startWebcam();
    go({ id: 'tutorial' });
  }, []);
  useMenuScene({ side: 1 });
  useMenu(help ? () => setHelp(false) : phone ? () => go({ id: 'home' }) : undefined, { key: help });
  useEffect(() => {
    let live = true;
    const load = () => fetch('/api/info').then((r) => r.json()).then((i: Info) => { if (live) { const direct = !!castPort; app.set({ direct }); setInfo({ ...i, direct }); } }, () => live && setTimeout(load, 1500));
    void load();
    return () => { live = false; };
  }, [link]);
  // El router puede dar otra dirección al PC con esta pantalla abierta: el QR se pone al día solo.
  useEffect(() => {
    if (!info?.open) return;
    const id = window.setInterval(() => fetch('/api/info').then((r) => r.json()).then((i: Info) => setInfo((old) => (old && old.open === i.open && old.bluetooth === i.bluetooth ? old : { ...i, direct: old?.direct })), () => {}), 5000);
    return () => clearInterval(id);
  }, [!!info?.open]);
  const url = info && room ? (info.pair ?? `${info.open ?? `${info.phoneUrls[0]}/movil`}?sala=${room}${info.open && info.bluetooth ? `&bt=${encodeURIComponent(info.bluetooth)}` : ''}`) : '';
  useEffect(() => {
    if (url) void QRCode.toString(url, { type: 'svg', margin: 1, errorCorrectionLevel: 'M' }).then(setQr);
  }, [url]);

  const keyboard = () => {
    app.set({ keyboard: true });
    go({ id: 'home' });
  };
  return (
    <main className="screen pair">
      <header>
        <h1 className="logo">KhameBox <em>Fitness</em></h1>
        <p className="lead">Tu cuerpo es el mando. Tu salón es el gimnasio.</p>
      </header>
      {info?.direct ? (
        <section className="panel">
          <h2>{phone ? 'Móvil conectado' : 'Conectando con tu móvil…'}</h2>
          <p className="lead">Elige el juego en la app del móvil. Esta pantalla lo seguirá sola.</p>
        </section>
      ) : <section className="pair-card">
        <div className="qr" role="img" aria-label="Código QR para conectar el móvil" dangerouslySetInnerHTML={{ __html: qr }} />
        <div>
          <h2>{phone ? 'Móvil conectado' : 'Conecta tu móvil'}</h2>
          <ol>
            <li>Conecta el móvil a la misma WiFi que esta pantalla{info?.bluetooth ? ', o ten el Bluetooth encendido' : ''}.</li>
            <li>{info?.pair ? 'Abre la app KhameBox Móvil. Si no encuentra la TV, escanea este código.' : info?.open ? 'Abre la app KhameBox y pulsa «Escanear QR». También vale la cámara del móvil.' : 'Escanea el código con la cámara del móvil.'}</li>
            <li>Apóyalo debajo de la pantalla, en vertical u horizontal.</li>
          </ol>
          {info?.pair
            ? <p className="fine">{info.bluetooth ? `¿Sin WiFi? Empareja el móvil por Bluetooth con «${info.bluetooth}» y elígela en la app.` : ''}</p>
            : <p className="fine">Código <b className="code">{room || '·····'}</b> en {info?.phoneUrls[0] ?? '…'}/movil para jugar sin la app: el navegador avisará del certificado, acepta para continuar.{info?.bluetooth ? ` Sin WiFi, elige «${info.bluetooth}» por Bluetooth en la app.` : ''}</p>}
          {link !== 'open' && <p className="alert">Sin conexión con el servidor. Reintentando…</p>}
        </div>
      </section>}
      <nav className="row">
        {phone && <Btn first className="main" hint="Al menú principal" onClick={() => go({ id: 'home' })}>Continuar</Btn>}
        {canUseWebcam() && !info?.pair && !info?.direct && <Btn first={!phone} onClick={() => { startWebcam(); go({ id: 'tutorial' }); }}>Jugar aquí con la cámara selfie</Btn>}
        <Btn hint="Juega sin cámara, con el teclado del ordenador" onClick={keyboard}>Probar con teclado</Btn>
        <Btn hint="Qué tecla hace cada golpe" onClick={() => setHelp(true)}>Ver teclas</Btn>
      </nav>
      {help && (
        <div className="modal" data-modal role="dialog" aria-label="Teclas">
          <div className="sheet">
            <h2>Modo de pruebas</h2>
            <dl className="keys">{KEY_HELP.map(([k, t]) => <div key={k}><dt>{k}</dt><dd>{t}</dd></div>)}</dl>
            <Btn first className="main" onClick={() => setHelp(false)}>Entendido</Btn>
          </div>
        </div>
      )}
    </main>
  );
}
