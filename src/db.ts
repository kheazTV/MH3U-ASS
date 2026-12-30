import type { DB, Locale } from './types';
import English from './data/English.json';
import Deutsch from './data/Deutsch.json';

const dbs: Record<Locale, DB> = {
  English: English as unknown as DB,
  Deutsch: Deutsch as unknown as DB,
};

export const LOCALES: Locale[] = ['Deutsch', 'English'];

export function getDB(locale: Locale): DB {
  return dbs[locale];
}

export function detectLocale(): Locale {
  if (typeof navigator !== 'undefined' && navigator.language?.toLowerCase().startsWith('de')) return 'Deutsch';
  return 'English';
}

/**
 * Material indices whose EN name marks them as rare endgame drops
 * (Pallium / Mantle / Gem / Ruby families). Locale-independent: matched on the
 * always-bundled English names, keyed by the shared material index.
 */
let rareMaterials: Set<number> | null = null;
export function getRareMaterialIndices(): number[] {
  if (!rareMaterials) {
    const re = /\b(pallium|mantle|gem|rub(?:y|ies))\b/i;
    rareMaterials = new Set(
      (English as unknown as DB).materials.filter((m) => re.test(m.n)).map((m) => m.i),
    );
  }
  return [...rareMaterials];
}
