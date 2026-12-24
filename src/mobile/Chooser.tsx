import { useState } from 'react';
import type { CatalogMode } from '../net/protocol';

const HEAD: Record<string, string> = { boxing: 'Elige rival y empieza', kick: 'Elige rival y empieza', rhythm: 'Elige canción y empieza', gym: 'Elige y empieza', adventure: 'Elige mundo y empieza' };

/** Menú del juego en el móvil: modo y, dentro, rival, canción, rutina o mundo. */
export function Chooser({ modes, opts, onOption, onPick, onClose }: {
  modes: CatalogMode[]; opts: Record<string, Record<string, string>>; onOption: (mode: string, id: string, v: string) => void;
  onPick: (mode: string, item: string, name: string) => void; onClose: () => void;
}) {
  const [open, setOpen] = useState<string | null>(null);
  const mode = modes.find((m) => m.id === open);
  return (
    <section className="ph-choose">
      <h1>{mode ? mode.name : '¿A qué jugamos?'}</h1>
      {!mode && <div className="ph-modes">{modes.map((m) => <button key={m.id} className={m.id} onClick={() => setOpen(m.id)}>{m.name}</button>)}</div>}
      {mode?.options?.map((o) => (
        <div key={o.id} className="ph-opt" role="group" aria-label={o.name}>
          <span>{o.name}</span>
          <div>{o.values.map((x) => <button key={x.v} aria-pressed={x.v === (opts[mode.id]?.[o.id] ?? o.value)} onClick={() => onOption(mode.id, o.id, x.v)}>{x.name}</button>)}</div>
        </div>
      ))}
      {mode && <h2>{HEAD[mode.id]}</h2>}
      {mode && (
        <div className="ph-items">
          {mode.items.map((i) => <button key={i.id} disabled={i.off} onClick={() => onPick(mode.id, i.id, i.name)}>{i.name}{i.note && <small>{i.note}</small>}</button>)}
        </div>
      )}
      <button className="ph-plain" onClick={() => (mode ? setOpen(null) : onClose())}>{mode ? 'Elegir otro modo' : 'Usar el mando y la cámara'}</button>
    </section>
  );
}
