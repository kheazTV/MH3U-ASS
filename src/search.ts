import type { DB, ArmorRec, DecoRec } from './types';

export interface Requirement {
  ability: number;
  points: number; // skill threshold to activate
}
export interface Charm {
  id: string;
  name: string;
  abilities: [number, number][]; // [ability index, points], max 2
  slots: number; // 0..3
}
export interface Options {
  type: number; // 1 blademaster, 2 gunner
  gender: number; // 1 male, 2 female
  hr: number; // max HR progress (1..8)
  elder: number; // max village stars (1..6)
  piercing: boolean;
  event: boolean;
  jap: boolean;
  lowerTier: boolean; // allow armor below current progress tier
  weaponSlots: number; // 0..3
  decoProgress: boolean; // filter decorations by HR/village availability
  excludedDecos?: number[]; // decoration db indices disabled by the user
  ownedPieces?: string[]; // "slot:idx" keys the player has crafted
  excludedPieces?: string[]; // "slot:idx" keys disabled by the player
  ownedOnly?: boolean; // search only among ownedPieces
  excludeRareMats?: boolean; // drop pieces requiring Pallium/Mantle/Gem materials
  rareMaterialIdx?: number[]; // material indices counted as "rare"
}
export interface DecoLine {
  deco: number; // index into decorations
  count: number;
  body: boolean; // socketed into torso piece (torso-up multiplied)
}
export interface SetResult {
  pieces: [number, number][]; // [slot 0..4, armor index]
  charmUsed: boolean;
  decos: DecoLine[];
  pts: number[]; // achieved points per requirement
  def: number;
  maxDef: number;
  slotsLeft: number;
  res: number[]; // summed resistances
}

const SLOTS = ['head', 'body', 'arms', 'waist', 'legs'] as const;
const hrTier = (s: number) => Math.floor(s / 3);
const veTier = (s: number) => Math.floor(s / 6);

export interface SearchOutcome {
  results: SetResult[];
  truncated: boolean;
}

