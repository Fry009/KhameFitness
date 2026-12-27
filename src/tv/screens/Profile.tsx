import { useState } from 'react';
import { audio } from '../../audio/audio';
import { ACCENTS, CLOTHES, EXTRAS, FACES, HAIR_COLORS, HAIRS, SKINS, TOPS, type Look } from '../../characters/looks';
import { useStore } from '../../engine/store';
import { eraseAll, save, updateProfile, updateSettings } from '../../fitness/db';
import { ACHIEVEMENTS, dayKey, levelOf, RECORD_LABELS, streak, tourneyBest } from '../../fitness/progress';
import { totalPunches, type Profile, type Settings } from '../../fitness/types';
import { app, go, MODE_NAMES, type ProgressTab } from '../app';
import { recalibrate } from '../connection';
import { useMenuScene } from '../MenuScene';
import { Btn, Choice, useMenu } from '../nav';
import { TopBar } from './Home';

const home = () => go({ id: 'home' });
const hub = () => go({ id: 'profile' });

const ICONS = {
  avatar: 'M12 12a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9zm0 2c-4.4 0-8 2.2-8 5v2h16v-2c0-2.8-3.6-5-8-5z',
  logros: 'M7 3h10v2h3v3a4 4 0 0 1-4 4h-.3A5 5 0 0 1 13 14.9V18h3v3H8v-3h3v-3.1A5 5 0 0 1 8.3 12H8a4 4 0 0 1-4-4V5h3V3zM6 7v1a2 2 0 0 0 2 2V7H6zm12 0h-2v3a2 2 0 0 0 2-2V7z',
  progress: 'M4 20h16v-2H4v2zm1-4h3V9H5v7zm5 0h3V4h-3v12zm5 0h3v-5h-3v5z',
  settings: 'M4 6h9v2H4zm13 0h3v2h-3zm-3-2h2v6h-2zM4 16h3v2H4zm7 0h9v2h-9zm-3-2h2v6H8z',
};

const earned = (ids: string[]) => ACHIEVEMENTS.filter((a) => ids.includes(a.id)).length;
/** Primero los conseguidos; luego, los que tienes más cerca. */
const awards = (p: Profile) => ACHIEVEMENTS.map((a) => {
  const [done, goal] = a.progress?.(p) ?? [0, 0];
  return { a, on: p.achievements.includes(a.id), done, goal };
}).sort((x, y) => +y.on - +x.on || (y.goal ? y.done / y.goal : 0) - (x.goal ? x.done / x.goal : 0));

/** Todo lo tuyo en un sitio: personaje, logros, progreso y ajustes. */
export function ProfileScreen() {
  const { profile: p, history } = useStore(save, (s) => s);
  useMenuScene();
  useMenu(home);
  const lv = levelOf(p.xp);
  const days = streak(history);
  const got = earned(p.achievements);
  const tiles: { id: keyof typeof ICONS; name: string; text: string; open: () => void }[] = [
    { id: 'avatar', name: 'Personaje', text: 'Peinado, ropa y colores', open: () => go({ id: 'avatar' }) },
    { id: 'logros', name: 'Logros', text: `${got} de ${ACHIEVEMENTS.length} conseguidos`, open: () => go({ id: 'progress', tab: 'logros' }) },
    { id: 'progress', name: 'Progreso', text: 'Minutos, récords e historial', open: () => go({ id: 'progress' }) },
    { id: 'settings', name: 'Ajustes', text: 'Imagen, sonido y movimiento', open: () => go({ id: 'settings' }) },
  ];
  return (
    <main className="screen profile">
      <TopBar title="Tu perfil" />
      <section className="me-card">
        <h2>{p.name}</h2>
        <p>Nivel {lv.level} · faltan {lv.next.toLocaleString('es')} XP</p>
        <i className="meter"><i style={{ width: `${lv.progress * 100}%` }} /></i>
        <dl className="facts">
          <div><dt>Sesiones</dt><dd>{p.totals.sessions}</dd></div>
          <div><dt>Racha</dt><dd>{days} {days === 1 ? 'día' : 'días'}</dd></div>
          <div><dt>Logros</dt><dd>{got}<small> / {ACHIEVEMENTS.length}</small></dd></div>
        </dl>
      </section>
      <nav className="hub">
        {tiles.map((t, i) => (
          <button key={t.id} type="button" data-nav={i ? '' : 'first'} className={`tile ${t.id}`} onClick={t.open}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d={ICONS[t.id]} /></svg>
            <strong>{t.name}</strong><span>{t.text}</span>
          </button>
        ))}
      </nav>
      <nav className="row"><Btn onClick={home}>Volver</Btn></nav>
    </main>
  );
}
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

