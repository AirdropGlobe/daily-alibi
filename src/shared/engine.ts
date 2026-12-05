// The Daily Alibi — case generation engine.
// Pure logic, no platform dependencies. Deterministic per UTC day:
// the same seed always produces the same case, for every player.
//
// Model: 4 suspects. Each suspect has three attributes (location, item,
// drink); within each attribute the four values are all different
// (a permutation). One suspect is the culprit. Players see a small set
// of public clues (all true) and may reveal up to 5 facts ("questions"),
// then accuse one suspect.
//
// A solver enumerates every (assignment, culprit) world consistent with
// the known clues + revealed facts. Cases are built constructively:
// clues are added one at a time, each strictly narrowing the field,
// until 2-3 suspects remain. The generator only accepts a case when a
// greedy questioning strategy provably isolates the culprit within the
// 5-question budget — so every case is solvable by logic alone.

export type Attr = 'location' | 'item' | 'drink';

export interface SuspectDef {
  id: string;
  name: string;
  emoji: string;
  persona: string;
}

export interface Assignment {
  // suspectId -> attribute value
  location: Record<string, string>;
  item: Record<string, string>;
  drink: Record<string, string>;
}

export type Clue =
  | { kind: 'culprit-is'; attr: Attr; value: string; text: string }
  | { kind: 'culprit-not'; attr: Attr; value: string; text: string }
  | { kind: 'named-not'; suspectId: string; attr: Attr; value: string; text: string }
  | { kind: 'link-is'; attrA: Attr; valueA: string; attrB: Attr; valueB: string; text: string }
  | { kind: 'link-not'; attrA: Attr; valueA: string; attrB: Attr; valueB: string; text: string };

export interface CaseStory {
  title: string;
  intro: string;
  culpritMotive: string;
}

export interface DailyCase {
  caseNo: number;
  dateKey: string; // YYYY-MM-DD (UTC)
  story: CaseStory;
  suspects: SuspectDef[];
  assignment: Assignment;
  culpritId: string;
  freeFacts: RevealedFact[];
  clues: Clue[];
  questionBudget: number;
  difficulty: 'Standard case' | 'Tricky case';
  initialSuspects: number; // how many suspects the clues alone leave open
}

// ---------------------------------------------------------------- RNG

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle<T>(arr: T[], rnd: () => number): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    const tmp = a[i];
    a[i] = a[j] as T;
    a[j] = tmp as T;
  }
  return a;
}

function pick<T>(arr: T[], rnd: () => number): T {
  const v = arr[Math.floor(rnd() * arr.length)];
  if (v === undefined) throw new Error('pick from an empty array');
  return v;
}

// ---------------------------------------------------------------- content

export const LOCATIONS = ['the Rooftop', 'the Library', 'the Arcade', 'the Bakery'];
export const ITEMS = ['a brass Key', 'a red Umbrella', 'a torn Notebook', 'an old Camera'];
export const DRINKS = ['Coffee', 'Tea', 'Lemonade', 'Hot Chocolate'];

export const ATTR_VALUES: Record<Attr, string[]> = {
  location: LOCATIONS,
  item: ITEMS,
  drink: DRINKS,
};

export const ATTR_LABEL: Record<Attr, string> = {
  location: 'Whereabouts',
  item: 'Item carried',
  drink: 'Drink',
};

const SUSPECT_POOL: SuspectDef[] = [
  { id: 'mina', name: 'Mina', emoji: '🦊', persona: 'A street photographer who never misses a detail — or so she claims.' },
  { id: 'theo', name: 'Theo', emoji: '🦉', persona: 'A night-owl librarian. Answers every question with a question.' },
  { id: 'priya', name: 'Priya', emoji: '🐼', persona: 'A baker who was up before dawn. Flour on her sleeves, alibi in the oven.' },
  { id: 'dario', name: 'Dario', emoji: '🦝', persona: 'An arcade regular chasing a high score nobody has ever seen.' },
  { id: 'sana', name: 'Sana', emoji: '🐸', persona: 'A rooftop gardener who talks to her tomatoes more than to people.' },
  { id: 'felix', name: 'Felix', emoji: '🦁', persona: 'A retired magician. Still palms coins out of pure habit.' },
  { id: 'nora', name: 'Nora', emoji: '🦩', persona: 'A tour guide who can fact-check anyone — and usually does.' },
  { id: 'kenji', name: 'Kenji', emoji: '🦦', persona: 'A quiet chess hustler from the park. Loses on purpose, sometimes.' },
  { id: 'alma', name: 'Alma', emoji: '🦋', persona: 'A violinist who practices at hours the neighbours describe as "criminal".' },
  { id: 'oskar', name: 'Oskar', emoji: '🦬', persona: 'A night guard three weeks from retirement. Has seen everything twice.' },
];

