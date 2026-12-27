import { useState } from 'react';
import type { CatalogItem, CatalogMode } from '../net/protocol';
import { MODE_ART } from '../tv/modeArt';

const HEAD: Record<string, string> = { boxing: 'Elige rival', kick: 'Elige rival', rhythm: 'Elige canción', gym: 'Elige rutina', adventure: 'Elige mundo', sword: 'Elige escenario' };

/** Campeonato y torneo: traen su propia dificultad y asaltos, así que van antes de las opciones. */
const OWN = new Set(['carrera', 'torneo']);

const Art = ({ id }: { id: string }) => <svg viewBox="0 0 100 104" aria-hidden="true"><path d={MODE_ART[id] ?? MODE_ART.boxing} /></svg>;

function Badge({ i }: { i: CatalogItem }) {
  if (i.off) return <b className="lock" aria-label="Bloqueado" />;
  if (i.stars !== undefined) return <b className="stars" aria-label={`${i.stars} de 3 estrellas`}>{[0, 1, 2].map((k) => <i key={k} className={k < i.stars! ? 'on' : ''} />)}</b>;
  if (i.done) return <b className="done">Ganado</b>;
  if (i.next) return <b className="go">Siguiente</b>;
  return null;
}

/** Menú del juego en el móvil, con las mismas tarjetas que la tele: modo y, dentro, rival, canción, rutina o mundo. */
export function Chooser({ modes, opts, onOption, onPick, onClose }: {
  modes: CatalogMode[]; opts: Record<string, Record<string, string>>; onOption: (mode: string, id: string, v: string) => void;
  onPick: (mode: string, item: string, name: string) => void; onClose: () => void;
}) {
  const [open, setOpen] = useState<string | null>(null);
  const mode = modes.find((m) => m.id === open);
  if (!mode) return (
    <section className="ph-choose">
      <h1>¿A qué jugamos?</h1>
      <div className="ph-modes">
        {modes.map((m) => (
          <button key={m.id} className={m.id} onClick={() => setOpen(m.id)}>
            <Art id={m.id} /><strong>{m.name}</strong>{m.text && <span>{m.text}</span>}
          </button>
        ))}
      </div>
      <button className="ph-plain" onClick={onClose}>Ver la cámara y el mando</button>
    </section>
  );
  const own = mode.items.filter((i) => OWN.has(i.id));
  const rest = mode.items.filter((i) => !OWN.has(i.id));
  const item = (i: CatalogItem) => (
    <button key={i.id} disabled={i.off} className={`${i.next ? 'next' : ''} ${OWN.has(i.id) ? 'own' : ''}`} onClick={() => onPick(mode.id, i.id, i.name)}>
      <span className="txt">{i.name}{i.note && <small>{i.note}</small>}{i.record ? <small className="rec">Récord {i.record.toLocaleString('es-ES')}</small> : null}</span>
      <Badge i={i} />
    </button>
  );
  return (
    <section className={`ph-choose in ${mode.id}`}>
      <header className={`ph-hero ${mode.id}`}>
        <button className="back" onClick={() => setOpen(null)} aria-label="Elegir otro modo" />
        <div><strong>{mode.name}</strong>{mode.text && <span>{mode.text}</span>}</div>
        <Art id={mode.id} />
      </header>
      {own.length > 0 && <div className="ph-items">{own.map(item)}</div>}
      {own.length > 0 && <p className="ph-own">Ya traen su dificultad y sus asaltos.</p>}
      {mode.options?.map((o) => (
        <div key={o.id} className="ph-opt" role="group" aria-label={o.name}>
          <span>{o.name}</span>
          <div>{o.values.map((x) => <button key={x.v} aria-pressed={x.v === (opts[mode.id]?.[o.id] ?? o.value)} onClick={() => onOption(mode.id, o.id, x.v)}>{x.name}</button>)}</div>
        </div>
      ))}
      <h2>{own.length ? 'Combate libre' : HEAD[mode.id] ?? 'Elige'}</h2>
      <div className="ph-items">{rest.map(item)}</div>
      <button className="ph-plain" onClick={() => setOpen(null)}>Elegir otro modo</button>
    </section>
  );
}