function Swatches({ label, value, options, onChange }: { label: string; value: string; options: string[]; onChange: (v: string) => void }) {
  return (
    <div className="swatches" role="group" aria-label={label}><span>{label}</span>
      {options.map((c, i) => <button key={c} type="button" data-nav="" aria-label={`${label} ${i + 1}`} aria-pressed={c === value} style={{ background: c }} onClick={() => onChange(c)} />)}
    </div>
  );
}

export function AvatarScreen() {
  const { look, name } = useStore(save, (s) => s.profile);
  useMenuScene({ turn: true });
  useMenu(hub);
  const set = (p: Partial<Look>) => updateProfile({ look: { ...look, ...p } });
  const words = (l: readonly string[]) => l.map((v) => ({ v, name: cap(v) }));
  const any = <T,>(l: readonly T[]) => l[Math.floor(Math.random() * l.length)];
  const surprise = () => set({
    hair: any(HAIRS), face: any(FACES), extra: any(EXTRAS), top: any(TOPS), skin: any(SKINS), hairColor: any(HAIR_COLORS),
    shirt: any(CLOTHES), shorts: any(CLOTHES), gloves: any(CLOTHES), accent: any(ACCENTS),
  });
  return (
    <main className="screen">
      <TopBar title="Tu personaje" />
      <section className="panel wide">
        <label className="field">Nombre<input data-nav="" maxLength={14} value={name} onChange={(e) => updateProfile({ name: e.target.value })} /></label>
        <div className="grid2">
          <Choice first label="Peinado" value={look.hair} options={words(HAIRS)} onChange={(v) => set({ hair: v as Look['hair'] })} />
          <Choice label="Cara" value={look.face} options={words(FACES)} onChange={(v) => set({ face: v as Look['face'] })} />
          <Choice label="Complemento" value={look.extra} options={words(EXTRAS)} onChange={(v) => set({ extra: v as Look['extra'] })} />
          <Choice label="Cuerpo" value={look.build} options={[{ v: 0.86, name: 'Delgado' }, { v: 1, name: 'Medio' }, { v: 1.2, name: 'Ancho' }]} onChange={(v) => set({ build: v })} />
          <Choice label="Arriba" value={look.top ?? 'camiseta'} options={[{ v: 'camiseta', name: 'Camiseta' }, { v: 'tirantes', name: 'Sin mangas' }, { v: 'sudadera', name: 'Sudadera' }]} onChange={(top) => set({ top })} />
          <Choice label="Altura" value={look.height} options={[{ v: 0.94, name: 'Bajo' }, { v: 1, name: 'Medio' }, { v: 1.06, name: 'Alto' }]} onChange={(height) => set({ height })} />
        </div>
        <Swatches label="Piel" value={look.skin} options={SKINS} onChange={(skin) => set({ skin })} />
        <Swatches label="Pelo" value={look.hairColor} options={HAIR_COLORS} onChange={(hairColor) => set({ hairColor })} />
        <Swatches label="Camiseta" value={look.shirt} options={CLOTHES} onChange={(shirt) => set({ shirt })} />
        <Swatches label="Pantalón" value={look.shorts} options={CLOTHES} onChange={(shorts) => set({ shorts })} />
        <Swatches label="Guantes" value={look.gloves} options={CLOTHES} onChange={(gloves) => set({ gloves })} />
        <Swatches label="Detalles" value={look.accent ?? ACCENTS[0]} options={ACCENTS} onChange={(accent) => set({ accent })} />
      </section>
      <nav className="row"><Btn className="main" onClick={hub}>Listo</Btn><Btn onClick={surprise}>Sorpréndeme</Btn></nav>
    </main>
  );
}

