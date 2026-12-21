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
