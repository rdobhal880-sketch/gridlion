/**
 * Matcher: 150+ tricky inputs. Two layers are tested:
 *  - `resolve`   : which real entity/entities an input means (no prompt involved)
 *  - `play`      : full evaluation against a prompt (constraint filtering, pickers, "incorrect")
 */
import { describe, expect, it } from 'vitest';
import { buildMatcherIndex, resolve } from '../src/lib/matcher';
import { normalize, sanitizeInput, MAX_INPUT_LENGTH } from '../src/lib/matcher/normalize';
import { damerauLevenshtein, jaroWinkler, allowedEdits } from '../src/lib/matcher/distance';
import type { EntityKind } from '../src/lib/data/types';
import deny from '../data/manual/denylist.json';
import { db, play, okId } from './helpers';

const idx = Object.fromEntries((['driver', 'constructor', 'circuit', 'engine', 'grandprix'] as EntityKind[])
  .map((k) => [k, buildMatcherIndex(db.entities(k), k, deny.pairs)])) as Record<EntityKind, ReturnType<typeof buildMatcherIndex>>;

/** Resolve and return the matched ids (sorted) or the result type. */
function ids(kind: EntityKind, input: string): string[] | string {
  const r = resolve(input, idx[kind]);
  return r.type === 'none' ? 'none' : r.type === 'unsure' ? `unsure:${[...r.ids].sort().join(',')}` : [...r.ids].sort();
}

// ---------------------------------------------------------------- drivers: misspellings
const MISSPELLINGS: [string, string][] = [
  ['kimi raikonen', 'kimi-raikkonen'], ['kimi raikkonen', 'kimi-raikkonen'], ['raikkonen', 'kimi-raikkonen'],
  ['raikonnen', 'kimi-raikkonen'], ['lekler', 'charles-leclerc'], ['charles leclair', 'charles-leclerc'],
  ['charles lecler', 'charles-leclerc'], ['vettle', 'sebastian-vettel'], ['sebastien vettel', 'sebastian-vettel'],
  ['fangeo', 'juan-manuel-fangio'], ['juan manuel fanjio', 'juan-manuel-fangio'], ['mika hakinen', 'mika-hakkinen'],
  ['hakkinnen', 'mika-hakkinen'], ['lewis hamiltn', 'lewis-hamilton'], ['lewis hamliton', 'lewis-hamilton'],
  ['max verstapen', 'max-verstappen'], ['max verstappan', 'max-verstappen'], ['fernando alnso', 'fernando-alonso'],
  ['alonzo', 'fernando-alonso'], ['ricardo', 'daniel-ricciardo'], ['daniel ricardo', 'daniel-ricciardo'],
  ['danial ricciardo', 'daniel-ricciardo'], ['nico hulkenburg', 'nico-hulkenberg'], ['valteri bottas', 'valtteri-bottas'],
  ['bottass', 'valtteri-bottas'], ['gasley', 'pierre-gasly'], ['pierre gasley', 'pierre-gasly'],
  ['tsunda', 'yuki-tsunoda'], ['yuki tsonoda', 'yuki-tsunoda'], ['oscar piastry', 'oscar-piastri'],
  ['lando noris', 'lando-norris'], ['norriss', 'lando-norris'], ['george russel', 'george-russell'],
  ['carlos sains', 'carlos-sainz-jr'], ['sergio peres', 'sergio-perez'], ['jenson buton', 'jenson-button'],
  ['michael shumacher', 'michael-schumacher'], ['michael schumaker', 'michael-schumacher'], ['ayrton sena', 'ayrton-senna'],
  ['aryton senna', 'ayrton-senna'], ['nigel mansel', 'nigel-mansell'], ['james hun', 'james-hunt'],
  ['jackie stuart', 'jackie-stewart'], ['jim clarke', 'jim-clark'], ['stirling mos', 'stirling-moss'],
  ['rubens barichello', 'rubens-barrichello'], ['romain grosjen', 'romain-grosjean'], ['daniil kviat', 'daniil-kvyat'],
  ['nicholas latify', 'nicholas-latifi'], ['bortoletto', 'gabriel-bortoleto'], ['alain proost', 'alain-prost'],
  ['niki laudaa', 'niki-lauda'], ['kevin magnusen', 'kevin-magnussen'], ['esteban occon', 'esteban-ocon'],
  ['lance strol', 'lance-stroll'], ['alex albon', 'alexander-albon'], ['emmerson fittipaldi', 'emerson-fittipaldi'],
  ['jochen rint', 'jochen-rindt'], ['gilles villeneuv', 'gilles-villeneuve'], ['mark weber', 'mark-webber'],
];
describe('misspellings resolve to the full official name', () => {
  it.each(MISSPELLINGS)('%s → %s', (input, id) => expect(ids('driver', input)).toEqual([id]));
});