const STORIES: CaseStory[] = [
  {
    title: 'The Vanishing Trophy',
    intro: 'Last night, the Golden Snoo Trophy vanished from the community hall display case. The case was locked, the alarm never rang, and four people were seen nearby. One of them is lying about everything.',
    culpritMotive: 'wanted the trophy as the ultimate shelf flex — and nearly got away with it.',
  },
  {
    title: 'The Great Sandwich Swap',
    intro: 'At the annual picnic, the mayor\'s legendary triple-decker sandwich was swapped for a decoy made of cardboard. Four suspects were near the buffet table. One of them is lying about everything.',
    culpritMotive: 'could not resist the legendary sandwich — the cardboard decoy was prepared days in advance.',
  },
  {
    title: 'The Midnight Mural',
    intro: 'Someone repainted the town mural overnight — and honestly improved it. The council still wants answers. Four people were spotted near the wall with paint nearby. One of them is lying about everything.',
    culpritMotive: 'is the secret muralist — the "vandalism" was a gift the town never asked for.',
  },
  {
    title: 'The Missing Mascot',
    intro: 'The chess club\'s lucky mascot, a one-eyed plush owl, disappeared minutes before the championship final. Four club members were in the hall. One of them is lying about everything.',
    culpritMotive: 'believed the mascot\'s luck should belong to the underdog — so it was "borrowed" for the other finalist.',
  },
  {
    title: 'The Case of the Silent Bell',
    intro: 'The library bell that rings at closing time stayed silent last night, and its clapper is gone. Four people were in the building after hours. One of them is lying about everything.',
    culpritMotive: 'collects small brass things. The clapper completed a shelf of extremely specific treasures.',
  },
  {
    title: 'The Pudding Incident',
    intro: 'The winning pudding at the bake-off was replaced with a store-bought impostor before judging. Four bakers had access to the cooling room. One of them is lying about everything.',
    culpritMotive: 'panicked when their own pudding collapsed — the swap was a crime of dessert desperation.',
  },
  {
    title: 'The Rooftop Telescope',
    intro: 'The astronomy club\'s telescope was found pointed at the mayor\'s garden instead of the comet, and its logbook is missing a page. Four members had the observatory key roster. One of them is lying about everything.',
    culpritMotive: 'tore out the page to hide a doodle of the mayor\'s prize roses — drawn during official comet time.',
  },
  {
    title: 'The Arcade Token Heist',
    intro: 'Every token in the arcade\'s prize machine was replaced with chocolate coins overnight. Four regulars were in the building late. One of them is lying about everything.',
    culpritMotive: 'has a serious chocolate-coin habit and a very specific definition of "fair trade".',
  },
];

// ---------------------------------------------------------------- solver

export interface RevealedFact {
  suspectId: string;
  attr: Attr;
  value: string;
}

const ATTRS: Attr[] = ['location', 'item', 'drink'];
const ATTR_IDX: Record<Attr, number> = { location: 0, item: 1, drink: 2 };

function permutations(arr: number[]): number[][] {
  if (arr.length <= 1) return [arr];
  const out: number[][] = [];
  arr.forEach((v, i) => {
    const rest = [...arr.slice(0, i), ...arr.slice(i + 1)];
    for (const p of permutations(rest)) out.push([v, ...p]);
  });
  return out;
}

// PERMS[p][suspectIdx] = valueIdx for one attribute.
const PERMS = permutations([0, 1, 2, 3]);

interface IdxClue {
  kind: Clue['kind'];
  attr: number;
  value: number;
  attrB: number;
  valueB: number;
  suspect: number; // for named-not; index resolved by caller via suspectOrder
  suspectId?: string;
}

