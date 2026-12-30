import type { Charm } from './search';

const KEY = 'mh3u-ass-charms-v1';
const EXCLUDED_KEY = 'mh3u-ass-excluded-decos-v1';

export function loadCharms(): Charm[] {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as Charm[]) : [];
  } catch {
    return [];
  }
}

export function saveCharms(charms: Charm[]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(charms));
  } catch {
    // storage full/blocked — ignore
  }
}

export function loadExcludedDecos(): number[] {
  try {
    const raw = localStorage.getItem(EXCLUDED_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'number') : [];
  } catch {
    return [];
  }
}

export function saveExcludedDecos(indices: number[]): void {
  try {
    localStorage.setItem(EXCLUDED_KEY, JSON.stringify(indices));
  } catch {
    // storage full/blocked — ignore
  }
}

const PIECES_KEY = 'mh3u-ass-pieces-v1';

export interface PieceMarks {
  owned: string[]; // "slot:idx"
  excluded: string[]; // "slot:idx"
}

export function loadPieceMarks(): PieceMarks {
  try {
    const raw = localStorage.getItem(PIECES_KEY);
    if (!raw) return { owned: [], excluded: [] };
    const parsed = JSON.parse(raw);
    const arr = (x: unknown) => (Array.isArray(x) ? x.filter((y) => typeof y === 'string') : []);
    return { owned: arr(parsed.owned), excluded: arr(parsed.excluded) };
  } catch {
    return { owned: [], excluded: [] };
  }
}

export function savePieceMarks(marks: PieceMarks): void {
  try {
    localStorage.setItem(PIECES_KEY, JSON.stringify(marks));
  } catch {
    // storage full/blocked — ignore
  }
}