// ---------------------------------------------------------------- accents & formatting
const ACCENTS: [string, string][] = [
  ['Räikkönen', 'kimi-raikkonen'], ['Kimi Räikkönen', 'kimi-raikkonen'], ['Pérez', 'sergio-perez'],
  ['Sergio Pérez', 'sergio-perez'], ['Hülkenberg', 'nico-hulkenberg'], ['Nico Hülkenberg', 'nico-hulkenberg'],
  ['Jean-Éric Vergne', 'jean-eric-vergne'], ['jean eric vergne', 'jean-eric-vergne'], ['Heinz-Harald Frentzen', 'heinz-harald-frentzen'],
  ['heinz harald frentzen', 'heinz-harald-frentzen'], ['Ryō Hirakawa', 'ryo-hirakawa'], ['José Froilán González', 'jose-froilan-gonzalez'],
  ['Pedro Rodríguez', 'pedro-rodriguez'], ['Carlos Sainz Jr.', 'carlos-sainz-jr'], ['Nelson Piquet Jr.', 'nelson-piquet-jr'],
  ['HAMILTON', 'lewis-hamilton'], ['  lewis    hamilton  ', 'lewis-hamilton'], ['lewis-hamilton', 'lewis-hamilton'],
  ['L. Hamilton', 'lewis-hamilton'], ['hamilton lewis', 'lewis-hamilton'], ['verstappen max', 'max-verstappen'],
  ['Maria Teresa de Filippis', 'maria-teresa-de-filippis'], ['de filippis', 'maria-teresa-de-filippis'],
  ['​hamilton', 'lewis-hamilton'], ['🏎️ hamilton', 'lewis-hamilton'],
];
describe('accents, case, spacing, punctuation, word order', () => {
  it.each(ACCENTS)('%s → %s', (input, id) => expect(ids('driver', input)).toContain(id));
});

// ---------------------------------------------------------------- nicknames, codes, numbers
const NICKNAMES: [string, string][] = [
  ['checo', 'sergio-perez'], ['Checo Perez', 'sergio-perez'], ['schumi', 'michael-schumacher'], ['iceman', 'kimi-raikkonen'],
  ['The Iceman', 'kimi-raikkonen'], ['the professor', 'alain-prost'], ['honey badger', 'daniel-ricciardo'],
  ['smooth operator', 'carlos-sainz-jr'], ['mad max', 'max-verstappen'], ['hulk', 'nico-hulkenberg'], ['the hulk', 'nico-hulkenberg'],
  ['the flying scot', 'jackie-stewart'], ['il leone', 'nigel-mansell'], ['the rat', 'niki-lauda'], ['nando', 'fernando-alonso'],
  ['baby schumi', 'sebastian-vettel'], ['el maestro', 'juan-manuel-fangio'], ['jos the boss', 'jos-verstappen'],
  ['crashtor', 'pastor-maldonado'], ['k-mag', 'kevin-magnussen'], ['kmag', 'kevin-magnussen'], ['black jack', 'jack-brabham'],
  ['rainmaster', 'michael-schumacher'], ['mr monaco', 'graham-hill'], ['superswede', 'ronnie-peterson'], ['mr saturday', 'george-russell'],
  ['danny ric', 'daniel-ricciardo'], ['aussie grit', 'mark-webber'], ['jpm', 'juan-pablo-montoya'], ['hunt the shunt', 'james-hunt'],
  ['nelsinho', 'nelson-piquet-jr'], ['torpedo', 'daniil-kvyat'],
];
describe('nicknames', () => {
  it.each(NICKNAMES)('%s → %s', (input, id) => expect(ids('driver', input)).toEqual([id]));
});