export function ProgressScreen({ tab: initial = 'resumen' }: { tab?: ProgressTab }) {
  const { profile: p, history } = useStore(save, (s) => s);
  const [tab, setTab] = useState<ProgressTab>(initial);
  useMenuScene({ side: 1.6 });
  useMenu(hub);
  const tourney = tourneyBest(p);
  const days = Array.from({ length: 7 }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() - 6 + i);
    const min = history.filter((h) => dayKey(h.at) === dayKey(+d)).reduce((s, h) => s + h.activeSeconds / 60, 0);
    return { key: dayKey(+d), name: d.toLocaleDateString('es', { weekday: 'short' }), min: Math.round(min) };
  });
  const max = Math.max(p.goals.dailyMinutes, ...days.map((d) => d.min));
  const t = p.totals;
  return (
    <main className="screen">
      <TopBar title="Tu progreso" />
      <nav className="row tabs">{(['resumen', 'historial', 'logros'] as const).map((x) => <Btn key={x} first={x === tab} aria-pressed={x === tab} onClick={() => setTab(x)}>{cap(x)}</Btn>)}</nav>
      {tab === 'resumen' && (
        <section className="panel wide">
          <h2>Minutos activos, últimos 7 días</h2>
          <div className="week">{days.map((d) => <div key={d.key}><b>{d.min || ''}</b><i style={{ height: `${(d.min / max) * 100}%` }} /><span>{d.name}</span></div>)}</div>
          <dl className="facts">
            <div><dt>Golpes</dt><dd>{totalPunches(t).toLocaleString('es')}</dd></div>
            <div><dt>Patadas</dt><dd>{t.kicks.toLocaleString('es')}</dd></div>
            <div><dt>Kcal estimadas</dt><dd>{Math.round(t.calories).toLocaleString('es')}</dd></div>
            <div><dt>Horas activas</dt><dd>{(t.activeSeconds / 3600).toLocaleString('es', { maximumFractionDigits: 1 })}</dd></div>
            <div><dt>Sentadillas</dt><dd>{t.squats}</dd></div>
            <div><dt>Esquivas</dt><dd>{t.dodges}</dd></div>
            <div><dt>Mejor racha</dt><dd>{p.bestStreak} {p.bestStreak === 1 ? 'día' : 'días'}</dd></div>
          </dl>
          <h2>Récords</h2>
          <dl className="facts">{RECORD_LABELS.map((r) => {
            const v = p.records[r.id] ?? 0;
            return <div key={r.id}><dt>{r.label}</dt><dd>{r.id === 'activo' ? `${Math.floor(v / 60)} min` : r.id === 'velocidad' ? `${v} m/s` : v}</dd></div>;
          })}{tourney > 0 && <div><dt>Mejor torneo</dt><dd>{tourney} {tourney === 1 ? 'rival' : 'rivales'}</dd></div>}</dl>
        </section>
      )}
      {tab === 'historial' && (
        <section className="panel wide list">
          {!history.length && <p>Aquí aparecerán tus entrenamientos. Juega cualquier modo para estrenarlo.</p>}
          {[...history].reverse().slice(0, 40).map((h) => (
            <button type="button" data-nav="" className="entry" key={h.at}>
              <span>{new Date(h.at).toLocaleDateString('es', { day: 'numeric', month: 'short' })}</span><strong>{h.title}<small>{MODE_NAMES[h.mode]}</small></strong>
              <span>{Math.max(1, Math.round(h.seconds / 60))} min</span><span>{totalPunches(h)} golpes</span><span>{Math.round(h.calories)} kcal</span>
            </button>
          ))}
        </section>
      )}
      {tab === 'logros' && (
        <section className="panel wide awards">
          <h2>{earned(p.achievements)} de {ACHIEVEMENTS.length} logros · cada uno da 20 monedas</h2>
          {awards(p).map(({ a, on, done, goal }) => {
            return (
              <button type="button" data-nav="" key={a.id} className={on ? 'award on' : 'award'}>
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d={ICONS.logros} /></svg>
                <strong>{a.name}</strong><span>{a.text}</span>
                {!on && goal > 1 && <i className="meter" title={`${done} de ${goal}`}><i style={{ width: `${(done / goal) * 100}%` }} /><b>{done.toLocaleString('es')} / {goal.toLocaleString('es')}</b></i>}
              </button>
            );
          })}
        </section>
      )}
      <nav className="row"><Btn onClick={hub}>Volver</Btn></nav>
    </main>
  );
}

const yes = [{ v: true, name: 'Sí' }, { v: false, name: 'No' }];
const pct = [0, 0.2, 0.4, 0.6, 0.8, 1].map((v) => ({ v, name: v ? `${v * 100} %` : 'Silencio' }));

export const VIEWS = [{ v: 'third' as const, name: 'Tercera persona' }, { v: 'first' as const, name: 'Primera persona' }];

