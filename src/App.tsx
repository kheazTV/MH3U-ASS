import { useMemo, useState } from 'preact/hooks';
import type { Locale } from './types';
import { LOCALES, detectLocale, getDB, getRareMaterialIndices } from './db';
import { STR } from './i18n';
import { searchSets, type Charm, type Options, type Requirement, type SetResult } from './search';
import {
  loadCharms,
  saveCharms,
  loadExcludedDecos,
  saveExcludedDecos,
  loadPieceMarks,
  savePieceMarks,
  type PieceMarks,
} from './charms';

const SLOT_KEYS = ['head', 'body', 'arms', 'waist', 'legs'] as const;
const SLOT_LABELS = {
  de: ['Kopf', 'Körper', 'Arme', 'Hüfte', 'Beine'],
  en: ['Head', 'Body', 'Arms', 'Waist', 'Legs'],
} as const;

export function App() {
  const [locale, setLocale] = useState<Locale>(detectLocale());
  const db = useMemo(() => getDB(locale), [locale]);
  const t = STR[locale === 'Deutsch' ? 'de' : 'en'];
  const de = locale === 'Deutsch';

  // --- skills ---
  const [reqs, setReqs] = useState<Requirement[]>([]);
  const [skillQuery, setSkillQuery] = useState('');

  const skillHits = useMemo(() => {
    const q = skillQuery.trim().toLowerCase();
    if (!q) return [];
    return db.skills
      .filter((s) => s.n.toLowerCase().includes(q) || db.abilities[s.a].n.toLowerCase().includes(q))
      .slice(0, 40);
  }, [skillQuery, db]);

  const toggleSkill = (ability: number, points: number) => {
    setReqs((prev) =>
      prev.some((r) => r.ability === ability && r.points === points)
        ? prev.filter((r) => !(r.ability === ability && r.points === points))
        : [...prev.filter((r) => r.ability !== ability), { ability, points }],
    );
  };

  // --- charms ---
  const [charms, setCharms] = useState<Charm[]>(() => loadCharms());
  const [activeCharmId, setActiveCharmId] = useState<string | null>(null);
  const [draft, setDraft] = useState<Charm>({ id: '', name: '', abilities: [], slots: 1 });
  const [showCharmForm, setShowCharmForm] = useState(false);

  const persistCharms = (list: Charm[]) => {
    setCharms(list);
    saveCharms(list);
  };
  const saveDraft = () => {
    const abilities = draft.abilities.filter(([, p]) => p !== 0);
    const charm: Charm = {
      id: crypto.randomUUID?.() ?? String(Date.now()),
      name: draft.name.trim() || `${t.charm} ${charms.length + 1}`,
      abilities,
      slots: draft.slots,
    };
    persistCharms([...charms, charm]);
    setDraft({ id: '', name: '', abilities: [], slots: 1 });
    setShowCharmForm(false);
  };
  const activeCharm = charms.find((c) => c.id === activeCharmId) ?? null;

  const setDraftAbility = (idx: 0 | 1, ability: number, points: number) => {
    setDraft((prev) => {
      const abilities = [...prev.abilities];
      while (abilities.length < idx + 1) abilities.push([-1, 0]);
      abilities[idx] = [ability, points];
      return { ...prev, abilities: abilities.filter(([a]) => a !== -1) };
    });
  };

  // --- options ---
  const [opt, setOpt] = useState<Options>({
    type: 1,
    gender: 1,
    hr: 8,
    elder: 6,
    piercing: true,
    event: true,
    jap: false,
    lowerTier: false,
    weaponSlots: 0,
    decoProgress: true,
    ownedOnly: false,
    excludeRareMats: false,
  });
  const set = <K extends keyof Options>(key: K, value: Options[K]) => setOpt((o) => ({ ...o, [key]: value }));

  // --- disabled decorations ---
  const [excluded, setExcluded] = useState<number[]>(() => loadExcludedDecos());
  const persistExcluded = (list: number[]) => {
    setExcluded(list);
    saveExcludedDecos(list);
  };
  const excludeDeco = (idx: number) => {
    if (excluded.includes(idx)) return;
    persistExcluded([...excluded, idx]);
    runSearch({ excludedDecos: [...excluded, idx] });
  };
  const reenableDeco = (idx: number) => {
    const next = excluded.filter((x) => x !== idx);
    persistExcluded(next);
    runSearch({ excludedDecos: next });
  };

  // --- armor piece marks (owned / excluded) ---
  const [marks, setMarks] = useState<PieceMarks>(() => loadPieceMarks());
  const persistMarks = (m: PieceMarks) => {
    setMarks(m);
    savePieceMarks(m);
  };
  const markPiece = (key: string, kind: 'owned' | 'excluded') => {
    const ownedSet = new Set(marks.owned);
    const exclSet = new Set(marks.excluded);
    if (kind === 'owned') {
      exclSet.delete(key);
      if (ownedSet.has(key)) ownedSet.delete(key);
      else ownedSet.add(key);
    } else {
      ownedSet.delete(key);
      if (exclSet.has(key)) exclSet.delete(key);
      else exclSet.add(key);
    }
    const next = { owned: [...ownedSet], excluded: [...exclSet] };
    persistMarks(next);
    runSearch({ pieceOwned: next.owned, pieceExcluded: next.excluded });
  };
  const markSetOwned = (pieces: [number, number][]) => {
    const ownedSet = new Set(marks.owned);
    for (const [s, i] of pieces) ownedSet.add(`${SLOT_KEYS[s]}:${i}`);
    const next = { owned: [...ownedSet], excluded: marks.excluded };
    persistMarks(next);
    runSearch({ pieceOwned: next.owned, pieceExcluded: next.excluded });
  };

  // --- search ---
  const [results, setResults] = useState<SetResult[] | null>(null);
  const [truncated, setTruncated] = useState(false);
  const [busy, setBusy] = useState(false);

  const runSearch = (overrides?: {
    excludedDecos?: number[];
    pieceOwned?: string[];
    pieceExcluded?: string[];
  }) => {
    if (reqs.length === 0 || busy) return;
    setBusy(true);
    setTimeout(() => {
      const out = searchSets(db, reqs, activeCharm, {
        ...opt,
        excludedDecos: overrides?.excludedDecos ?? excluded,
        ownedPieces: overrides?.pieceOwned ?? marks.owned,
        excludedPieces: overrides?.pieceExcluded ?? marks.excluded,
        rareMaterialIdx: getRareMaterialIndices(),
      });
      setResults(out.results);
      setTruncated(out.truncated);
      setBusy(false);
      document.getElementById('results')?.scrollIntoView({ behavior: 'smooth' });
    }, 20);
  };

  const abilityName = (i: number) => db.abilities[i]?.n ?? '?';
  const slotLabels = SLOT_LABELS[de ? 'de' : 'en'];
  const [pieceQuery, setPieceQuery] = useState('');
  const rareSet = useMemo(() => new Set(getRareMaterialIndices()), []);
  const allPieces = useMemo(
    () =>
      SLOT_KEYS.flatMap((slot, s) =>
        db.armors[slot].map((a, i) => ({
          key: `${slot}:${i}`,
          slot: s,
          a,
          rare: a.m.some(([m]) => rareSet.has(m)),
          mats: a.m.map(([m, c]) => `${db.materials[m].n} ×${c}`).join(', '),
        })),
      ),
    [db, rareSet],
  );
  const pieceHits = useMemo(() => {
    const q = pieceQuery.trim().toLowerCase();
    if (!q) return [];
    return allPieces.filter((p) => p.a.n.toLowerCase().includes(q)).slice(0, 40);
  }, [pieceQuery, allPieces]);
  const pieceState = (key: string): 'owned' | 'excluded' | undefined =>
    marks.owned.includes(key) ? 'owned' : marks.excluded.includes(key) ? 'excluded' : undefined;
  const decoAvail = (idx: number) => {
    const d = db.decorations[idx];
    if (!d) return '';
    return de ? ` verfügbar ab HR ${d.hr} / Dorf ${d.el} Sternen` : ` available from HR ${d.hr} / village ${d.el} stars`;
  };
  const sortedAbilities = useMemo(
    () => db.abilities.map((a) => ({ i: a.i, n: a.n })).sort((a, b) => a.n.localeCompare(b.n)),
    [db],
  );

  return (
    <div class="wrap">
      <header class="header">
        <div>
          <h1>{t.title}</h1>
          <p class="subtitle">{t.subtitle}</p>
        </div>
        <div class="lang">
          {LOCALES.map((l) => (
            <button class={l === locale ? 'on' : ''} onClick={() => setLocale(l)}>
              {l === 'Deutsch' ? 'DE' : 'EN'}
            </button>
          ))}
        </div>
      </header>

      <section class="card">
        <h2>{t.skills}</h2>
        <input
          class="text"
          type="search"
          placeholder={t.searchSkill}
          value={skillQuery}
          onInput={(e) => setSkillQuery((e.target as HTMLInputElement).value)}
        />
        {skillHits.length > 0 && (
          <ul class="skilllist">
            {skillHits.map((s) => (
              <li key={s.i}>
                <button
                  class={reqs.some((r) => r.ability === s.a && r.points === s.p) ? 'on' : ''}
                  onClick={() => toggleSkill(s.a, s.p)}
                >
                  <b>{s.n}</b>
                  <span>
                    {abilityName(s.a)} · {s.p > 0 ? '+' : ''}
                    {s.p}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
        {reqs.length > 0 ? (
          <div class="chips">
            {reqs
              .slice()
              .sort((a, b) => b.points - a.points)
              .map((r) => (
                <span class="chip" key={r.ability}>
                  {abilityName(r.ability)} ≥ {r.points}
                  <button onClick={() => toggleSkill(r.ability, r.points)}>✕</button>
                </span>
              ))}
          </div>
        ) : (
          <p class="hint">{t.noSkills}</p>
        )}
      </section>

      <section class="card">
        <h2>{t.charm}</h2>
        <div class="charms">
          <button class={!activeCharmId ? 'charmitem on' : 'charmitem'} onClick={() => setActiveCharmId(null)}>
            {t.charmNone}
          </button>
          {charms.map((c) => (
            <span class="charmgrouprap">
              <button
                class={c.id === activeCharmId ? 'charmitem on' : 'charmitem'}
                onClick={() => setActiveCharmId(c.id === activeCharmId ? null : c.id)}
              >
                {c.name}: {c.abilities.map(([a, p]) => `+${p} ${abilityName(a)}`).join(', ') || '—'} · ◯{c.slots}
              </button>
              <button
                class="charmdelete"
                title={t.charmDelete}
                onClick={() => {
                  const list = charms.filter((x) => x.id !== c.id);
                  persistCharms(list);
                  if (activeCharmId === c.id) setActiveCharmId(null);
                }}
              >
                ✕
              </button>
            </span>
          ))}
        </div>
        {charms.length === 0 && !showCharmForm && <p class="hint">{t.charmEmpty}</p>}
        {!showCharmForm && (
          <button class="ghost" onClick={() => setShowCharmForm(true)}>
            + {t.charmNew}
          </button>
        )}
        {showCharmForm && (
          <div class="charmform">
            <input
              class="text"
              placeholder={t.charmName}
              value={draft.name}
              onInput={(e) => setDraft({ ...draft, name: (e.target as HTMLInputElement).value })}
            />
            {[0, 1].map((idx) => (
              <div class="charmrw" key={idx}>
                <select
                  value={draft.abilities[idx]?.[0] ?? -1}
                  onChange={(e) => setDraftAbility(idx as 0 | 1, parseInt((e.target as HTMLSelectElement).value, 10), draft.abilities[idx]?.[1] ?? 5)}
                >
                  <option value="-1">—</option>
                  {sortedAbilities.map((a) => (
                    <option value={a.i}>{a.n}</option>
                  ))}
                </select>
                <input
                  class="text num"
                  type="number"
                  min={-10}
                  max={15}
                  value={draft.abilities[idx]?.[1] ?? (idx === 0 ? 5 : 0)}
                  onInput={(e) => setDraftAbility(idx as 0 | 1, draft.abilities[idx]?.[0] ?? -1, parseInt((e.target as HTMLInputElement).value, 10) || 0)}
                />
              </div>
            ))}
            <label>
              {t.slots}:
              <select value={draft.slots} onChange={(e) => setDraft({ ...draft, slots: parseInt((e.target as HTMLSelectElement).value, 10) })}>
                {[0, 1, 2, 3].map((n) => (
                  <option value={n}>{'◯'.repeat(n) || '—'}</option>
                ))}
              </select>
            </label>
            <div class="row">
              <button class="primary" onClick={saveDraft}>
                {t.charmSave}
              </button>
              <button class="ghost" onClick={() => setShowCharmForm(false)}>
                ✕
              </button>
            </div>
          </div>
        )}
      </section>

      <section class="card">
        <h2>{t.options}</h2>
        <div class="optgrid">
          <label>
            {t.hunterType}
            <select value={opt.type} onChange={(e) => set('type', parseInt((e.target as HTMLSelectElement).value, 10))}>
              <option value={1}>{t.blade}</option>
              <option value={2}>{t.gunner}</option>
            </select>
          </label>
          <label>
            {t.gender}
            <select value={opt.gender} onChange={(e) => set('gender', parseInt((e.target as HTMLSelectElement).value, 10))}>
              <option value={1}>{t.male}</option>
              <option value={2}>{t.female}</option>
            </select>
          </label>
          <label>
            {t.hr}: <b>{opt.hr}</b>
            <input type="range" min={1} max={8} value={opt.hr} onInput={(e) => set('hr', parseInt((e.target as HTMLInputElement).value, 10))} />
          </label>
          <label>
            {t.elder}: <b>{opt.elder}</b>
            <input type="range" min={1} max={6} value={opt.elder} onInput={(e) => set('elder', parseInt((e.target as HTMLInputElement).value, 10))} />
          </label>
          <label>
            {t.weaponSlots}
            <select value={opt.weaponSlots} onChange={(e) => set('weaponSlots', parseInt((e.target as HTMLSelectElement).value, 10))}>
              {[0, 1, 2, 3].map((n) => (
                <option value={n}>{'◯'.repeat(n) || '—'}</option>
              ))}
            </select>
          </label>
          <label class="check">
            <input type="checkbox" checked={opt.piercing} onChange={(e) => set('piercing', (e.target as HTMLInputElement).checked)} />
            {t.allowPiercing}
          </label>
          <label class="check">
            <input type="checkbox" checked={opt.event} onChange={(e) => set('event', (e.target as HTMLInputElement).checked)} />
            {t.allowEvent}
          </label>
          <label class="check">
            <input type="checkbox" checked={opt.jap} onChange={(e) => set('jap', (e.target as HTMLInputElement).checked)} />
            {t.allowJap}
          </label>
          <label class="check">
            <input type="checkbox" checked={opt.lowerTier} onChange={(e) => set('lowerTier', (e.target as HTMLInputElement).checked)} />
            {t.allowLower}
          </label>
          <label class="check">
            <input type="checkbox" checked={opt.decoProgress} onChange={(e) => set('decoProgress', (e.target as HTMLInputElement).checked)} />
            {t.decoProgress}
          </label>
          <label class="check">
            <input type="checkbox" checked={opt.excludeRareMats} onChange={(e) => set('excludeRareMats', (e.target as HTMLInputElement).checked)} />
            {t.excludeRare}
          </label>
          <label class="check">
            <input type="checkbox" checked={opt.ownedOnly} onChange={(e) => set('ownedOnly', (e.target as HTMLInputElement).checked)} />
            {t.ownedOnly}
          </label>
        </div>
      </section>

      {excluded.length > 0 && (
        <section class="card">
          <h2>🚫 {t.excludedDecos}</h2>
          <div class="chips">
            {excluded.map((idx) => (
              <span class="chip chipdanger" key={idx} title={decoAvail(idx)}>
                {db.decorations[idx]?.n ?? `#${idx}`}
                <button onClick={() => reenableDeco(idx)}>✕</button>
              </span>
            ))}
          </div>
          <p class="hint">
            <button class="ghost small" onClick={() => { persistExcluded([]); runSearch({ excludedDecos: [] }); }}>
              {t.reenableAll}
            </button>
          </p>
        </section>
      )}

      <section class="card">
        <h2>🛡 {t.inventory}</h2>
        <p class="hint">
          ✓ {t.piecesOwned}: <b>{marks.owned.length}</b> · 🚫 {t.piecesExcluded}: <b>{marks.excluded.length}</b>
        </p>
        <input
          class="text"
          type="search"
          placeholder={t.pieceSearch}
          value={pieceQuery}
          onInput={(e) => setPieceQuery((e.target as HTMLInputElement).value)}
        />
        {marks.owned.length + marks.excluded.length === 0 && !pieceQuery && <p class="hint">{t.noMarks}</p>}
        {pieceHits.length > 0 && (
          <ul class="skilllist">
            {pieceHits.map((p) => {
              const st = pieceState(p.key);
              return (
                <li key={p.key}>
                  <div class="piecerow">
                    <span class="piecename" title={p.mats}>
                      {p.a.n}
                      {p.rare && <span class="rareflag" title={t.rareMats}> 🔺</span>}
                      <small> · R{p.a.r} · {slotLabels[p.slot]}</small>
                    </span>
                    <span class="pieceactions">
                      <button
                        class={st === 'owned' ? 'markbtn on' : 'markbtn'}
                        title={t.markOwned}
                        onClick={() => markPiece(p.key, 'owned')}
                      >
                        ✓
                      </button>
                      <button
                        class={st === 'excluded' ? 'markbtn danger on' : 'markbtn danger'}
                        title={t.markExcluded}
                        onClick={() => markPiece(p.key, 'excluded')}
                      >
                        🚫
                      </button>
                    </span>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <button class="findbtn" disabled={reqs.length === 0 || busy} onClick={() => runSearch()}>
        {busy ? t.searching : `🔍 ${t.find}`}
      </button>

      <section id="results" class="results">
        {results === null ? (
          <p class="hint center">{reqs.length === 0 ? t.noResultsHint : ''}</p>
        ) : results.length === 0 ? (
          <p class="hint center">{t.noResults}</p>
        ) : (
          <>
            {truncated && <p class="hint">{t.truncatedHint}</p>}
            {results.map((r, i) => (
              <ResultCard
                key={i}
                r={r}
                reqs={reqs}
                db={db}
                t={t}
                slotLabels={slotLabels}
                abilityName={abilityName}
                onExclude={excludeDeco}
                decoAvail={decoAvail}
                pieceState={pieceState}
                onMarkPiece={markPiece}
                onMarkSetOwned={markSetOwned}
                tMarkSet={t.markSetOwned}
              />
            ))}
          </>
        )}
      </section>

      <footer class="footer">{t.dataCredit}</footer>
    </div>
  );
}

function ResultCard(props: {
  r: SetResult;
  reqs: Requirement[];
  db: ReturnType<typeof getDB>;
  t: (typeof STR)['en'];
  slotLabels: readonly string[];
  abilityName: (i: number) => string;
  onExclude: (idx: number) => void;
  decoAvail: (idx: number) => string;
  pieceState: (key: string) => 'owned' | 'excluded' | undefined;
  onMarkPiece: (key: string, kind: 'owned' | 'excluded') => void;
  onMarkSetOwned: (pieces: [number, number][]) => void;
  tMarkSet: string;
}) {
  const { r, reqs, db, t, slotLabels, abilityName, onExclude, decoAvail, pieceState, onMarkPiece, onMarkSetOwned, tMarkSet } = props;
  return (
    <div class="setcard">
      <div class="sethead">
        <span class="setdef">
          {t.defense}: <b>{r.def}</b> → {r.maxDef}
        </span>
        <span class="setslots">
          {t.leftSlots}: {'◯'.repeat(r.slotsLeft) || '—'}
        </span>
        <button class="ghost small" title={tMarkSet} onClick={() => onMarkSetOwned(r.pieces)}>
          {tMarkSet}
        </button>
      </div>
      <ul class="pieces">
        {r.pieces.map(([s, idx]) => {
          const a = db.armors[SLOT_KEYS[s]][idx];
          const key = `${SLOT_KEYS[s]}:${idx}`;
          const st = pieceState(key);
          return (
            <li key={s}>
              <span class="slotlabel">{slotLabels[s]}</span>
              <span class="piece">{a.n}</span>
              <span class="pieceslots">{'◯'.repeat(a.s)}</span>
              <span class="pieceactions">
                <button
                  class={st === 'owned' ? 'markbtn on' : 'markbtn'}
                  title={t.markOwned}
                  onClick={() => onMarkPiece(key, 'owned')}
                >
                  ✓
                </button>
                <button
                  class={st === 'excluded' ? 'markbtn danger on' : 'markbtn danger'}
                  title={t.markExcluded}
                  onClick={() => onMarkPiece(key, 'excluded')}
                >
                  🚫
                </button>
              </span>
            </li>
          );
        })}
        {r.charmUsed && <li class="charmline">🔮 {t.charm}</li>}
      </ul>
      <div class="bars">
        {reqs.map((req, k) => {
          const p = r.pts[k];
          const ok = p >= req.points;
          return (
            <div class="skillbar" key={k}>
              <span class="skillname">{abilityName(req.ability)}</span>
              <span class={ok ? 'pt ok' : 'pt miss'}>
                {p}/{req.points}
              </span>
            </div>
          );
        })}
      </div>
      {r.decos.length > 0 && (
        <div class="decos">
          <b>{t.jewels}:</b>
          <div class="decochips">
            {r.decos.map((d) => (
              <button
                class="decochip"
                title={decoAvail(d.deco) + ' · ' + t.decoExclude}
                onClick={() => onExclude(d.deco)}
              >
                ×{d.count} {db.decorations[d.deco].n}
                {d.body ? ' ●' : ''} <span class="ban">🚫</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
