import { useMemo, useState } from 'preact/hooks';
import type { Locale } from './types';
import { LOCALES, detectLocale, getDB, getRareMaterialIndices } from './db';
import { STR } from './i18n';
import { searchSets, type Charm, type Options, type Requirement, type SetResult } from './search';
import { loadCharms, saveCharms, loadExcludedDecos, saveExcludedDecos } from './charms';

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
  const [draft, setDraft] = useState<Charm>({ id: '', name: '', abilities: [], slots: 0 });
  const [showCharmForm, setShowCharmForm] = useState(false);

  const persistCharms = (list: Charm[]) => {
    setCharms(list);
    saveCharms(list);
  };
  const saveDraft = () => {
    const abilities = draft.abilities.filter(([a, p]) => a !== -1 && p !== 0);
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
      return { ...prev, abilities };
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
    excludeRareMats: false,
  });
  const set = <K extends keyof Options>(key: K, value: Options[K]) => setOpt((o) => ({ ...o, [key]: value }));

  // --- disabled decorations (persisted) ---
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

  // --- excluded armor pieces (session only, never stored) ---
  const [pieceExcluded, setPieceExcluded] = useState<string[]>([]);
  const excludePiece = (key: string) => {
    if (pieceExcluded.includes(key)) return;
    const next = [...pieceExcluded, key];
    setPieceExcluded(next);
    runSearch({ pieceExcluded: next });
  };
  const reenablePiece = (key: string) => {
    const next = pieceExcluded.filter((x) => x !== key);
    setPieceExcluded(next);
    runSearch({ pieceExcluded: next });
  };

  // --- per-slot whitelist (session only): "only these pieces" per slot ---
  const [slotFilter, setSlotFilter] = useState<Record<(typeof SLOT_KEYS)[number], string[]>>({
    head: [],
    body: [],
    arms: [],
    waist: [],
    legs: [],
  });
  const [openSlot, setOpenSlot] = useState<string | null>(null);
  const [slotQuery, setSlotQuery] = useState('');
  const toggleSlotPiece = (slot: (typeof SLOT_KEYS)[number], key: string) => {
    const cur = slotFilter[slot];
    const next = cur.includes(key) ? cur.filter((x) => x !== key) : [...cur, key];
    const updated = { ...slotFilter, [slot]: next };
    setSlotFilter(updated);
    runSearch({ whitelist: updated });
  };
  const activeWhitelist = useMemo(() => {
    const out: Options['pieceWhitelist'] = {};
    for (const s of SLOT_KEYS) if (slotFilter[s].length > 0) out[s] = slotFilter[s];
    return Object.keys(out).length > 0 ? out : undefined;
  }, [slotFilter]);

  // --- search ---
  const [results, setResults] = useState<SetResult[] | null>(null);
  const [truncated, setTruncated] = useState(false);
  const [busy, setBusy] = useState(false);

  const runSearch = (overrides?: {
    excludedDecos?: number[];
    pieceExcluded?: string[];
    whitelist?: Options['pieceWhitelist'];
  }) => {
    if (reqs.length === 0 || busy) return;
    setBusy(true);
    setTimeout(() => {
      const out = searchSets(db, reqs, activeCharm, {
        ...opt,
        excludedDecos: overrides?.excludedDecos ?? excluded,
        excludedPieces: overrides?.pieceExcluded ?? pieceExcluded,
        pieceWhitelist: overrides?.whitelist ?? activeWhitelist,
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
  const slotHits = useMemo(() => {
    if (!openSlot) return [];
    const q = slotQuery.trim().toLowerCase();
    return db.armors[openSlot as (typeof SLOT_KEYS)[number]]
      .map((a, i) => ({ key: `${openSlot}:${i}`, a }))
      .filter((p) => !q || p.a.n.toLowerCase().includes(q))
      .slice(0, 40);
  }, [openSlot, slotQuery, db]);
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
                  onChange={(e) => setDraftAbility(idx as 0 | 1, parseInt((e.target as HTMLSelectElement).value, 10), draft.abilities[idx]?.[1] ?? 0)}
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
                  placeholder="0"
                  value={draft.abilities[idx]?.[1] ?? ''}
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

      {pieceExcluded.length > 0 && (
        <section class="card">
          <h2>🚫 {t.excludedPieces}</h2>
          <div class="chips">
            {pieceExcluded.map((key) => {
              const [slot, idx] = key.split(':');
              const a = db.armors[slot as (typeof SLOT_KEYS)[number]]?.[+idx];
              return (
                <span class="chip chipdanger" key={key}>
                  {a?.n ?? key}
                  <button onClick={() => reenablePiece(key)}>✕</button>
                </span>
              );
            })}
          </div>
          <p class="hint">
            <button class="ghost small" onClick={() => { setPieceExcluded([]); runSearch({ pieceExcluded: [] }); }}>
              {t.reenableAll}
            </button>
          </p>
        </section>
      )}

      <section class="card">
        <h2>🎯 {t.pieceFilter}</h2>
        <p class="hint">{t.pieceFilterHint}</p>
        <div class="slotrows">
          {SLOT_KEYS.map((slot) => (
            <div class="slotrow" key={slot}>
              <button class="slotrowhead" onClick={() => { setOpenSlot(openSlot === slot ? null : slot); setSlotQuery(''); }}>
                <span>{slotLabels[SLOT_KEYS.indexOf(slot)]}</span>
                <span class="slotcount">
                  {slotFilter[slot].length > 0 ? `${slotFilter[slot].length} ${t.piecesSelected}` : t.allPieces}
                </span>
              </button>
              {slotFilter[slot].length > 0 && (
                <div class="chips">
                  {slotFilter[slot].map((key) => {
                    const i = +key.split(':')[1];
                    return (
                      <span class="chip" key={key}>
                        {db.armors[slot][i]?.n ?? key}
                        <button onClick={() => toggleSlotPiece(slot, key)}>✕</button>
                      </span>
                    );
                  })}
                </div>
              )}
              {openSlot === slot && (
                <div class="slotbody">
                  <input
                    class="text"
                    type="search"
                    placeholder={t.pieceSearch}
                    value={slotQuery}
                    onInput={(e) => setSlotQuery((e.target as HTMLInputElement).value)}
                  />
                  <ul class="skilllist">
                    {slotHits.map((p) => (
                      <li key={p.key}>
                        <button class={slotFilter[slot].includes(p.key) ? 'on' : ''} onClick={() => toggleSlotPiece(slot, p.key)}>
                          <b>{p.a.n}</b>
                          <span>R{p.a.r} · {'◯'.repeat(p.a.s)}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          ))}
        </div>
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
                onExcludePiece={excludePiece}
                tExcludePiece={t.pieceExclude}
                charm={r.charmUsed ? activeCharm : null}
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
  onExcludePiece: (key: string) => void;
  tExcludePiece: string;
  charm: Charm | null;
}) {
  const { r, reqs, db, t, slotLabels, abilityName, onExclude, decoAvail, onExcludePiece, tExcludePiece, charm } = props;
  return (
    <div class="setcard">
      <div class="sethead">
        <span class="setdef">
          {t.defense}: <b>{r.def}</b> → {r.maxDef}
        </span>
        <span class="setslots">
          {t.leftSlots}: {'◯'.repeat(r.slotsLeft) || '—'}
        </span>
      </div>
      <ul class="pieces">
        {r.pieces.map(([s, idx]) => {
          const a = db.armors[SLOT_KEYS[s]][idx];
          const key = `${SLOT_KEYS[s]}:${idx}`;
          return (
            <li key={s}>
              <span class="slotlabel">{slotLabels[s]}</span>
              <span class="piece">{a.n}</span>
              <span class="pieceslots">{'◯'.repeat(a.s)}</span>
              <button class="markbtn danger" title={tExcludePiece} onClick={() => onExcludePiece(key)}>
                🚫
              </button>
            </li>
          );
        })}
        {r.charmUsed && charm && (
          <li class="charmline">
            🔮 {charm.name}:{' '}
            {charm.abilities.map(([a, p]) => `+${p} ${abilityName(a)}`).join(', ') || '—'} · {'◯'.repeat(charm.slots)}
          </li>
        )}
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