export function searchSets(db: DB, reqs: Requirement[], charm: Charm | null, opt: Options, limit = 60): SearchOutcome {
  const nReq = reqs.length;
  if (nReq === 0) return { results: [], truncated: false };
  const torsoUp = db.meta.torsoUpIndex;
  const reqAbilities = new Set(reqs.map((r) => r.ability));

  // ---- 1) availability filter (mirrors Armor::MatchesQuery); carries db index ----
  const owned = new Set(opt.ownedPieces ?? []);
  const pieceExcluded = new Set(opt.excludedPieces ?? []);
  const rareMats = opt.excludeRareMats ? new Set(opt.rareMaterialIdx ?? []) : null;
  const lists: { a: ArmorRec; i: number; key: string }[][] = SLOTS.map((slot) =>
    db.armors[slot]
      .map((a, i) => ({ a, i, key: `${slot}:${i}` }))
      .filter(({ a, key }) => {
        if (pieceExcluded.has(key)) return false;
        // physical restrictions apply to everyone
        if (a.ty !== 0 && a.ty !== opt.type) return false;
        if (a.g !== 0 && a.g !== opt.gender) return false;
        // owned pieces were crafted by the player: bypass progress/event/rarity gates
        if (owned.has(key)) return true;
        if (opt.ownedOnly) return false;
        if (rareMats && a.m.some(([m]) => rareMats.has(m))) return false;
        if (a.pi === 1 && !opt.piercing) return false;
        if (a.je === 1 && !opt.event) return false;
        if (a.jp === 1 && !opt.jap) return false;
        if (!opt.lowerTier && (hrTier(a.hr) < hrTier(opt.hr) || veTier(a.el) < veTier(opt.elder))) return false;
        if (a.hr > opt.hr && a.el > opt.elder) return false;
        return true;
      }),
  );

  const hasTorso = (a: ArmorRec) => a.ab.some(([ab]) => ab === torsoUp);
  const ptsAt = (a: ArmorRec, ability: number) => {
    for (const [ab, p] of a.ab) if (ab === ability) return p;
    return 0;
  };

  // ---- 2) relevance + dominance pruning (mirrors Armor::IsBetterThan spirit) ----
  const dominates = (b: ArmorRec, a: ArmorRec) => {
    if (b.s < a.s || b.md < a.md) return false;
    let strict = b.s > a.s || b.md > a.md;
    for (const r of reqs) {
      const pb = ptsAt(b, r.ability);
      const pa = ptsAt(a, r.ability);
      if (pb < pa) return false;
      if (pb > pa) strict = true;
    }
    return strict;
  };

  const keep: { i: number; a: ArmorRec; key: string }[][] = lists.map((list) => {
    const arr = list.filter(({ a }) => a.s > 0 || hasTorso(a) || reqs.some((r) => ptsAt(a, r.ability) > 0));
    const out: { i: number; a: ArmorRec; key: string }[] = [];
    for (let x = 0; x < arr.length; x++) {
      const { a, key } = arr[x];
      if (hasTorso(a) || owned.has(key)) {
        out.push(arr[x]); // torso-up and personally owned pieces are never pruned
        continue;
      }
      let dominated = false;
      for (let y = 0; y < arr.length && !dominated; y++) {
        if (y === x) continue;
        const b = arr[y].a;
        if (hasTorso(b)) continue;
        if (dominates(b, a)) dominated = true;
      }
      if (!dominated) out.push(arr[x]);
    }
    return out;
  });

  // ---- 3) decoration candidates per requirement (primary ability only, like the original) ----
  const excluded = new Set(opt.excludedDecos ?? []);
  const decoFor: (DecoRec[] | undefined)[] = reqs.map((r) => {
    const cands = db.decorations
      .filter((d) => d.ab.length > 0 && d.ab[0][0] === r.ability)
      // availability, mirroring Decoration::MatchesQuery in the original
      .filter((d) => !(opt.decoProgress && d.hr > opt.hr && d.el > opt.elder))
      .filter((d) => !excluded.has(db.decorations.indexOf(d)))
      // avoid jewels that hurt another required tree
      .filter((d) => !d.ab.slice(1).some(([ab, p]) => p < 0 && reqAbilities.has(ab)))
      .sort((x, y) => y.ab[0][1] - x.ab[0][1] || x.s - y.s);
    return cands.length ? cands : undefined;
  });
  const maxPerSocket = reqs.map((_, k) => {
    const c = decoFor[k];
    if (!c) return 0;
    let m = 0;
    for (const d of c) if (d.ab[0][1] > m) m = d.ab[0][1];
    return m;
  });

  // ---- 4) search bounds ----
  const slotMax: number[][] = reqs.map(() => [0, 0, 0, 0, 0]);
  for (let k = 0; k < nReq; k++) {
    for (let s = 0; s < 5; s++) {
      for (const { a } of keep[s]) {
        const p = ptsAt(a, reqs[k].ability);
        if (p > slotMax[k][s]) slotMax[k][s] = p;
      }
    }
  }
  // torso-up multiplies body points (multiplier <= 6): keep the bound safe
  const suffixMax: number[][] = reqs.map(() => new Array(6).fill(0));
  for (let k = 0; k < nReq; k++) {
    for (let s = 4; s >= 0; s--) {
      const boost = s === 1 ? slotMax[k][s] * 5 : 0;
      suffixMax[k][s] = suffixMax[k][s + 1] + slotMax[k][s] + boost;
    }
  }
  const slotCountsMax = keep.map((l) => l.reduce((m, x) => Math.max(m, x.a.s), 0));
  const maxSlotsSuffix = new Array(6).fill(0);
  for (let s = 4; s >= 0; s--) maxSlotsSuffix[s] = maxSlotsSuffix[s + 1] + slotCountsMax[s];

  const charmAb = charm?.abilities ?? [];
  const extraSlots = (charm?.slots ?? 0) + opt.weaponSlots;
  const charmPtsFor = (k: number) => {
    for (const [ab, p] of charmAb) if (ab === reqs[k].ability) return p;
    return 0;
  };

  const results: SetResult[] = [];
  let truncated = false;
  const deadline = Date.now() + 2500;

  const picked: number[] = [-1, -1, -1, -1, -1];
  const pts = new Array(nReq).fill(0);

  const tryFinish = (plainSlots: number, bodySlots: number, torsoMult: number) => {
    // deficits after armor + charm
    const have = pts.map((p, k) => p + charmPtsFor(k));
    const deficits = reqs.map((r, k) => r.points - have[k]);
    const decos: DecoLine[] = [];
    let freeBody = bodySlots;
    let freePlain = plainSlots + extraSlots;

    const agg = (deco: number, count: number, body: boolean) => {
      const line = decos.find((d) => d.deco === deco && d.body === body);
      if (line) line.count += count;
      else decos.push({ deco, count, body });
    };

    // fill biggest deficits first
    const order = deficits.map((d, k) => [k, d] as const).filter(([, d]) => d > 0).sort((a, b) => b[1] - a[1]);
    for (const [k] of order) {
      let remaining = deficits[k];
      const cands = decoFor[k];
      if (!cands) return; // cannot be activated by jewels -> invalid set
      while (remaining > 0 && (freeBody > 0 || freePlain > 0)) {
        // torso-up: body sockets are strictly better when multiplied
        const useBody = freeBody > 0 && torsoMult > 1;
        const free = useBody ? freeBody : freePlain;
        if (free <= 0) break;
        let pick = cands.find((d) => d.s <= free && d.ab[0][1] >= remaining);
        if (!pick) {
          // best fitting by points, then slots
          let best: DecoRec | undefined;
          for (const d of cands) {
            if (d.s > free) continue;
            if (!best || d.ab[0][1] > best.ab[0][1] || (d.ab[0][1] === best.ab[0][1] && d.s < best.s)) best = d;
          }
          if (!best) break;
          pick = best;
        }
        const gain = pick.ab[0][1] * (useBody ? torsoMult : 1);
        remaining -= gain;
        have[k] += gain;
        if (useBody) freeBody -= pick.s;
        else freePlain -= pick.s;
        agg(db.decorations.indexOf(pick), 1, useBody);
      }
      if (remaining > 0) return; // not enough slots -> invalid
    }
    const pieces = picked.map((ki, s) => [s, keep[s][ki].i] as [number, number]);
    let def = 0;
    let maxDef = 0;
    const res = [0, 0, 0, 0, 0];
    for (const [s, ki] of picked.entries()) {
      const a = keep[s][ki].a;
      def += a.d;
      maxDef += a.md;
      for (let i = 0; i < 5; i++) res[i] += a.res[i];
    }
    results.push({
      pieces,
      charmUsed: !!charm,
      decos,
      pts: have.slice(),
      def,
      maxDef,
      slotsLeft: freeBody + freePlain,
      res,
    });
  };

  const rec = (depth: number, plainSlots: number, bodySlots: number, torsoMult: number) => {
    if (truncated || results.length >= 300 || Date.now() > deadline) {
      truncated = truncated || Date.now() > deadline || results.length >= 300;
      return;
    }
    if (depth === 5) {
      tryFinish(plainSlots, bodySlots, torsoMult);
      return;
    }
    for (let i = 0; i < keep[depth].length; i++) {
      const a = keep[depth][i].a;
      // prune: even with this pick plus everything remaining (incl. jewels), can we reach every threshold?
      let ok = true;
      for (let k = 0; k < nReq; k++) {
        const p = ptsAt(a, reqs[k].ability) * (depth === 1 ? torsoMult : 1);
        const potential =
          pts[k] + charmPtsFor(k) + p + suffixMax[k][depth + 1] + maxPerSocket[k] * (maxSlotsSuffix[depth + 1] + extraSlots + a.s);
        if (potential < reqs[k].points) {
          ok = false;
          break;
        }
      }
      if (!ok) continue;
      picked[depth] = i;
      for (let k = 0; k < nReq; k++) {
        const p = ptsAt(a, reqs[k].ability);
        if (p !== 0) {
          pts[k] += depth === 1 ? p * torsoMult : p;
        }
      }
      const slots = a.s;
      const nextTorso = torsoMult + (hasTorso(a) ? 1 : 0);
      if (depth === 1) rec(depth + 1, plainSlots, bodySlots + slots, nextTorso);
      else rec(depth + 1, plainSlots + slots, bodySlots, nextTorso);
      for (let k = 0; k < nReq; k++) {
        const p = ptsAt(a, reqs[k].ability);
        if (p !== 0) pts[k] -= depth === 1 ? p * torsoMult : p;
      }
      picked[depth] = -1;
    }
  };

  rec(0, 0, 0, 1);

  results.sort((a, b) => b.maxDef - a.maxDef || b.slotsLeft - a.slotsLeft);
  return { results: results.slice(0, limit), truncated: results.length > limit || truncated };
}
