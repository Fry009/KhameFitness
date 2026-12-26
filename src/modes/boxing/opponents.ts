import { CLOTHES, HAIR_COLORS, SKINS, type Look } from '../../characters/looks';

export type Attack = 'jabL' | 'jabR' | 'hookL' | 'hookR' | 'upperL' | 'upperR' | 'bodyL' | 'bodyR'
  /** Patadas: frontal al cuerpo y alta de lado. Solo con las patadas activadas. */
  | 'frontL' | 'frontR' | 'highL' | 'highR';

export interface Style {
  /** Se fija en cómo te cubres y busca el hueco. */
  read: number;
  /** Responde en cuanto te para o te esquiva un golpe. */
  counter: number;
  /** Amaga un golpe y tira otro. */
  feint: number;
  /** Se echa encima cuando te ve cansado o tocado. */
  press: number;
  /** Malherido, se lanza a por todas en vez de cubrirse. */
  fury: number;
}

export interface Opponent {
  id: string;
  name: string;
  nick: string;
  tale: string;
  intro: string;
  look: Look;
  /** Vida total. */
  health: number;
  /** Daño base. */
  power: number;
  /** Segundos que dura el aviso antes de pegar. */
  telegraph: number;
  /** Pausa media entre ataques. */
  pause: number;
  /** Probabilidad de cubrirse / esquivar tus golpes. */
  block: number;
  dodge: number;
  /** Capacidad de levantarse tras una caída. */
  heart: number;
  /** Cómo pelea. Todo de 0 a 1. */
  style: Style;
  /** Combinaciones que sabe hacer. */
  combos: Attack[][];
  /** Las que añade si el combate es con patadas. */
  kicks: Attack[][];
}

const look = (l: Partial<Look>): Look => ({
  skin: SKINS[1], hair: 'corto', hairColor: HAIR_COLORS[0], face: 'serio', extra: 'ninguno',
  shirt: CLOTHES[0], shorts: CLOTHES[5], gloves: CLOTHES[1], eyes: '#24170f', build: 1, height: 1, ...l,
});