function toIdxClue(clue: Clue): IdxClue {
  if (clue.kind === 'culprit-is' || clue.kind === 'culprit-not') {
    return {
      kind: clue.kind,
      attr: ATTR_IDX[clue.attr],
      value: ATTR_VALUES[clue.attr].indexOf(clue.value),
      attrB: -1,
      valueB: -1,
      suspect: -1,
    };
  }
  if (clue.kind === 'named-not') {
    return {
      kind: clue.kind,
      attr: ATTR_IDX[clue.attr],
      value: ATTR_VALUES[clue.attr].indexOf(clue.value),
      attrB: -1,
      valueB: -1,
      suspect: -1,
      suspectId: clue.suspectId,
    };
  }
  return {
    kind: clue.kind,
    attr: ATTR_IDX[clue.attrA],
    value: ATTR_VALUES[clue.attrA].indexOf(clue.valueA),
    attrB: ATTR_IDX[clue.attrB],
    valueB: ATTR_VALUES[clue.attrB].indexOf(clue.valueB),
    suspect: -1,
  };
}

/**
 * Core solver on indices. suspects are positions 0..3.
 * assignment[attrIdx][suspectIdx] = valueIdx is NOT fixed here — worlds
 * are enumerated. `fixed` optionally pins one full assignment (used by
 * the greedy player simulation to know the true answers).
 * Returns the set of suspect indices that can still be the culprit.
 */
function possibleIdx(
  clues: IdxClue[],
  revealed: { suspect: number; attr: number; value: number }[],
): Set<number> {
  const possible = new Set<number>();
  // revealed lookup: fixedVal[attr][suspect] = valueIdx or -1
  type Row = [number, number, number, number];
  type Grid = [Row, Row, Row];
  const fixedVal: Grid = [
    [-1, -1, -1, -1],
    [-1, -1, -1, -1],
    [-1, -1, -1, -1],
  ];
  for (const f of revealed) { const row = fixedVal[f.attr]; if (row) row[f.suspect] = f.value; }

  const linkClues = clues.filter((c) => c.kind === 'link-is' || c.kind === 'link-not');
  const culpritClues = clues.filter((c) => c.kind === 'culprit-is' || c.kind === 'culprit-not');
  const namedClues = clues.filter((c) => c.kind === 'named-not' && c.suspect >= 0);

  // world[attr][suspect] = valueIdx
  const world: Grid = [
    [0, 0, 0, 0],
    [0, 0, 0, 0],
    [0, 0, 0, 0],
  ];

  for (const lp of PERMS) {
    let ok = true;
    for (let s = 0; s < 4; s++) {
      world[0][s] = lp[s] ?? -1;
      if (fixedVal[0][s] !== -1 && fixedVal[0][s] !== lp[s]) ok = false;
    }
    if (!ok) continue;
    for (const ip of PERMS) {
      ok = true;
      for (let s = 0; s < 4; s++) {
        world[1][s] = ip[s] ?? -1;
        if (fixedVal[1][s] !== -1 && fixedVal[1][s] !== ip[s]) ok = false;
      }
      if (!ok) continue;
      for (const dp of PERMS) {
        ok = true;
        for (let s = 0; s < 4; s++) {
          world[2][s] = dp[s] ?? -1;
          if (fixedVal[2][s] !== -1 && fixedVal[2][s] !== dp[s]) ok = false;
        }
        if (!ok) continue;
        // link clues constrain the assignment itself
        let linksOk = true;
        for (const c of linkClues) {
          let holder = -1;
          for (let s = 0; s < 4; s++) if (world[c.attr]?.[s] === c.value) holder = s;
          const other = world[c.attrB]?.[holder] ?? -999;
          if (c.kind === 'link-is' ? other !== c.valueB : other === c.valueB) {
            linksOk = false;
            break;
          }
        }
        if (!linksOk) continue;
        let namedOk = true;
        for (const c of namedClues) {
          if (world[c.attr]?.[c.suspect] === c.value) {
            namedOk = false;
            break;
          }
        }
        if (!namedOk) continue;
        for (let culprit = 0; culprit < 4; culprit++) {
          let cok = true;
          for (const c of culpritClues) {
            const v = world[c.attr]?.[culprit] ?? -1;
            if (c.kind === 'culprit-is' ? v !== c.value : v === c.value) {
              cok = false;
              break;
            }
          }
          if (cok) possible.add(culprit);
        }
        if (possible.size === 4) return possible;
      }
    }
  }
  return possible;
}

