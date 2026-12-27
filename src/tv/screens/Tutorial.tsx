import { useEffect, useMemo, useRef, useState } from 'react';
import { audio, say } from '../../audio/audio';
import { input } from '../../engine/input';
import { useStore } from '../../engine/store';
import { save } from '../../fitness/db';
import type { ExerciseId } from '../../modes/gym/routine';
import type { Move } from '../../pose/types';
import { CAL_TEXT, FramePreview } from '../../ui/framing';
import { app, go } from '../app';
import { recalibrate, startWebcam, usingWebcam } from '../connection';
import { useMenuScene } from '../MenuScene';
import { Btn, useMenu } from '../nav';

interface Step { title: string; text: string; demo: ExerciseId; need: number; legs?: boolean; test: (m: Move) => boolean }
const STEPS: Step[] = [
  { title: 'Golpea con la izquierda', text: 'Estira el brazo hacia la pantalla y recógelo rápido.', demo: 'saco', need: 3, test: (m) => m.k === 'punch' && m.hand === 'L' },
  { title: 'Ahora con la derecha', text: 'Gira un poco la cadera para dar más fuerte.', demo: 'saco', need: 3, test: (m) => m.k === 'punch' && m.hand === 'R' },
  { title: 'Gancho o uppercut', text: 'Con el codo doblado: de lado a lado o de abajo arriba.', demo: 'combos', need: 2, test: (m) => m.k === 'punch' && (m.type === 'hook' || m.type === 'uppercut') },
  { title: 'Esquiva a los lados', text: 'Da un paso o inclínate a un lado y vuelve al centro.', demo: 'esquivas', need: 2, test: (m) => m.k === 'dodge' },
  { title: 'Haz una sentadilla', text: 'Cadera atrás y espalda recta. También sirve para agacharte.', demo: 'sentadillas', need: 2, test: (m) => m.k === 'squat' },
  { title: 'Sube las rodillas', text: 'Una y otra, a la altura de la cadera.', demo: 'rodillas', need: 3, legs: true, test: (m) => m.k === 'knee' },
  { title: 'Da una patada', text: 'Sube la rodilla y estira la pierna: al frente o girando la cadera. Hazlo con espacio.', demo: 'rodillas', need: 2, legs: true, test: (m) => m.k === 'kick' },
  { title: 'Marcha en el sitio', text: 'Así se avanza en la aventura. Corre para ir más rápido.', demo: 'marcha', need: 8, legs: true, test: (m) => m.k === 'step' },
  { title: 'Levanta los dos brazos', text: 'En los menús, este gesto es «volver». Golpear es «aceptar».', demo: 'brazos', need: 2, test: (m) => m.k === 'armsUp' },
];

