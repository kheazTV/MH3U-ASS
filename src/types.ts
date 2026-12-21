export type Locale = 'English' | 'Deutsch';

export interface Ability {
  i: number;
  n: string;
  u: 0 | 1; // torso up ability
  t: number[]; // tag indices
}
export interface Skill {
  i: number;
  a: number; // ability index
  p: number; // points threshold
  n: string;
}
export interface Material {
  i: number;
  n: string;
  e: 0 | 1; // event only
  j: 0 | 1; // japan dlc
  d: number; // difficulty
}
export interface ArmorRec {
  n: string;
  g: number; // 0 both, 1 male, 2 female
  ty: number; // 0 both, 1 blademaster, 2 gunner
  r: number; // rarity
  s: number; // slots
  hr: number;
  el: number; // elder stars
  d: number; // defense
  md: number; // max defense
  res: number[]; // fire, water, ice, thunder, dragon
  ab: [number, number][]; // [ability index, points]
  m: [number, number][]; // [material index, count]
  pi: 0 | 1; // piercing
  je: 0 | 1; // event
  jp: 0 | 1; // japan dlc
}
export interface DecoRec {
  n: string;
  r: number;
  s: number; // slots required
  hr: number;
  el: number;
  ab: [number, number][];
  m: [number, number][];
}
export interface DB {
  meta: { torsoUpIndex: number };
  abilities: Ability[];
  skills: Skill[];
  materials: Material[];
  tags: { i: number; n: string }[];
  armors: Record<'head' | 'body' | 'arms' | 'waist' | 'legs', ArmorRec[]>;
  decorations: DecoRec[];
}