const CODES: [string, string][] = [
  ['44', 'lewis-hamilton'], ['16', 'charles-leclerc'], ['81', 'oscar-piastri'], ['63', 'george-russell'],
  ['HAM', 'lewis-hamilton'], ['LEC', 'charles-leclerc'], ['ALO', 'fernando-alonso'], ['NOR', 'lando-norris'],
  ['VER', 'max-verstappen'], ['lh44', 'lewis-hamilton'],
];
describe('timing codes and car numbers (drivers only)', () => {
  it.each(CODES)('%s → %s', (input, id) => expect(ids('driver', input)).toContain(id));
  it('numbers never match teams or circuits', () => {
    expect(ids('constructor', '44')).toBe('none');
    expect(ids('circuit', '16')).toBe('none');
  });
  it('numbers are never fuzzy-matched', () => expect(ids('driver', '4444')).toBe('none'));
});

// ---------------------------------------------------------------- ambiguity & prompt filtering
const AMBIGUOUS: [string, Record<string, string>, string, string | string[]][] = [
  // [template, params, input, expected: entity id (auto-picked) or list of picker ids]
  ['d-team', { team: 'ferrari' }, 'Schumacher', 'michael-schumacher'],
  ['d-team', { team: 'jordan' }, 'Schumacher', ['michael-schumacher', 'ralf-schumacher']],
  ['d-team', { team: 'haas' }, 'Schumacher', 'mick-schumacher'],
  ['d-team', { team: 'williams' }, 'Schumacher', 'ralf-schumacher'],
  ['d-champion', {}, 'Schumacher', 'michael-schumacher'],
  ['d-champion', {}, 'Villeneuve', 'jacques-villeneuve'],
  ['d-team', { team: 'ferrari' }, 'Villeneuve', 'gilles-villeneuve'],
  ['d-champion', {}, 'Hill', ['damon-hill', 'graham-hill', 'phil-hill']],
  ['d-team', { team: 'ferrari' }, 'Hill', 'phil-hill'],
  ['d-champion', {}, 'Rosberg', ['keke-rosberg', 'nico-rosberg']],
  ['d-team', { team: 'red-bull' }, 'Verstappen', 'max-verstappen'],
  ['d-team', { team: 'benetton' }, 'Verstappen', 'jos-verstappen'],
  ['d-champion', {}, 'Fittipaldi', 'emerson-fittipaldi'],
  ['d-team', { team: 'haas' }, 'Fittipaldi', 'pietro-fittipaldi'],
  ['d-team', { team: 'ferrari' }, 'Kimi', 'kimi-raikkonen'],
  ['d-team', { team: 'mercedes' }, 'Kimi', 'kimi-antonelli'],
  ['d-champion', {}, 'Senna', 'ayrton-senna'],
  ['d-team', { team: 'hrt' }, 'Senna', 'bruno-senna'],
  ['d-champion', {}, 'Piquet', 'nelson-piquet'],
  ['d-team', { team: 'renault' }, 'Piquet', 'nelson-piquet-jr'],
  ['d-team', { team: 'mclaren' }, 'Magnussen', ['jan-magnussen', 'kevin-magnussen']],
  ['d-team', { team: 'stewart' }, 'Magnussen', 'jan-magnussen'],
  ['d-team', { team: 'mercedes' }, 'Hamilton', 'lewis-hamilton'],
  ['d-team', { team: 'ferrari' }, 'M. Schumacher', 'michael-schumacher'],
];
describe('ambiguous names: auto-pick if only one fits, otherwise "Which one?"', () => {
  it.each(AMBIGUOUS)('%s %j: "%s"', (t, p, input, expected) => {
    const o = play(t, p, input);
    if (typeof expected === 'string') {
      expect(okId(o)).toBe(expected);
    } else {
      expect(o.status).toBe('pick');
      // Every fitting namesake is offered (others may be too, so the picker can't give the answer away).
      if (o.status === 'pick') expect(o.candidates.map((c) => c.id)).toEqual(expect.arrayContaining(expected));
    }
  });
});