/** Encuadre, calibración de cámara y prueba de cada movimiento, todo guiado desde la pantalla grande. */
export function Tutorial() {
  const { cal, phone } = useStore(app, (s) => s);
  const voice = save.get().profile.settings.voice;
  const calibrated = !!cal?.done;
  const steps = useMemo(() => STEPS.filter((s) => !s.legs || cal?.legs !== false), [cal?.legs]);
  const [i, setI] = useState(-1);
  const [n, setN] = useState(0);
  const step = calibrated && i >= 0 && i < steps.length ? steps[i] : null;
  const finished = calibrated && i >= steps.length;
  const waiting = !phone || !cal || cal.status === 'no-camera' || cal.status === 'loading';
  useMenuScene({ side: step || finished ? 1 : 1.35, demo: step?.demo ?? null });
  // Aquí los gestos son el ejercicio: no deben pulsar botones.
  useMenu(() => go({ id: 'home' }), { gestures: finished, key: finished });

  useEffect(() => {
    if (!calibrated) return setI(-1);
    audio.fx('go');
    say('¡Calibrado! Vamos a probar los movimientos.', voice);
    const t = window.setTimeout(() => setI(0), 2600);
    return () => clearTimeout(t);
  }, [calibrated]);
  const text = waiting ? null : CAL_TEXT[cal.status];
  const said = useRef('');
  useEffect(() => {
    if (calibrated || !text) return;
    const t = window.setTimeout(() => {
      if (said.current !== text.title) say(text.title, voice);
      said.current = text.title;
    }, 700); // solo si el aviso se mantiene
    return () => clearTimeout(t);
  }, [text?.title, calibrated]);

  useEffect(() => {
    if (!step) {
      if (finished) say('¡Listo! Ya sabes jugar.', voice);
      return;
    }
    say(step.title, voice);
    let count = 0;
    setN(0);
    return input.onMove((m) => {
      if (count >= step.need || !step.test(m)) return;
      setN(++count);
      audio.fx(count >= step.need ? 'perfect' : 'rep');
      if (count >= step.need) window.setTimeout(() => setI((x) => x + 1), 750);
    });
  }, [step, finished]);

  return (
    <main className="screen tutorial">
      {!calibrated && (
        <>
          <section className="tut-text">
            <h1>{waiting ? (usingWebcam() ? 'Apoya la tablet' : 'Coloca el móvil') : text!.title}</h1>
            <p className="lead">{waiting ? (usingWebcam() ? 'Déjala de pie sobre una mesa, con la cámara selfie mirando hacia ti, y aléjate un par de metros.' : 'Apóyalo justo debajo de la pantalla, con la cámara mirando hacia ti y sin nada delante.') : text!.text}</p>
            {waiting ? (
              <>
                <div className="places">
                  <figure><div className="tvset"><i className="mob v" /></div><figcaption><b>En vertical</b> si hay poco fondo: se te ve entero desde más cerca.</figcaption></figure>
                  <figure><div className="tvset"><i className="mob h" /></div><figcaption><b>En horizontal</b> si te mueves mucho hacia los lados.</figcaption></figure>
                </div>
                <p className={cal?.status === 'loading' ? 'fine' : 'alert'}>{!phone ? 'Esperando al móvil…' : cal?.status === 'loading' ? 'Preparando la cámara…' : usingWebcam() ? 'No se pudo usar la cámara. Revisa el permiso y reinténtalo.' : 'Pulsa «Activar cámara» en el móvil.'}</p>
                {usingWebcam() && cal?.status === 'no-camera' && <Btn onClick={() => startWebcam()}>Reintentar</Btn>}
              </>
            ) : (
              <>
                <div className="meter" aria-hidden="true"><i style={{ width: `${cal.progress * 100}%` }} /></div>
                <ul className="checks">
                  <li className={cal.light > 0.2 ? 'ok' : 'no'}>{cal.light > 0.2 ? 'Hay buena luz' : 'Hay poca luz: enciende una lámpara'}</li>
                  <li className={cal.fps >= 15 ? 'ok' : 'no'}>{cal.fps >= 15 ? `La cámara va fluida (${cal.fps} fps)` : `La cámara va lenta (${cal.fps} fps): cierra otras apps del móvil`}</li>
                </ul>
              </>
            )}
          </section>
          {!waiting && <FramePreview cal={cal} />}
        </>
      )}
      {calibrated && !step && !finished && (
        <section className="tut-text">
          <h1>¡Calibrado!</h1>
          <p className="lead">
            {Math.abs(cal.roll) > 2 || Math.abs(cal.pitch) > 5 ? `El móvil está inclinado ${Math.max(Math.abs(cal.roll), Math.abs(cal.pitch))}°. Ya está corregido.` : 'La cámara está bien colocada.'}
            {!cal.legs && ' No se te ven las piernas: no contaré pasos ni rodillas.'}
          </p>
        </section>
      )}
      {step && (
        <section className="tut-text">
          <p className="count">{i + 1} de {steps.length}</p>
          <h1>{step.title}</h1>
          <p className="lead">{step.text}</p>
          <div className="dots" role="status" aria-label={`${n} de ${step.need}`}>{Array.from({ length: step.need }, (_, k) => <i key={k} className={k < n ? 'on' : ''} />)}</div>
        </section>
      )}
      {finished && (
        <section className="tut-text">
          <h1>¡Ya sabes jugar!</h1>
          <p className="lead">Si mueves el móvil, vuelve a calibrar desde Ajustes.</p>
        </section>
      )}
      <nav className="row">
        {finished
          ? <Btn first className="main" onClick={() => go({ id: 'home' })}>A jugar</Btn>
          : <>
              {step && <Btn hint="Pasa al siguiente movimiento" onClick={() => setI(i + 1)}>Saltar este paso</Btn>}
              <Btn first hint="Al menú principal; puedes volver cuando quieras" onClick={() => go({ id: 'home' })}>Salir del tutorial</Btn>
            </>}
        {phone && calibrated && <Btn onClick={recalibrate}>Volver a calibrar</Btn>}
      </nav>
    </main>
  );
}
