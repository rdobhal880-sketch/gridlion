/**
 * What each circuit looks like from the side of the track: time of day, what's on the horizon,
 * its landmarks, the grandstands, the barriers, the kerbs, the weather. Generic shapes only
 * (no logos or brand marks). Every F1 circuit gets a look: the well-known ones are described by
 * hand below, the rest are worked out from the circuit type and era.
 */
import data from './tracks.data.json';

export type SceneTime = 'day' | 'dusk' | 'night' | 'overcast';
export type Era = 'modern' | '50s' | '60s' | '70s' | '80s' | '90s';
export type Far = 'city' | 'mountains' | 'hills' | 'desert' | 'flat' | 'forest' | 'dunes';
export type Mid = 'trees' | 'pines' | 'palms' | 'buildings' | 'cypress' | 'fields' | 'none';
export type Landmark =
  | 'ferris' | 'arch' | 'sphere' | 'neon' | 'flames' | 'oldwalls' | 'rock' | 'tower' | 'banking' | 'pagoda' | 'dome'
  | 'stadium' | 'wings' | 'castle' | 'cathedral' | 'fuji' | 'minarets' | 'fountain' | 'hangar' | 'windmill' | 'lighthouse'
  | 'ship' | 'peaks' | 'cylinders' | 'fourtowers' | 'bridge' | 'puy' | 'leafroof' | 'sakhir';
export type Stands = 'modern' | 'classic' | 'banks' | 'street' | 'trees';
export type Barrier = 'tecpro' | 'armco' | 'wall' | 'hay';

export interface TrackLook {
  time: SceneTime;
  /** Horizon layers, farthest first. */
  far: Far[];
  mid: Mid;
  /** Sea, harbour, lake or river in front of the skyline. */
  water?: boolean;
  /** Boats on the water. */
  yachts?: boolean;
  landmarks: Landmark[];
  stands: Stands;
  barrier: Barrier;
  /** Kerb colours, or null for a plain grass edge (early years). */
  kerb: [string, string] | null;
  runoff?: 'grass' | 'gravel' | 'sand' | 'stripes';
  rain?: boolean;
  /** Dominant colour in the crowd (orange at Zandvoort, red at Monza…). */
  crowd?: string;
  haze?: boolean;
}

export interface TrackMeta {
  id: string; name: string; full: string; place: string; country: string; type: string;
  first: number; last: number; current: boolean; round?: number; date?: string;
}

export const SEASON: number = data.season;
export const TRACKS: TrackMeta[] = data.tracks as TrackMeta[];
export const trackById = (id: string) => TRACKS.find((t) => t.id === id);

const RW: [string, string] = ['#e8182a', '#f5f3ff'];

