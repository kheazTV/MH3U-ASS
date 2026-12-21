#!/usr/bin/env node
/**
 * Converts Athena's ASS MH3G data files (JP base + positional language files)
 * into bundled JSON for the PWA. See docs/PLAN.md for format documentation.
 *
 * Usage: node scripts/convert-data.mjs
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DATA = join(ROOT, 'legacy', "Athena's ASS MH3G", 'Data');
const OUT = join(ROOT, 'src', 'data');
const LOCALES = ['English', 'Deutsch'];

const stripBom = (s) => s.replace(/^\uFEFF/, '');
const readLines = (p) => stripBom(readFileSync(p, 'utf16le' === 'x' ? 'utf16le' : 'utf8')).split(/\r?\n/);
// Some legacy files are UTF-16LE — detect and re-read if needed.
function readText(p) {
  const buf = readFileSync(p);
  if (buf.length >= 2 && buf[0] === 0xff && buf[1] === 0xfe) return buf.toString('utf16le').replace(/^\uFEFF/, '');
  if (buf.length >= 3 && buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf) return buf.toString('utf8').replace(/^\uFEFF/, '');
  return buf.toString('utf8');
}
const lines = (p) => readText(p).split(/\r?\n/);

/** next non-empty, non-'#' line from a language file (mirrors C++ loaders) */
function langIterator(fileLines) {
  let i = 0;
  return () => {
    while (i < fileLines.length) {
      const l = fileLines[i++];
      if (l === '' || l[0] === '#') continue;
      return l;
    }
    return null;
  };
}

const split = (line) => line.split(',');

// ---------- skills.txt -> abilities + skills ----------
function parseSkills(localeNames) {
  const rows = lines(join(DATA, 'skills.txt'));
  const abilities = [];            // first-appearance order == LoadLanguage order
  const abilityIndex = new Map();  // JP name -> index
  const skills = [];               // file order == LoadLanguage skill order
  let torsoUpIndex = -1;

  for (const raw of rows) {
    if (raw === '' || raw[0] === '#') continue;
    const c = split(raw);
    if (c[4] === '') {
      // torso-up marker row: split[2] names the ability, split[3] is empty (mirrors C++)
      const torsoName = c[2];
      let ai2 = abilityIndex.get(torsoName);
      if (ai2 === undefined) {
        ai2 = abilities.length;
        abilityIndex.set(torsoName, ai2);
        abilities.push({ jp: torsoName, name: null, torsoUp: false, tags: [] });
      }
      abilities[ai2].torsoUp = true;
      torsoUpIndex = ai2;
      continue;
    }
    const skillName = c[2];
    const abilityName = c[3];
    const points = parseInt(c[4], 10);
    let ai = abilityIndex.get(abilityName);
    if (ai === undefined) {
      ai = abilities.length;
      abilityIndex.set(abilityName, ai);
      abilities.push({ jp: abilityName, name: null, torsoUp: false, tags: [] });
    }
    // tags from column 6+
    for (let i = 6; i < c.length; i++) {
      if (c[i] !== '') abilities[ai].tags.push(c[i]); // JP tag names, localized later
    }
    skills.push({ ability: ai, points, jp: skillName, name: null });
  }

  // language file: ability names first (first-appearance order), then skill names (file order)
  for (const loc of LOCALES) {
    const next = langIterator(lines(join(DATA, 'Languages', loc, 'skills.txt')));
    for (const a of abilities) {
      const n = next();
      if (n === null) throw new Error(`skills lang ${loc}: ran out of ability names`);
      a[loc] = n;
    }
    for (const s of skills) {
      const n = next();
      if (n === null) throw new Error(`skills lang ${loc}: ran out of skill names`);
      s[loc] = n;
    }
  }
  return { abilities, skills, torsoUpIndex };
}

// ---------- components.txt -> materials ----------
function parseMaterials() {
  const rows = lines(join(DATA, 'components.txt'));
  const mats = [];
  for (const raw of rows) {
    if (raw === '') continue; // loader skips only empty lines
    const c = split(raw);
    const m = { jp: c[1], eventOnly: false, japOnly: false, difficulty: 0 };
    if (c.length >= 3) {
      if (c[2] === 'Event') m.eventOnly = true;
      else if (c[2] === 'jEvent') { m.eventOnly = true; m.japOnly = true; }
      else if (c[2] !== '') m.difficulty = parseInt(c[2], 10) || 0;
    }
    mats.push(m);
  }
  for (const loc of LOCALES) {
    const next = langIterator(lines(join(DATA, 'Languages', loc, 'components.txt')));
    for (const m of mats) {
      const n = next();
      if (n === null) throw new Error(`components lang ${loc}: ran out of lines`);
      m[loc] = n;
    }
  }
  return mats;
}