export function SettingsScreen({ back = 'profile' }: { back?: 'home' | 'profile' }) {
  const leave = back === 'home' ? home : hub;
  const s = useStore(save, (x) => x.profile.settings);
  const goals = useStore(save, (x) => x.profile.goals);
  const phone = useStore(app, (x) => x.phone);
  const [erase, setErase] = useState(false);
  useMenuScene({ side: 1.8 });
  useMenu(erase ? () => setErase(false) : leave, { key: erase });
  const set = (p: Partial<Settings>) => updateSettings(p);
  // Se oye al momento cómo queda el volumen nuevo.
  const sfx = (v: number) => {
    set({ sfx: v });
    audio.setVolumes(s.music, v);
    audio.fx('hit', 0.7);
  };
  const goal = (p: Partial<typeof goals>) => updateProfile({ goals: { ...goals, ...p } });
  return (
    <main className="screen settings">
      <TopBar title="Ajustes" />
      <div className="cols">
        <section>
          <h2>Entrenamiento</h2>
          <Choice first label="Intensidad" value={s.intensity} options={(['suave', 'media', 'alta'] as const).map((v) => ({ v, name: cap(v) }))} onChange={(intensity) => set({ intensity })} />
          <Choice label="Tu peso" hint="Solo para estimar calorías" value={s.weightKg} options={Array.from({ length: 23 }, (_, i) => ({ v: 40 + i * 5, name: `${40 + i * 5} kg` }))} onChange={(weightKg) => set({ weightKg })} />
          <Choice label="Calentar antes de jugar" value={s.warmup} options={yes} onChange={(warmup) => set({ warmup })} />
          <Choice label="Proponer vuelta a la calma" value={s.cooldown} options={yes} onChange={(cooldown) => set({ cooldown })} />
          <Choice label="Descanso" value={s.restSeconds} options={[10, 20, 30, 45, 60].map((v) => ({ v, name: `${v} s` }))} onChange={(restSeconds) => set({ restSeconds })} />
          <Choice label="Duración del asalto" value={s.roundSeconds} options={[60, 90, 120, 180].map((v) => ({ v, name: `${v} s` }))} onChange={(roundSeconds) => set({ roundSeconds })} />
          <Choice label="Minutos al día" value={goals.dailyMinutes} options={[5, 10, 15, 20, 30, 45].map((v) => ({ v, name: `${v}` }))} onChange={(dailyMinutes) => goal({ dailyMinutes })} />
          <Choice label="Golpes al día" value={goals.dailyPunches} options={[100, 200, 300, 500, 800].map((v) => ({ v, name: `${v}` }))} onChange={(dailyPunches) => goal({ dailyPunches })} />
          <Choice label="Sesiones a la semana" value={goals.weeklySessions} options={[2, 3, 4, 5, 6, 7].map((v) => ({ v, name: `${v}` }))} onChange={(weeklySessions) => goal({ weeklySessions })} />
        </section>
        <section>
          <h2>Movimiento</h2>
          <Choice label="Guardia" value={s.stance} options={[{ v: 'orthodox', name: 'Diestro' }, { v: 'southpaw', name: 'Zurdo' }]} onChange={(stance) => set({ stance })} />
          <Choice label="Sensibilidad" hint="Súbela si no detecta tus golpes" value={s.sensitivity} options={[{ v: 0.8, name: 'Baja' }, { v: 1, name: 'Normal' }, { v: 1.3, name: 'Alta' }, { v: 1.6, name: 'Muy alta' }]} onChange={(sensitivity) => set({ sensitivity })} />
          <Choice label="Retardo en el modo rítmico" hint="Súbelo si tus golpes cuentan tarde" value={s.delayMs} options={[0, 50, 90, 130, 170, 210, 260].map((v) => ({ v, name: `${v} ms` }))} onChange={(delayMs) => set({ delayMs })} />
          {phone && <Btn onClick={() => { recalibrate(); go({ id: 'tutorial' }); }}>Calibrar la cámara</Btn>}
          <h2>Imagen y sonido</h2>
          <Choice label="Cámara del boxeo" value={s.view} options={VIEWS} onChange={(view) => set({ view })} />
          <Choice label="Efectos luminosos" value={s.lights} options={yes} onChange={(lights) => set({ lights })} />
          <Choice label="Sacudida de cámara" value={s.shake} options={yes} onChange={(shake) => set({ shake })} />
          <Choice label="Calidad gráfica" value={s.quality} options={(['auto', 'baja', 'alta'] as const).map((v) => ({ v, name: cap(v) }))} onChange={(quality) => set({ quality })} />
          <Choice label="Música" value={s.music} options={pct} onChange={(music) => set({ music })} />
          <Choice label="Efectos de sonido" value={s.sfx} options={pct} onChange={sfx} />
          <Choice label="Voz del entrenador" value={s.voice} options={yes} onChange={(voice) => set({ voice })} />
        </section>
      </div>
      <nav className="row"><Btn className="main" onClick={leave}>Listo</Btn><Btn onClick={() => setErase(true)}>Borrar mis datos</Btn></nav>
      {erase && (
        <div className="modal" data-modal role="dialog" aria-label="Borrar datos">
          <div className="sheet"><h2>¿Borrar todos tus datos?</h2><p>Se perderán el historial, los cinturones, las monedas y los ajustes. No se puede deshacer.</p>
            <nav className="row"><Btn first onClick={() => setErase(false)}>Conservarlos</Btn><Btn className="main" onClick={() => { void eraseAll(); setErase(false); }}>Borrar todo</Btn></nav></div>
        </div>
      )}
    </main>
  );
}
