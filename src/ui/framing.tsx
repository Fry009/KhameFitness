import type { CalMessage } from '../net/protocol';

export const CAL_TEXT: Record<CalMessage['status'], { title: string; text: string }> = {
  'no-camera': { title: 'Activa la cámara', text: 'Pulsa «Activar cámara» en el móvil.' },
  loading: { title: 'Preparando la cámara…', text: 'La primera vez tarda unos segundos.' },
  searching: { title: 'Ponte delante del móvil', text: 'Que se te vea de la cabeza a los pies.' },
  'too-close': { title: 'Da un paso atrás', text: 'Estás demasiado cerca.' },
  'too-far': { title: 'Acércate un poco', text: 'Estás demasiado lejos para verte bien.' },
  'move-left': { title: 'Muévete a tu izquierda', text: 'Colócate en el centro de la silueta.' },
  'move-right': { title: 'Muévete a tu derecha', text: 'Colócate en el centro de la silueta.' },
  'show-legs': { title: 'No se te ven los pies', text: 'Aléjate o inclina un poco el móvil. Si no hay sitio, espera: calibraré solo el tronco.' },
  stand: { title: 'Ponte de pie', text: 'Recto, con las dos piernas estiradas.' },
  hold: { title: '¡Ahí! Quédate quieto', text: 'De pie, con los brazos relajados.' },
  done: { title: '¡Calibrado!', text: 'Ya eres el mando.' },
};

/** Silueta guía de cuerpo entero. */
export const Silhouette = ({ className }: { className?: string }) => (
  <svg className={className} viewBox="0 0 100 200" aria-hidden="true" preserveAspectRatio="xMidYMid meet">
    <path d="M50 8c9 0 14 7 14 15s-4 13-8 16v5c12 2 20 6 22 18l5 40c1 7-8 9-10 2l-7-30-1 34-3 76c0 8-13 8-13 0l-1-60-1 60c0 8-13 8-13 0l-3-76-1-34-7 30c-2 7-11 5-10-2l5-40c2-12 10-16 22-18v-5c-4-3-8-8-8-16S41 8 50 8z"
      fill="none" stroke="currentColor" strokeWidth="2" strokeDasharray="6 4" strokeLinejoin="round" />
  </svg>
);

const LINKS = [[1, 2], [1, 3], [3, 5], [2, 4], [4, 6], [1, 7], [2, 8], [7, 8], [7, 9], [9, 11], [8, 10], [10, 12]];
/** Lo que ve el móvil, reducido a puntos y en espejo, para encuadrarse mirando la TV. */
export function FramePreview({ cal }: { cal: CalMessage | null }) {
  const aspect = cal?.aspect ?? 0.75;
  const w = 1000 * aspect;
  const p = cal?.pts ?? [];
  const at = (i: number) => [w - p[i * 2] * aspect, p[i * 2 + 1]] as const;
  return (
    <svg className={`frame ${cal?.done ? 'ok' : ''}`} viewBox={`0 0 ${w} 1000`} style={{ aspectRatio: String(aspect) }} role="img" aria-label="Tu silueta vista por el móvil">
      <rect width={w} height="1000" className="frame-bg" />
      <svg x={w / 2 - 230} y="60" width="460" height="890"><Silhouette /></svg>
      {p.length > 0 && (
        <g className="frame-body">
          {LINKS.map(([a, b]) => { const [x1, y1] = at(a); const [x2, y2] = at(b); return <line key={`${a}-${b}`} x1={x1} y1={y1} x2={x2} y2={y2} />; })}
          <circle cx={at(0)[0]} cy={at(0)[1]} r="42" />
        </g>
      )}
    </svg>
  );
}