type Partial2 = Partial<TrackLook> & Pick<TrackLook, 'far'>;
const LOOKS: Record<string, Partial2> = {
  // ------------------------------------------------ the current calendar
  melbourne: { time: 'day', far: ['city'], mid: 'trees', water: true, landmarks: [], barrier: 'wall' },
  shanghai: { time: 'day', far: ['city'], mid: 'none', landmarks: ['wings'], haze: true },
  suzuka: { time: 'day', far: ['mountains', 'hills'], mid: 'trees', landmarks: ['ferris'] },
  miami: { time: 'day', far: ['city'], mid: 'palms', water: true, yachts: true, landmarks: ['stadium'], barrier: 'wall' },
  montreal: { time: 'day', far: ['city'], mid: 'trees', water: true, landmarks: ['dome'], barrier: 'wall' },
  monaco: { time: 'day', far: ['mountains', 'city'], mid: 'buildings', water: true, yachts: true, landmarks: ['rock'], stands: 'street', barrier: 'armco' },
  catalunya: { time: 'day', far: ['mountains', 'hills'], mid: 'pines', landmarks: [] },
  spielberg: { time: 'day', far: ['mountains', 'hills'], mid: 'pines', landmarks: [] },
  silverstone: { time: 'overcast', far: ['flat'], mid: 'trees', landmarks: ['hangar'], crowd: '#ff8000' },
  'spa-francorchamps': { time: 'overcast', far: ['hills', 'forest'], mid: 'pines', landmarks: [], rain: true },
  hungaroring: { time: 'day', far: ['hills'], mid: 'trees', landmarks: [] },
  zandvoort: { time: 'day', far: ['dunes'], mid: 'none', water: true, landmarks: ['windmill'], runoff: 'sand', crowd: '#ff7a00' },
  monza: { time: 'day', far: ['flat'], mid: 'trees', landmarks: ['banking'], crowd: '#e8002d' },
  madring: { time: 'day', far: ['city'], mid: 'buildings', landmarks: ['fourtowers'], barrier: 'wall' },
  baku: { time: 'dusk', far: ['city'], mid: 'buildings', water: true, landmarks: ['flames', 'oldwalls'], stands: 'street', barrier: 'wall' },
  sepang: { time: 'day', far: ['hills', 'forest'], mid: 'palms', landmarks: ['leafroof'] },
  'marina-bay': { time: 'night', far: ['city'], mid: 'buildings', water: true, landmarks: ['ferris'], stands: 'street', barrier: 'wall' },
  austin: { time: 'day', far: ['hills'], mid: 'trees', landmarks: ['tower'] },
  'mexico-city': { time: 'day', far: ['mountains', 'city'], mid: 'trees', landmarks: ['stadium'], crowd: '#16a34a' },
  interlagos: { time: 'overcast', far: ['city', 'hills'], mid: 'trees', landmarks: [], crowd: '#16a34a' },
  'las-vegas': { time: 'night', far: ['city'], mid: 'buildings', landmarks: ['neon', 'sphere'], stands: 'street', barrier: 'wall' },
  lusail: { time: 'night', far: ['desert', 'city'], mid: 'none', landmarks: [] },
  'yas-marina': { time: 'dusk', far: ['city'], mid: 'palms', water: true, yachts: true, landmarks: ['arch'] },
  // ------------------------------------------------ recently dropped
  bahrain: { time: 'night', far: ['desert'], mid: 'palms', landmarks: ['sakhir'] },
  jeddah: { time: 'night', far: ['city'], mid: 'palms', water: true, landmarks: ['fountain'], barrier: 'wall' },
  istanbul: { time: 'day', far: ['hills'], mid: 'trees', landmarks: ['minarets'] },
  valencia: { time: 'day', far: ['city'], mid: 'buildings', water: true, yachts: true, landmarks: ['bridge'], barrier: 'wall' },
  yeongam: { time: 'overcast', far: ['flat'], mid: 'none', water: true, landmarks: [] },
  buddh: { time: 'day', far: ['flat'], mid: 'trees', landmarks: [], haze: true },
  sirius: { time: 'day', far: ['mountains'], mid: 'palms', water: true, landmarks: ['dome'] },
  mugello: { time: 'day', far: ['hills'], mid: 'cypress', landmarks: [] },
  portimao: { time: 'day', far: ['hills'], mid: 'pines', landmarks: [] },
  imola: { time: 'day', far: ['hills'], mid: 'trees', landmarks: [], crowd: '#e8002d' },
  'paul-ricard': { time: 'day', far: ['hills'], mid: 'pines', landmarks: [], runoff: 'stripes' },
  hockenheimring: { time: 'day', far: ['forest'], mid: 'pines', landmarks: ['stadium'] },
  nurburgring: { time: 'overcast', far: ['hills', 'forest'], mid: 'pines', landmarks: ['castle'] },
  'magny-cours': { time: 'day', far: ['flat'], mid: 'fields', landmarks: [] },
  indianapolis: { time: 'day', far: ['flat'], mid: 'none', landmarks: ['pagoda'], stands: 'classic' },
  fuji: { time: 'overcast', far: ['flat'], mid: 'trees', landmarks: ['fuji'] },
  // ------------------------------------------------ the history books
  bremgarten: { time: 'overcast', far: ['hills', 'forest'], mid: 'pines', landmarks: [] },
  reims: { time: 'day', far: ['flat'], mid: 'fields', landmarks: ['cathedral'], stands: 'classic' },
  pedralbes: { time: 'day', far: ['city'], mid: 'buildings', landmarks: [], stands: 'street' },
  rouen: { time: 'day', far: ['hills', 'forest'], mid: 'trees', landmarks: [] },
  'buenos-aires': { time: 'day', far: ['city'], mid: 'trees', landmarks: [] },
  aintree: { time: 'overcast', far: ['flat'], mid: 'trees', landmarks: [], stands: 'classic' },
  pescara: { time: 'day', far: ['hills'], mid: 'cypress', water: true, landmarks: [] },
  'ain-diab': { time: 'day', far: ['desert'], mid: 'palms', water: true, landmarks: ['lighthouse'] },
  porto: { time: 'day', far: ['city'], mid: 'buildings', water: true, landmarks: [], stands: 'street' },
  avus: { time: 'overcast', far: ['forest'], mid: 'pines', landmarks: ['banking'] },
  monsanto: { time: 'day', far: ['hills', 'forest'], mid: 'pines', landmarks: [] },
  sebring: { time: 'day', far: ['flat'], mid: 'palms', landmarks: ['hangar'] },
  riverside: { time: 'day', far: ['mountains', 'desert'], mid: 'none', landmarks: [] },
  'watkins-glen': { time: 'day', far: ['hills', 'forest'], mid: 'trees', landmarks: [] },
  'east-london': { time: 'day', far: ['hills'], mid: 'none', water: true, landmarks: ['lighthouse'] },
  'brands-hatch': { time: 'overcast', far: ['hills', 'forest'], mid: 'trees', landmarks: [] },
  zeltweg: { time: 'day', far: ['mountains'], mid: 'pines', landmarks: ['hangar'] },
  'clermont-ferrand': { time: 'day', far: ['hills'], mid: 'trees', landmarks: ['puy'] },
  bugatti: { time: 'day', far: ['flat'], mid: 'trees', landmarks: [] },
  kyalami: { time: 'day', far: ['flat'], mid: 'trees', landmarks: [] },
  mosport: { time: 'day', far: ['hills', 'forest'], mid: 'pines', landmarks: [] },
  jarama: { time: 'day', far: ['hills'], mid: 'none', landmarks: [] },
  'mont-tremblant': { time: 'day', far: ['mountains', 'forest'], mid: 'pines', water: true, landmarks: [] },
  montjuic: { time: 'day', far: ['city'], mid: 'trees', water: true, landmarks: [], stands: 'trees' },
  nivelles: { time: 'overcast', far: ['flat'], mid: 'fields', landmarks: [] },
  anderstorp: { time: 'day', far: ['flat', 'forest'], mid: 'pines', landmarks: ['hangar'] },
  zolder: { time: 'overcast', far: ['forest'], mid: 'pines', landmarks: [] },
  dijon: { time: 'day', far: ['hills'], mid: 'fields', landmarks: [] },
  'long-beach': { time: 'day', far: ['city'], mid: 'palms', water: true, landmarks: ['ship'], stands: 'street', barrier: 'wall' },
  jacarepagua: { time: 'day', far: ['city'], mid: 'palms', water: true, landmarks: ['peaks'] },
  'caesars-palace': { time: 'day', far: ['mountains', 'city'], mid: 'palms', landmarks: [], barrier: 'wall' },
  detroit: { time: 'day', far: ['city'], mid: 'buildings', water: true, landmarks: ['cylinders'], stands: 'street', barrier: 'wall' },
  dallas: { time: 'day', far: ['city'], mid: 'trees', landmarks: [], barrier: 'wall' },
  estoril: { time: 'day', far: ['hills'], mid: 'pines', water: true, landmarks: [] },
  adelaide: { time: 'day', far: ['city'], mid: 'trees', landmarks: [], barrier: 'wall' },
  jerez: { time: 'day', far: ['hills'], mid: 'none', landmarks: [] },
  phoenix: { time: 'day', far: ['mountains', 'city'], mid: 'palms', landmarks: [], barrier: 'wall' },
  donington: { time: 'overcast', far: ['hills'], mid: 'trees', landmarks: [], rain: true },
  aida: { time: 'day', far: ['mountains', 'forest'], mid: 'pines', landmarks: [] },
};

