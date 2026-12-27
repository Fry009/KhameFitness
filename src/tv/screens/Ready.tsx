import { useEffect, useState } from 'react';
import { audio, say } from '../../audio/audio';
import { useStore } from '../../engine/store';
import { save } from '../../fitness/db';
import { CAL_TEXT, FramePreview } from '../../ui/framing';
import { app, go, MODE_NAMES, start, type PlaySpec } from '../app';
import { recalibrate } from '../connection';
import { useMenuScene } from '../MenuScene';
import { Btn, useMenu } from '../nav';

const SECONDS = 5;

/** Elegido el juego en el móvil: se coloca, la cámara te ve, aparece tu personaje y cuenta atrás. */
export function Ready({ spec, title }: { spec: PlaySpec; title: string }) {
  const { cal, phone, tracking } = useStore(app, (s) => s);
  const voice = save.get().profile.settings.voice;
  const seen = phone && !!cal?.done && tracking;
  const waiting = !phone || !cal || cal.status === 'no-camera' || cal.status === 'loading';
  const [left, setLeft] = useState(SECONDS);
  useMenuScene({ side: seen ? 0 : 1.35 });
  useMenu(() => go({ id: 'home' }), { gestures: false });
  useEffect(() => {
    setLeft(SECONDS);
    if (!seen) return;
    say(`¡Te veo! ${title}. Empezamos en cinco segundos.`, voice);
    audio.fx('go');
    let n = SECONDS;
    const id = window.setInterval(() => {
      setLeft(--n);
      if (n > 0) return audio.fx('tick');
      clearInterval(id);
      start(spec);
    }, 1000);
    return () => clearInterval(id);
  }, [seen, spec]);

  if (seen) {
    return (
      <main className="screen ready">
        <h1>{title}</h1>
        <p className="ready-count" key={left} role="status">{left || '¡Ya!'}</p>
        <nav className="row"><Btn first hint="Vuelve al menú sin empezar" onClick={() => go({ id: 'home' })}>Cancelar</Btn><Btn hint="Ponte de frente en el centro y el móvil vuelve a medirte" onClick={recalibrate}>Volver a calibrar</Btn></nav>
      </main>
    );
  }
  const lost = !waiting && cal!.done;
  const text = waiting || lost ? null : CAL_TEXT[cal!.status];
  return (
    <main className="screen tutorial">
      <section className="tut-text">
        <p className="count">{MODE_NAMES[spec.mode]} · {title}</p>
        <h1>{waiting ? 'Coloca el móvil' : lost ? 'No te veo' : text!.title}</h1>
        <p className="lead">{waiting ? 'Apóyalo debajo de la pantalla con la cámara mirando hacia ti. En vertical se te ve entero desde más cerca.' : lost ? 'Ponte delante del móvil y empezamos.' : text!.text}</p>
        {waiting
          ? <p className="alert">{!phone ? 'Esperando al móvil…' : cal?.status === 'loading' ? 'Preparando la cámara…' : 'Pulsa «Activar cámara» en el móvil.'}</p>
          : <div className="meter" aria-hidden="true"><i style={{ width: `${(lost ? 0 : cal!.progress) * 100}%` }} /></div>}
      </section>
      {!waiting && <FramePreview cal={cal} />}
      <nav className="row"><Btn first onClick={() => go({ id: 'home' })}>Cancelar</Btn></nav>
    </main>
  );
}