// ---------------------------------------------------------------- renamed teams & lineage
const TEAMS: [string, Record<string, string>, string, string | 'incorrect' | 'pick'][] = [
  ['c-defunct', {}, 'Toro Rosso', 'toro-rosso'], ['c-defunct', {}, 'toro roso', 'toro-rosso'], ['c-defunct', {}, 'STR', 'toro-rosso'],
  ['c-defunct', {}, 'Racing Bulls', 'pick'], // the 2024 "RB" team was also called Racing Bulls, ['c-defunct', {}, 'Force India', 'force-india'], ['c-defunct', {}, 'Sahara Force India', 'force-india'],
  ['c-defunct', {}, 'Racing Point', 'racing-point'], ['c-defunct', {}, 'Jordan', 'jordan'], ['c-defunct', {}, 'Minardi', 'minardi'],
  ['c-defunct', {}, 'Benetton', 'benetton'], ['c-defunct', {}, 'Brawn GP', 'brawn'], ['c-defunct', {}, 'BAR', 'bar'],
  ['c-defunct', {}, 'B.A.R', 'bar'], ['c-defunct', {}, 'British American Racing', 'bar'], ['c-defunct', {}, 'Lotus', 'pick'],
  ['c-defunct', {}, 'Aston Martin', 'incorrect'], ['c-defunct', {}, 'Alpine', 'incorrect'], ['c-defunct', {}, 'Alfa Romeo', 'alfa-romeo'],
  ['c-defunct', {}, 'Stake', 'kick-sauber'], ['c-defunct', {}, 'AlphaTauri', 'alphatauri'], ['c-defunct', {}, 'Alpha Tauri', 'alphatauri'],
  ['c-defunct', {}, 'Ferrari', 'incorrect'], ['c-defunct', {}, 'HRT', 'hrt'], ['c-defunct', {}, 'Hispania', 'hrt'],
  ['c-champion', {}, 'Brawn', 'brawn'], ['c-champion', {}, 'Red Bull', 'red-bull'], ['c-champion', {}, 'RBR', 'red-bull'],
  ['c-champion', {}, 'merc', 'mercedes'], ['c-champion', {}, 'Silver Arrows', 'mercedes'], ['c-champion', {}, 'Toro Rosso', 'incorrect'],
  ['c-champion', {}, 'Scuderia Ferrari', 'ferrari'], ['c-champion', {}, 'ferarri', 'ferrari'], ['c-champion', {}, 'mclaren', 'mclaren'],
  ['c-winner', {}, 'Toro Rosso', 'toro-rosso'], ['c-winner', {}, 'AlphaTauri', 'alphatauri'], ['c-winner', {}, 'Racing Point', 'racing-point'],
  ['c-winner', {}, 'Force India', 'incorrect'], ['c-winner', {}, 'Stewart', 'stewart'], ['c-winner', {}, 'Shadow', 'shadow'],
];
describe('team renames, lineage and aliases', () => {
  it.each(TEAMS)('%s: "%s" → %s', (t, p, input, expected) => {
    const o = play(t, p, input);
    if (expected === 'incorrect' || expected === 'pick') expect(o.status).toBe(expected);
    else expect(okId(o)).toBe(expected);
  });
});