/** The car, kit and helmet era for a circuit: today's car for current and recent circuits. */
export function eraFor(t: TrackMeta): Era {
  if (t.current || t.last >= 2005) return 'modern';
  if (t.last <= 1957) return '50s';
  if (t.last <= 1969) return '60s';
  if (t.last <= 1982) return '70s';
  if (t.last <= 1990) return '80s';
  return '90s';
}

export const ERA_LABEL: Record<Era, string> = { modern: 'Today', '50s': '’50s', '60s': '’60s', '70s': '’70s', '80s': '’80s', '90s': '’90s' };

export function lookFor(t: TrackMeta): TrackLook {
  const era = eraFor(t);
  const base = LOOKS[t.id] ?? { far: t.type === 'STREET' ? ['city'] : ['hills'], mid: t.type === 'STREET' ? 'buildings' : 'trees', landmarks: [] } as Partial2;
  const old = era === '50s' || era === '60s';
  const street = t.type === 'STREET';
  return {
    time: base.time ?? 'day',
    far: base.far,
    mid: base.mid ?? 'trees',
    water: base.water,
    yachts: base.yachts,
    landmarks: base.landmarks ?? [],
    stands: base.stands ?? (old ? 'banks' : era === 'modern' ? (street ? 'street' : 'modern') : 'classic'),
    barrier: base.barrier ?? (old ? 'hay' : era === 'modern' ? (street ? 'wall' : 'tecpro') : 'armco'),
    kerb: base.kerb !== undefined ? base.kerb : old ? null : RW,
    runoff: base.runoff ?? (old ? 'grass' : era === 'modern' ? 'gravel' : 'grass'),
    rain: base.rain,
    crowd: base.crowd,
    haze: base.haze,
  };
}

/** The next race on the calendar (or the last one, once the season is over). */
export function defaultTrackId(now = Date.now()): string {
  const cal = TRACKS.filter((t) => t.current && t.date).sort((a, b) => (a.round ?? 0) - (b.round ?? 0));
  const today = new Date(now).toISOString().slice(0, 10);
  return (cal.find((t) => (t.date ?? '') >= today) ?? cal[cal.length - 1] ?? TRACKS[0]).id;
}