export const OPPONENTS: Opponent[] = [
  { id: 'paco', name: 'Paco Migas', nick: 'El Panadero', tale: 'Amasa desde las cuatro. Avisa mucho sus golpes.', intro: '¡Te voy a dejar hecho pan rallado!',
    look: look({ hair: 'calvo', extra: 'bigote', face: 'sonrisa', shirt: CLOTHES[4], build: 1.25 }),
    health: 95, power: 6, telegraph: 1, pause: 1.9, block: 0.12, dodge: 0.04, heart: 0.3, combos: [['jabL'], ['jabR'], ['hookR']], style: { read: 0, counter: 0, feint: 0, press: 0.2, fury: 0 }, kicks: [['frontR']] },
  { id: 'lola', name: 'Lola Chispa', nick: 'La Electricista', tale: 'Rápida con la izquierda, floja de guardia.', intro: '¿Preparado para el calambrazo?',
    look: look({ skin: SKINS[2], hair: 'cresta', hairColor: HAIR_COLORS[7], face: 'sonrisa', shirt: CLOTHES[2], gloves: CLOTHES[3], build: 0.88 }),
    health: 85, power: 6, telegraph: 0.82, pause: 1.5, block: 0.12, dodge: 0.16, heart: 0.4, combos: [['jabL'], ['jabL', 'jabR'], ['hookL']], style: { read: 0.15, counter: 0.1, feint: 0, press: 0.6, fury: 0 }, kicks: [['highL'], ['jabL', 'frontR']] },
  { id: 'bruno', name: 'Bruno Roble', nick: 'El Portero', tale: 'Nadie pasa. Guardia cerrada y ganchos lentos.', intro: 'Tu nombre no está en la lista.',
    look: look({ skin: SKINS[4], hair: 'corto', extra: 'barba', face: 'fiero', shirt: CLOTHES[5], shorts: CLOTHES[0], build: 1.35, height: 1.1 }),
    health: 110, power: 9, telegraph: 0.88, pause: 1.7, block: 0.34, dodge: 0.03, heart: 0.5, combos: [['hookR'], ['hookL', 'hookR'], ['bodyR']], style: { read: 0.2, counter: 0.35, feint: 0, press: 0.1, fury: 0.3 }, kicks: [['frontR'], ['frontL']] },
  { id: 'mei', name: 'Mei Tormenta', nick: 'La Relojera', tale: 'Contraataca al milímetro. No te precipites.', intro: 'Llegas tarde. Yo nunca.',
    look: look({ skin: SKINS[0], hair: 'moño', extra: 'gafas', shirt: CLOTHES[3], shorts: CLOTHES[4], build: 0.9 }),
    health: 105, power: 8, telegraph: 0.7, pause: 1.3, block: 0.25, dodge: 0.24, heart: 0.5, combos: [['jabL', 'jabR'], ['jabL', 'hookR'], ['upperR'], ['bodyL']], style: { read: 0.45, counter: 0.6, feint: 0.1, press: 0.2, fury: 0 }, kicks: [['highR'], ['jabL', 'highL']] },
  { id: 'iker', name: 'Iker Marea', nick: 'El Pescador', tale: 'Trabaja el cuerpo: baja los codos.', intro: 'Hoy hay pesca de altura.',
    look: look({ hair: 'gorra', hairColor: CLOTHES[1], extra: 'barba', shirt: CLOTHES[6], build: 1.12 }),
    health: 120, power: 9, telegraph: 0.68, pause: 1.25, block: 0.28, dodge: 0.12, heart: 0.6, combos: [['bodyL', 'bodyR'], ['bodyL', 'hookR'], ['jabL', 'bodyR'], ['upperL']], style: { read: 0.5, counter: 0.2, feint: 0.1, press: 0.4, fury: 0.2 }, kicks: [['frontL'], ['bodyL', 'frontR']] },
  { id: 'naima', name: 'Naima Rayo', nick: 'La Velocista', tale: 'Series de tres. Esquiva y responde.', intro: 'Parpadea y te lo pierdes.',
    look: look({ skin: SKINS[4], hair: 'rizado', extra: 'cinta', shirt: CLOTHES[7], gloves: CLOTHES[2], build: 0.86, height: 1.04 }),
    health: 115, power: 8, telegraph: 0.56, pause: 1.1, block: 0.2, dodge: 0.3, heart: 0.6, combos: [['jabL', 'jabR', 'hookL'], ['jabL', 'jabL', 'jabR'], ['hookR', 'upperL']], style: { read: 0.4, counter: 0.35, feint: 0.15, press: 0.7, fury: 0 }, kicks: [['highL', 'highR'], ['jabL', 'highR']] },
  { id: 'vera', name: 'Vera Hielo', nick: 'La Ajedrecista', tale: 'Lee tus repeticiones. Varía los golpes.', intro: 'Jaque en tres asaltos.',
    look: look({ skin: SKINS[0], hair: 'melena', hairColor: HAIR_COLORS[5], shirt: CLOTHES[1], shorts: CLOTHES[4], gloves: CLOTHES[4], build: 0.94 }),
    health: 135, power: 10, telegraph: 0.56, pause: 1.1, block: 0.38, dodge: 0.22, heart: 0.65, combos: [['jabL', 'hookR'], ['bodyL', 'upperR'], ['jabR', 'hookL', 'bodyR']], style: { read: 1, counter: 0.45, feint: 0.3, press: 0.3, fury: 0 }, kicks: [['frontL', 'highR'], ['jabR', 'highL']] },
  { id: 'gor', name: 'Goran Yunque', nick: 'El Herrero', tale: 'Un golpe suyo vale por tres. Muévete.', intro: 'Te forjo una derrota.',
    look: look({ skin: SKINS[3], hair: 'calvo', extra: 'barba', hairColor: HAIR_COLORS[4], face: 'fiero', shirt: CLOTHES[0], build: 1.35, height: 1.14 }),
    health: 160, power: 14, telegraph: 0.62, pause: 1.25, block: 0.3, dodge: 0.08, heart: 0.75, combos: [['hookL', 'hookR'], ['upperR'], ['bodyR', 'upperL'], ['jabL', 'hookR']], style: { read: 0.4, counter: 0.2, feint: 0.05, press: 0.6, fury: 1 }, kicks: [['frontR'], ['frontL', 'hookR']] },
  { id: 'khame', name: 'Khame', nick: 'El Invicto', tale: 'Campeón mundial. Lo sabe hacer todo.', intro: 'Enséñame de qué está hecho tu salón.',
    look: look({ skin: SKINS[2], hair: 'cresta', hairColor: HAIR_COLORS[3], face: 'fiero', extra: 'cinta', shirt: CLOTHES[5], shorts: CLOTHES[2], gloves: CLOTHES[2], build: 1.1, height: 1.08 }),
    health: 170, power: 12, telegraph: 0.48, pause: 1.05, block: 0.32, dodge: 0.25, heart: 0.8, combos: [['jabL', 'jabR', 'hookL'], ['bodyL', 'hookR', 'upperL'], ['jabL', 'upperR'], ['hookR', 'hookL', 'bodyR'], ['upperL', 'upperR']], style: { read: 0.7, counter: 0.25, feint: 0.2, press: 0.4, fury: 0.4 }, kicks: [['highL', 'frontR'], ['jabL', 'jabR', 'highR'], ['frontL', 'highR']] },
];

export interface Championship { id: string; name: string; belt: string; color: string; rounds: number; foes: string[] }
export const CHAMPIONSHIPS: Championship[] = [
  { id: 'barrio', name: 'Torneo del Barrio', belt: 'Cinturón de Bronce', color: '#c77b3f', rounds: 2, foes: ['paco', 'lola', 'bruno'] },
  { id: 'nacional', name: 'Copa Nacional', belt: 'Cinturón de Plata', color: '#c9d2da', rounds: 3, foes: ['mei', 'iker', 'naima'] },
  { id: 'mundial', name: 'Título Mundial', belt: 'Cinturón de Oro', color: '#ffc531', rounds: 3, foes: ['vera', 'gor', 'khame'] },
];
export const opponent = (id: string) => OPPONENTS.find((o) => o.id === id)!;
