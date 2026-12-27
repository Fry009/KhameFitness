/** Dibujo de cada modo, del mismo trazo grueso que el resto (tele y móvil). */
export const MODE_ART: Record<string, string> = {
  boxing: 'M30 78V60C16 54 12 40 17 28 22 14 36 8 50 10c18 2 28 14 28 30 0 8-2 14-6 19v19zM30 86h42v10H30zM17 44c10-6 22-4 28 6',
  kick: 'M38 12a9 9 0 1 1 0 .1M40 26l-6 30 18 8 30-14M34 56L22 92M46 40l20-8',
  rhythm: 'M38 74V20l44-10v52M38 74a13 11 0 1 1-26 0 13 11 0 1 1 26 0M82 62a13 11 0 1 1-26 0 13 11 0 1 1 26 0M38 36l44-10',
  gym: 'M32 50h36M20 28h12v44H20zM68 28h12v44H68zM10 38h10v24H10zM80 38h10v24H80z',
  adventure: 'M24 94V12M24 14c18-10 32 10 56 0v38c-24 10-38-10-56 0',
  sword: 'M20 86L74 32M70 18l14 14M66 22l12 12M14 80l10 10M28 72L40 60M62 70c8-4 14-12 16-22M78 96c-2-14 6-26 14-30',
};

/** Frase corta de cada modo. */
export const MODE_TEXT: Record<string, string> = {
  boxing: 'Nueve rivales, tres cinturones',
  kick: 'Puños y patadas',
  rhythm: 'Pega al compás de la música',
  gym: 'Rutinas de 5 a 30 minutos',
  adventure: 'Corre por seis mundos',
  sword: 'Corta fruta con tu espada',
};