// ---------- <piece>.txt -> armors ----------
const PIECES = ['head', 'body', 'arms', 'waist', 'legs'];

function parseArmors(mats, materialsByJP) {
  const out = {};
  for (const piece of PIECES) {
    const rows = lines(join(DATA, `${piece}.txt`));
    const list = [];
    for (const raw of rows) {
      if (raw === '' || raw[0] === '#') continue;
      const c = split(raw);
      const name = c[0];
      const armor = {
        jp: name,
        name: null,
        gender: parseInt(c[1], 10),        // 0 both, 1 male, 2 female
        type: parseInt(c[2], 10),          // 0 both, 1 blade, 2 gunner
        rarity: parseInt(c[3], 10),
        slots: parseInt(c[4], 10),
        hr: parseInt(c[5], 10),
        elder: parseInt(c[6], 10),
        def: parseInt(c[7], 10),
        maxDef: parseInt(c[8], 10),
        res: [9, 10, 11, 12, 13].map((i) => parseInt(c[i], 10)),
        abilities: [],                      // {ability, points}
        mats: [],                           // {material, count}
        piercing: name.endsWith('ピアス'),
        je: false,
        jp: false,
      };
      for (let i = 0; i < 5; i++) {
        const an = c[14 + i * 2];
        if (an === '') continue;
        armor.abilities.push({ ability: an, points: c[15 + i * 2] === '' ? 0 : parseInt(c[15 + i * 2], 10) });
      }
      // event/japan-DLC flags mirror the C++ loader: is_event from event materials,
      // jap_only from japanese materials or the explicit trailing "jEvent" column
      for (let i = 1; i <= 4; i++) {
        const mn = c[i * 2 + 22];
        if (mn === '' || mn.startsWith('※')) continue;
        const idx = materialsByJP.get(mn);
        if (idx === undefined) throw new Error(`${piece}.txt: unknown material "${mn}" on "${name}"`);
        armor.mats.push({ material: idx, count: parseInt(c[i * 2 + 23], 10) });
        if (mats[idx].eventOnly) armor.je = true;
        if (mats[idx].japOnly) armor.jp = true;
      }
      if (c.length > 33 && c[33] === 'jEvent') armor.jp = true;
      list.push(armor);
    }
    // language: positional
    for (const loc of LOCALES) {
      const next = langIterator(lines(join(DATA, 'Languages', loc, `${piece}.txt`)));
      const seen = new Set();
      for (const a of list) {
        let n = next();
        if (n === null) throw new Error(`${piece} lang ${loc}: ran out of lines`);
        while (seen.has(n)) { // C++ skips duplicate names (stays JP for that entry in lang file)
          n = next();
          if (n === null) { n = a.jp; break; }
        }
        seen.add(n);
        a[loc] = n;
      }
    }
    out[piece] = list;
  }
  return out;
}

// ---------- decorations.txt ----------
function parseDecorations(mats, materialsByJP) {
  const rows = lines(join(DATA, 'decorations.txt'));
  const list = [];
  for (const raw of rows) {
    if (raw === '' || raw[0] === '#') continue;
    const c = split(raw);
    const d = {
      jp: c[0], name: null,
      rarity: parseInt(c[1], 10),
      slots: parseInt(c[2], 10),
      hr: parseInt(c[3], 10),
      elder: parseInt(c[4], 10),
      abilities: [],
      mats: [], matsB: [],
    };
    for (let i = 0; i < 2; i++) {
      if (c[5 + i * 2] === '') continue;
      d.abilities.push({ ability: c[5 + i * 2], points: parseInt(c[6 + i * 2], 10) });
    }
    for (let i = 0; i < 4; i++) {
      const mn = c[9 + i * 2];
      if (mn !== '' && !mn.startsWith('※')) {
        const idx = materialsByJP.get(mn);
        if (idx === undefined) throw new Error(`decorations: unknown material "${mn}"`);
        d.mats.push({ material: idx, count: parseInt(c[10 + i * 2], 10) });
      }
      const bn = c[17 + i * 2];
      if (bn !== '' && !bn.startsWith('※')) {
        const idx = materialsByJP.get(bn);
        if (idx === undefined) throw new Error(`decorations: unknown material "${bn}"`);
        d.matsB.push({ material: idx, count: parseInt(c[18 + i * 2], 10) });
      }
    }
    list.push(d);
  }
  for (const loc of LOCALES) {
    const next = langIterator(lines(join(DATA, 'Languages', loc, 'decorations.txt')));
    for (const d of list) {
      const n = next();
      if (n === null) throw new Error(`decorations lang ${loc}: ran out of lines`);
      d[loc] = n;
    }
  }
  return list;
}