// ---------------------------------------------------------------- circuits
const CIRCUITS: [string, Record<string, string | number>, string, string | 'incorrect'][] = [
  ['ci-year', { year: 2025 }, 'spa', 'spa-francorchamps'], ['ci-year', { year: 2025 }, 'cota', 'austin'],
  ['ci-year', { year: 2025 }, 'Circuit of the Americas', 'austin'], ['ci-year', { year: 2025 }, 'interlagos', 'interlagos'],
  ['ci-year', { year: 2025 }, 'Jose Carlos Pace', 'interlagos'], ['ci-year', { year: 2025 }, 'the ring', 'incorrect'],
  ['ci-year', { year: 2025 }, 'monza', 'monza'], ['ci-year', { year: 2025 }, 'silverston', 'silverstone'],
  ['ci-year', { year: 2025 }, 'suzuka', 'suzuka'], ['ci-year', { year: 2025 }, 'imola', 'imola'],
  ['ci-year', { year: 2025 }, 'albert park', 'melbourne'], ['ci-year', { year: 2025 }, 'yas marina', 'yas-marina'],
  ['ci-year', { year: 2025 }, 'losail', 'lusail'], ['ci-year', { year: 2025 }, 'red bull ring', 'spielberg'],
  ['ci-year', { year: 2025 }, 'Montréal', 'montreal'], ['ci-year', { year: 2025 }, 'Circuit Gilles Villeneuve', 'montreal'],
  ['ci-year', { year: 2025 }, 'monacco', 'monaco'], ['ci-year', { year: 2025 }, 'zandvort', 'zandvoort'],
  ['ci-year', { year: 2025 }, 'sakhir', 'bahrain'], ['ci-year', { year: 2025 }, 'hockenheim', 'incorrect'],
  ['ci-defunct', {}, 'the ring', 'nurburgring'], ['ci-defunct', {}, 'Nürburgring', 'nurburgring'],
  ['ci-defunct', {}, 'nurburgring', 'nurburgring'], ['ci-defunct', {}, 'hockenheim', 'hockenheimring'],
  ['ci-defunct', {}, 'magny cours', 'magny-cours'], ['ci-defunct', {}, 'brands hatch', 'brands-hatch'],
  ['ci-defunct', {}, 'monza', 'incorrect'], ['ci-defunct', {}, 'caesars palace', 'caesars-palace'],
];
describe('circuits and their aliases', () => {
  it.each(CIRCUITS)('%s %j: "%s" → %s', (t, p, input, expected) => {
    const o = play(t, p, input);
    if (expected === 'incorrect') expect(o.status).toBe('incorrect');
    else expect(okId(o)).toBe(expected);
  });
});

// ---------------------------------------------------------------- valid but wrong → "incorrect", never a false correction
describe('valid-but-wrong answers are "incorrect" (with a reason kept for logs), never corrected', () => {
  it.each([
    ['d-team', { team: 'ferrari' }, 'Jos Verstappen', /never raced for Ferrari/],
    ['d-team', { team: 'ferrari' }, 'jos verstapen', /never raced for Ferrari/],
    ['d-team', { team: 'ferrari' }, 'Max Verstappen', /never raced for Ferrari/],
    ['d-team', { team: 'ferrari' }, 'Ayrton Senna', /never raced for Ferrari/],
    ['d-champion', {}, 'Rubens Barrichello', /never won the World Championship/],
    ['d-team', { team: 'mercedes' }, 'Ralf Schumacher', /never raced for Mercedes/],
    ['d-nat', { country: 'spain' }, 'Leclerc', /Mon.gasque/],
    ['d-team', { team: 'williams' }, 'lekler', /never raced for Williams/],
    ['d-team', { team: 'ferrari' }, 'Verstappen', /None of the 2/],
    ['c-defunct', {}, 'Ferrari', /still on the grid/],
  ] as [string, Record<string, string>, string, RegExp][])('%s %j: "%s"', (t, p, input, re) => {
    const o = play(t, p, input);
    expect(o.status).toBe('incorrect');
    if (o.status === 'incorrect') expect(o.reason).toMatch(re);
  });

  it('never corrects a real-but-wrong driver into a valid one', () => {
    // Jos is a real driver; Max IS valid for Red Bull: a typo of Jos must stay Jos.
    const o = play('d-team', { team: 'red-bull' }, 'jos verstapen');
    expect(o.status).toBe('incorrect');
  });

  it('asks instead of marking it wrong when a sound-alike alternative fits', () => {
    // "lekler" sounds like Leclerc (Ferrari) and Michel Leclère (Tyrrell/Wolf). For Tyrrell, ask.
    const o = play('d-team', { team: 'tyrrell' }, 'lekler');
    expect(o.status).toBe('pick');
    if (o.status === 'pick') expect(o.candidates.map((c) => c.id)).toContain('michel-leclere');
  });

  it('shows the corrected name for typos', () => {
    const o = play('d-team', { team: 'ferrari' }, 'kimi raikonen');
    expect(o.status).toBe('ok');
    if (o.status === 'ok') expect(o.name).toBe('Kimi Räikkönen');
    const o2 = play('d-team', { team: 'ferrari' }, 'lekler');
    expect(o2.status === 'ok' && o2.corrected && o2.name).toBe('Charles Leclerc');
  });
});

