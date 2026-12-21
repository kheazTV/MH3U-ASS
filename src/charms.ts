import type { Charm } from './search';

const KEY = 'mh3u-ass-charms-v1';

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