// ---------- tags.txt ----------
function parseTags() {
  const jp = lines(join(DATA, 'tags.txt')).filter((l) => l !== '');
  const tags = [{ jp: 'All', name: null }, { jp: 'Misc', name: null }, { jp: 'Related', name: null }, ...jp.map((t) => ({ jp: t, name: null }))];
  for (const loc of LOCALES) {
    const next = langIterator(lines(join(DATA, 'Languages', loc, 'tags.txt')));
    for (const t of tags) {
      const n = next();
      if (n === null) throw new Error(`tags lang ${loc}: ran out of lines`);
      t[loc] = n;
    }
  }
  return tags;
}

// ---------- run ----------
const { abilities, skills, torsoUpIndex } = parseSkills();
const mats = parseMaterials();
const materialsByJP = new Map(mats.map((m, i) => [m.jp, i]));
const armors = parseArmors(mats, materialsByJP);
const decorations = parseDecorations(mats, materialsByJP);
const tags = parseTags();

// resolve ability name -> index everywhere
const abilityByJP = new Map(abilities.map((a, i) => [a.jp, i]));
const resolve = (n) => {
  const i = abilityByJP.get(n);
  if (i === undefined) throw new Error(`unknown ability "${n}"`);
  return i;
};
for (const piece of PIECES) {
  for (const a of armors[piece]) {
    for (const ab of a.abilities) ab.ability = resolve(ab.ability);
  }
}
for (const d of decorations) for (const ab of d.abilities) ab.ability = resolve(ab.ability);

// tag names on abilities: map JP tag -> localized index
const tagByJP = new Map(tags.map((t, i) => [t.jp, i]));
for (const a of abilities) a.tags = a.tags.map((t) => tagByJP.get(t)).filter((x) => x !== undefined);

// emit compact per-locale JSON: localized names only in the locale file, structural data shared
function localeData(loc) {
  return {
    meta: { torsoUpIndex },
    abilities: abilities.map((a, i) => ({ i, n: a[loc], u: a.torsoUp ? 1 : 0, t: a.tags })),
    skills: skills.map((s, i) => ({ i, a: s.ability, p: s.points, n: s[loc] })),
    materials: mats.map((m, i) => ({ i, n: m[loc], e: m.eventOnly ? 1 : 0, j: m.japOnly ? 1 : 0, d: m.difficulty })),
    tags: tags.map((t, i) => ({ i, n: t[loc] })),
    armors: Object.fromEntries(PIECES.map((piece) => [
      piece,
      armors[piece].map((a) => ({
        n: a[loc],
        g: a.gender, ty: a.type, r: a.rarity, s: a.slots, hr: a.hr, el: a.elder,
        d: a.def, md: a.maxDef, res: a.res,
        ab: a.abilities.map((x) => [x.ability, x.points]),
        m: a.mats.map((x) => [x.material, x.count]),
        pi: a.piercing ? 1 : 0, je: a.je ? 1 : 0, jp: a.jp ? 1 : 0,
      })),
    ])),
    decorations: decorations.map((d) => ({
      n: d[loc], r: d.rarity, s: d.slots, hr: d.hr, el: d.elder,
      ab: d.abilities.map((x) => [x.ability, x.points]),
      m: d.mats.map((x) => [x.material, x.count]),
    })),
  };
}

for (const loc of LOCALES) {
  const out = join(OUT, `${loc}.json`);
  writeFileSync(out, JSON.stringify(localeData(loc)));
  console.log(`wrote ${out}`);
}

// sanity report
const counts = PIECES.map((p) => `${p}=${armors[p].length}`).join(' ');
console.log(`armors: ${counts}`);
console.log(`abilities=${abilities.length} skills=${skills.length} decorations=${decorations.length} materials=${mats.length} tags=${tags.length}`);
const en = JSON.parse(readFileSync(join(OUT, 'English.json'), 'utf8'));
const de = JSON.parse(readFileSync(join(OUT, 'Deutsch.json'), 'utf8'));
const sample = (db, label) => console.log(`${label}: "${db.armors.head[0].n}" "${db.decorations[0].n}" "${db.skills[0].n}" (${db.abilities[db.skills[0].a].n})`);
sample(en, 'EN sample');
sample(de, 'DE sample');
if (!en.armors.head[0].n || /[\u30a0-\u30ff\u4e00-\u9faf]/.test(en.armors.head[0].n)) throw new Error('English localization failed');
if (!de.armors.head[0].n || /[\u30a0-\u30ff\u4e00-\u9faf]/.test(de.armors.head[0].n)) throw new Error('German localization failed');
console.log('OK');