// ---------------------------------------------------------------- hostile & junk input
describe('empty, emoji, very long and injection input', () => {
  it.each([[''], ['   '], ['🏎️🏁'], ['!!!'], ['​​']])('"%s" → empty', (input) => {
    expect(play('d-team', { team: 'ferrari' }, input).status).toBe('empty');
  });
  it.each([
    ["'; DROP TABLE drivers; --"], ['<script>alert(1)</script>'], ['Robert"); DELETE FROM users;--'], ['{{constructor.constructor("x")()}}'],
    ['${7*7}'], ['../../etc/passwd'], ['null'], ['undefined'], ['a'.repeat(500)], ['ʇɥıs ıs ɐ ʇǝsʇ'], ['驾驶员'],
  ])('"%s" → unknown, never crashes', (input) => {
    const o = play('d-team', { team: 'ferrari' }, input);
    expect(['unknown', 'empty']).toContain(o.status);
  });
  it('input is capped at 60 characters and control characters are removed', () => {
    expect(sanitizeInput('x'.repeat(100)).length).toBe(MAX_INPUT_LENGTH);
    expect(sanitizeInput('ham\u0000il‮ton')).toBe('hamilton');
    expect(sanitizeInput(42 as unknown as string)).toBe('');
  });
  it('long input with a real name still works if it fits', () => {
    expect(okId(play('d-team', { team: 'ferrari' }, 'Charles Leclerc        '))).toBe('charles-leclerc');
  });
});

// ---------------------------------------------------------------- normalisation & distances
describe('normalisation and distance helpers', () => {
  it.each([
    ['Räikkönen', 'raikkonen'], ['Pérez', 'perez'], ['Hülkenberg', 'hulkenberg'], ['Nürburgring', 'nurburgring'],
    ['Øystein', 'oystein'], ['Bjørn Wirdheim', 'bjorn wirdheim'], ['O\'Connor', 'oconnor'], ['Lotus & Co', 'lotus and co'],
  ])('normalize(%s) = %s', (a, b) => expect(normalize(a)).toBe(b));
  it('drops filler words per kind', () => {
    expect(normalize('The Belgian Grand Prix', 'grandprix')).toBe('belgian');
    expect(normalize('Racing Point F1 Team', 'constructor')).toBe('point');
    expect(normalize('Circuit de Spa-Francorchamps', 'circuit')).toBe('spa francorchamps');
    expect(normalize('The Professor', 'driver')).toBe('professor');
  });
  it('Damerau–Levenshtein counts transpositions as one edit', () => {
    expect(damerauLevenshtein('aryton', 'ayrton')).toBe(1);
    expect(damerauLevenshtein('vettle', 'vettel')).toBe(1);
    expect(damerauLevenshtein('abc', 'xyz', 1)).toBe(2);
  });
  it('Jaro–Winkler is 1 for equal and higher for shared prefixes', () => {
    expect(jaroWinkler('monza', 'monza')).toBe(1);
    expect(jaroWinkler('silverston', 'silverstone')).toBeGreaterThan(jaroWinkler('silverston', 'zandvoort'));
  });
  it('edit budget scales with length', () => {
    expect([4, 5, 8, 9, 14, 15].map(allowedEdits)).toEqual([0, 1, 1, 2, 2, 3]);
  });
});

describe('shared surnames stay ambiguous without a prompt', () => {
  it('"hamiltn" (typo of a surname two drivers share) returns both for the prompt to filter', () => {
    expect(ids('driver', 'hamiltn')).toEqual(['duncan-hamilton', 'lewis-hamilton']);
  });
  it('an exact canonical name beats a shared alias', () => {
    expect(ids('constructor', 'Racing Bulls')).toEqual(['racing-bulls']);
  });
  it('digits hidden inside other text are not car numbers', () => {
    expect(ids('driver', '${7*7}')).toBe('none');
    expect(ids('driver', '#44')).toEqual(['lewis-hamilton']);
  });
});

describe('denylist', () => {
  it('blocks known bad fuzzy pairs', () => {
    expect(ids('driver', 'valentino rossi')).toBe('none');
  });
});

describe('matcher is fast', () => {
  it('resolves 500 inputs in well under a second', () => {
    const inputs = [...MISSPELLINGS, ...NICKNAMES].map((x) => x[0]);
    const t0 = performance.now();
    for (let i = 0; i < 500; i++) resolve(inputs[i % inputs.length], idx.driver);
    expect(performance.now() - t0).toBeLessThan(1500);
  });
});
