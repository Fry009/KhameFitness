import { useState } from 'react';
import type { CatalogMode } from '../net/protocol';

/** Menú del juego en el móvil: modo y, dentro, rival, canción, rutina o mundo. */
export function Chooser({ modes, onPick, onClose }: { modes: CatalogMode[]; onPick: (mode: string, item: string, name: string) => void; onClose: () => void }) {
  const [open, setOpen] = useState<string | null>(null);
  const mode = modes.find((m) => m.id === open);
  return (
    <section className="ph-choose">
      <h1>{mode ? mode.name : '¿A qué jugamos?'}</h1>
      {!mode && <div className="ph-modes">{modes.map((m) => <button key={m.id} className={m.id} onClick={() => setOpen(m.id)}>{m.name}</button>)}</div>}
      {mode && (
        <div className="ph-items">
          {mode.items.map((i) => <button key={i.id} disabled={i.off} onClick={() => onPick(mode.id, i.id, i.name)}>{i.name}{i.note && <small>{i.note}</small>}</button>)}
        </div>
      )}
      <button className="ph-plain" onClick={() => (mode ? setOpen(null) : onClose())}>{mode ? 'Elegir otro modo' : 'Usar el mando y la cámara'}</button>
    </section>
  );
}