/**
 * All culprits still possible given the clues and the facts revealed so far.
 */
export function possibleCulprits(
  suspects: SuspectDef[],
  clues: Clue[],
  revealed: RevealedFact[],
): string[] {
  const idxOf = new Map(suspects.map((s, i) => [s.id, i]));
  const idxClues = clues.map((c) => {
    const ic = toIdxClue(c);
    if (ic.suspectId) ic.suspect = idxOf.get(ic.suspectId) ?? -1;
    return ic;
  });
  const idxRevealed = revealed.map((f) => ({
    suspect: idxOf.get(f.suspectId)!,
    attr: ATTR_IDX[f.attr],
    value: ATTR_VALUES[f.attr].indexOf(f.value),
  }));
  return [...possibleIdx(idxClues, idxRevealed)].flatMap((i) => {
    const s = suspects[i];
    return s ? [s.id] : [];
  });
}

/**
 * Simulate a greedy player against the true assignment: each question
 * picks the unrevealed (suspect, attribute) whose true answer leaves the
 * fewest possible culprits. Returns questions needed, or Infinity.
 */
export function greedyQuestionsNeeded(
  suspects: SuspectDef[],
  assignment: Assignment,
  clues: Clue[],
  budget: number,
  baseline: RevealedFact[] = [],
): number {
  const idxOf = new Map(suspects.map((s, i) => [s.id, i]));
  const idxClues = clues.map((c) => {
    const ic = toIdxClue(c);
    if (ic.suspectId) ic.suspect = idxOf.get(ic.suspectId) ?? -1;
    return ic;
  });
  const trueVal = (suspectId: string, attr: Attr) =>
    ATTR_VALUES[attr].indexOf(assignment[attr][suspectId] ?? '');
  const revealed: { suspect: number; attr: number; value: number }[] = baseline.map((f) => ({
    suspect: idxOf.get(f.suspectId)!,
    attr: ATTR_IDX[f.attr],
    value: ATTR_VALUES[f.attr].indexOf(f.value),
  }));

  for (let q = 0; q <= budget; q++) {
    const poss = possibleIdx(idxClues, revealed);
    if (poss.size === 1) return q;
    if (q === budget) break;
    let best: { suspect: number; attr: number; value: number } | null = null;
    let bestScore = Infinity;
    for (const s of suspects) {
      for (const attr of ATTRS) {
        const si = idxOf.get(s.id)!;
        const ai = ATTR_IDX[attr];
        if (revealed.some((f) => f.suspect === si && f.attr === ai)) continue;
        const fact = { suspect: si, attr: ai, value: trueVal(s.id, attr) };
        const remaining = possibleIdx(idxClues, [...revealed, fact]).size;
        if (remaining < bestScore) {
          bestScore = remaining;
          best = fact;
        }
      }
    }
    if (!best) break;
    revealed.push(best);
  }
  return Infinity;
}

// ---------------------------------------------------------------- generation

function attrSentence(attr: Attr, value: string, negated: boolean): string {
  if (attr === 'location') return negated ? `was NOT at ${value}` : `was at ${value}`;
  if (attr === 'item') return negated ? `did NOT carry ${value}` : `carried ${value}`;
  return negated ? `did NOT drink ${value}` : `drank ${value}`;
}

export function namedSentence(name: string, attr: Attr, value: string, negated: boolean): string {
  return `${name} ${attrSentence(attr, value, negated)}`;
}

function holderSentence(attr: Attr, value: string): string {
  if (attr === 'location') return `The suspect at ${value}`;
  if (attr === 'item') return `The suspect carrying ${value}`;
  return `The suspect drinking ${value}`;
}

