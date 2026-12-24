import { useState } from 'react';
import { CLOTHES, EXTRAS, FACES, HAIR_COLORS, HAIRS, SKINS, type Look } from '../../characters/looks';
import { useStore } from '../../engine/store';
import { eraseAll, save, updateProfile, updateSettings } from '../../fitness/db';
import { ACHIEVEMENTS, dayKey, RECORD_LABELS } from '../../fitness/progress';
import { totalPunches, type Settings } from '../../fitness/types';
import { app, go, MODE_NAMES } from '../app';
import { recalibrate } from '../connection';
import { useMenuScene } from '../MenuScene';
import { Btn, Choice, useMenu } from '../nav';
import { TopBar } from './Home';

const home = () => go({ id: 'home' });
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
  useMenuScene();
  useMenu(home);
  const set = (p: Partial<Look>) => updateProfile({ look: { ...look, ...p } });
  const words = (l: readonly string[]) => l.map((v) => ({ v, name: cap(v) }));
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
        </div>
        <Swatches label="Piel" value={look.skin} options={SKINS} onChange={(skin) => set({ skin })} />
        <Swatches label="Pelo" value={look.hairColor} options={HAIR_COLORS} onChange={(hairColor) => set({ hairColor })} />
        <Swatches label="Camiseta" value={look.shirt} options={CLOTHES} onChange={(shirt) => set({ shirt })} />
        <Swatches label="Pantalón" value={look.shorts} options={CLOTHES} onChange={(shorts) => set({ shorts })} />
        <Swatches label="Guantes" value={look.gloves} options={CLOTHES} onChange={(gloves) => set({ gloves })} />
      </section>
      <nav className="row"><Btn className="main" onClick={home}>Listo</Btn></nav>
    </main>
  );
}

export function ProgressScreen() {
  const { profile: p, history } = useStore(save, (s) => s);
  const [tab, setTab] = useState<'resumen' | 'historial' | 'logros'>('resumen');
  useMenuScene({ side: 1.6 });
  useMenu(home);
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
          })}</dl>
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
          {ACHIEVEMENTS.map((a) => <div key={a.id} tabIndex={-1} className={p.achievements.includes(a.id) ? 'award on' : 'award'}><strong>{a.name}</strong><span>{a.text}</span></div>)}
        </section>
      )}
      <nav className="row"><Btn onClick={home}>Volver</Btn></nav>
    </main>
  );
}

const yes = [{ v: true, name: 'Sí' }, { v: false, name: 'No' }];
const pct = [0, 0.2, 0.4, 0.6, 0.8, 1].map((v) => ({ v, name: v ? `${v * 100} %` : 'Silencio' }));

export const VIEWS = [{ v: 'third' as const, name: 'Tercera persona' }, { v: 'first' as const, name: 'Primera persona' }];

export function SettingsScreen() {
  const s = useStore(save, (x) => x.profile.settings);
  const goals = useStore(save, (x) => x.profile.goals);
  const phone = useStore(app, (x) => x.phone);
  const [erase, setErase] = useState(false);
  useMenuScene({ side: 1.8 });
  useMenu(erase ? () => setErase(false) : home, { key: erase });
  const set = (p: Partial<Settings>) => updateSettings(p);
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
          <Choice label="Efectos de sonido" value={s.sfx} options={pct} onChange={(sfx) => set({ sfx })} />
          <Choice label="Voz del entrenador" value={s.voice} options={yes} onChange={(voice) => set({ voice })} />
        </section>
      </div>
      <nav className="row"><Btn className="main" onClick={home}>Listo</Btn><Btn onClick={() => setErase(true)}>Borrar mis datos</Btn></nav>
      {erase && (
        <div className="modal" data-modal role="dialog" aria-label="Borrar datos">
          <div className="sheet"><h2>¿Borrar todos tus datos?</h2><p>Se perderán el historial, los cinturones, las monedas y los ajustes. No se puede deshacer.</p>
            <nav className="row"><Btn first onClick={() => setErase(false)}>Conservarlos</Btn><Btn className="main" onClick={() => { void eraseAll(); setErase(false); }}>Borrar todo</Btn></nav></div>
        </div>
      )}
    </main>
  );
}