function buildCluePool(
  suspects: SuspectDef[],
  assignment: Assignment,
  culpritId: string,
  rnd: () => number,
): Clue[] {
  const pool: Clue[] = [];

  for (const attr of ATTRS) {
    const culpritValue = assignment[attr][culpritId] ?? '';
    pool.push({
      kind: 'culprit-is',
      attr,
      value: culpritValue,
      text: `The culprit ${attrSentence(attr, culpritValue, false)}.`,
    });
    for (const v of ATTR_VALUES[attr]) {
      if (v !== culpritValue) {
        pool.push({
          kind: 'culprit-not',
          attr,
          value: v,
          text: `The culprit ${attrSentence(attr, v, true)}.`,
        });
      }
    }
  }

  // named exclusions: true statements about a named suspect
  for (const s of suspects) {
    for (const attr of ATTRS) {
      const own = assignment[attr][s.id];
      for (const v of ATTR_VALUES[attr]) {
        if (v !== own) {
          pool.push({
            kind: 'named-not',
            suspectId: s.id,
            attr,
            value: v,
            text: `${namedSentence(s.name, attr, v, true)}.`,
          });
        }
      }
    }
  }

  for (const attrA of ATTRS) {
    for (const attrB of ATTRS) {
      if (attrA === attrB) continue;
      for (const s of suspects) {
        const vA = assignment[attrA][s.id] ?? '';
        const vB = assignment[attrB][s.id] ?? '';
        pool.push({
          kind: 'link-is',
          attrA,
          valueA: vA,
          attrB,
          valueB: vB,
          text: `${holderSentence(attrA, vA)} ${attrSentence(attrB, vB, false)}.`,
        });
        for (const other of ATTR_VALUES[attrB]) {
          if (other !== vB) {
            pool.push({
              kind: 'link-not',
              attrA,
              valueA: vA,
              attrB,
              valueB: other,
              text: `${holderSentence(attrA, vA)} ${attrSentence(attrB, other, true)}.`,
            });
          }
        }
      }
    }
  }

  return shuffle(pool, rnd);
}

export function generateCaseForDay(dayIndex: number): DailyCase {
  const QUESTION_BUDGET = 5;
  for (let attempt = 0; attempt < 300; attempt++) {
    const rnd = mulberry32(dayIndex * 1000003 + attempt * 7919 + 17);
    const suspects = shuffle(SUSPECT_POOL, rnd).slice(0, 4);
    const ids = suspects.map((s) => s.id);

    const assignment: Assignment = { location: {}, item: {}, drink: {} };
    for (const attr of ATTRS) {
      const values = shuffle(ATTR_VALUES[attr], rnd);
      ids.forEach((id, i) => (assignment[attr][id] = values[i] ?? ''));
    }
    const culpritId = pick(ids, rnd);
    const story = pick(STORIES, rnd);

    // Free facts: 1-2 witness-confirmed facts given to every player.
    const factKeys = shuffle(
      suspects.flatMap((s) => ATTRS.map((attr) => ({ suspectId: s.id, attr }))),
      rnd,
    );
    const freeCount = rnd() < 0.5 ? 1 : 2;
    const freeFacts: RevealedFact[] = factKeys.slice(0, freeCount).map((k) => ({
      suspectId: k.suspectId,
      attr: k.attr,
      value: assignment[k.attr][k.suspectId] ?? '',
    }));

    // Sample clue sets until one leaves 2-3 suspects (given the free
    // facts) and is greedily solvable inside the question budget.
    const pool = buildCluePool(suspects, assignment, culpritId, rnd);
    let clues: Clue[] | null = null;
    let initialCount = 0;
    for (let t = 0; t < 500 && !clues; t++) {
      const size = rnd() < 0.6 ? 3 : 4;
      const set = shuffle(pool, rnd).slice(0, size);
      const poss = possibleCulprits(suspects, set, freeFacts);
      if (poss.length < 2 || poss.length > 3) continue;
      if (!poss.includes(culpritId)) continue;
      const needed = greedyQuestionsNeeded(suspects, assignment, set, QUESTION_BUDGET, freeFacts);
      if (!isFinite(needed)) continue;
      clues = set;
      initialCount = poss.length;
    }
    if (!clues) continue;

    const date = new Date(dayIndex * 86400000);
    const dateKey = date.toISOString().slice(0, 10);
    const epoch = Date.UTC(2026, 11, 1) / 86400000; // case #1 = 1 Dec 2026
    return {
      caseNo: dayIndex - epoch + 1,
      dateKey,
      story,
      suspects,
      assignment,
      culpritId,
      freeFacts,
      clues,
      questionBudget: QUESTION_BUDGET,
      difficulty: initialCount >= 3 ? 'Tricky case' : 'Standard case',
      initialSuspects: initialCount,
    };
  }
  throw new Error(`Could not generate a valid case for dayIndex ${dayIndex}`);
}

export function dayIndexForDate(d: Date): number {
  return Math.floor(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) / 86400000);
}
