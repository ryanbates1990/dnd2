import {
  AFFLUENCES,
  type Affluence,
  type Archetype,
  type CitySpec,
  type CitySpecInput,
  type CitySpecKey,
  type Climate,
  CITY_SPEC_KEYS,
  CLIMATES,
  DENSITIES,
  DISTRICT_CHARACTERS,
  type Density,
  type DistrictCharacter,
  type DistrictInput,
  type DistrictSpec,
  SIZES,
  SIZE_CONFIG,
  type Size,
  climateFromTerrain,
} from './city-spec';
import { type Rand, pick, pickWeighted, randInt, sample, subRand } from './rng';
import type { Terrain } from './schemas';

// ---- Tables ----

interface ArchetypeDef {
  /** Relative likelihood by climate; missing climates get a small default weight. */
  climates: Partial<Record<Climate, number>>;
  sizes: Partial<Record<Size, number>>;
  /** Shifts the affluence roll up or down, in tiers. */
  affluenceBias: number;
  districts: Partial<Record<DistrictCharacter, number>>;
  /** `{name}` is replaced with the city's name. */
  hooks: readonly string[];
  amenities: readonly string[];
  themes: readonly string[];
}

const ARCHETYPE_DEFS: Record<Archetype, ArchetypeDef> = {
  fishing_town: {
    climates: { coastal: 5, cold: 2, temperate: 1, tropical: 2 },
    sizes: { hamlet: 3, village: 4, town: 2 },
    affluenceBias: -1,
    districts: { harbor: 4, market: 2, residential: 2, craft: 1 },
    hooks: [
      "{name} lives and dies by its fish. The morning catch sets the price of everything, and the fishing guild's masters quietly run the council.",
      '{name} is famous for its smoked eel, shipped inland in barrels. Travellers come for the food and stay for the gossip on the quay.',
    ],
    amenities: ['a salt-and-smokehouse row', 'a tide-bell and lighthouse', 'a fish auction hall'],
    themes: ['smells of brine and smoke', 'nets drying everywhere'],
  },
  mining_town: {
    climates: { highland: 5, cold: 2, arid: 1 },
    sizes: { village: 3, town: 4, city: 1 },
    affluenceBias: 0,
    districts: { craft: 3, slum: 2, market: 2, military: 1, residential: 2 },
    hooks: [
      '{name} sits on a rich seam of ore. The mine owners are wealthy, the miners are not, and tension over a recent collapse simmers.',
      '{name} was built around a silver lode that is running thin. Everyone knows it, and nobody will say it aloud.',
    ],
    amenities: ['a mine-head winding house', 'an assay office', 'a miners’ relief hall'],
    themes: ['soot-streaked stone', 'shift-bell timing the day'],
  },
  farming_market: {
    climates: { temperate: 5, tropical: 2, marsh: 1 },
    sizes: { village: 4, town: 4, city: 1 },
    affluenceBias: 0,
    districts: { market: 4, residential: 3, craft: 1, gate: 1 },
    hooks: [
      '{name} is the breadbasket market for the surrounding farms. Prices here ripple through the whole region, and the grain factors know it.',
      '{name} hosts the great harvest fair each autumn, when the quiet town swells tenfold and every grudge comes to town with it.',
    ],
    amenities: ['a granary and weigh-house', 'a livestock yard', 'a hiring-fair green'],
    themes: ['cart-rutted streets', 'harvest-festival bunting'],
  },
  trade_hub: {
    climates: { temperate: 2, arid: 2, coastal: 2, tropical: 1 },
    sizes: { town: 2, city: 4, metropolis: 3 },
    affluenceBias: 1,
    districts: { market: 5, noble: 2, gate: 2, entertainment: 2, harbor: 1 },
    hooks: [
      '{name} sits where three trade roads meet. Everything is for sale here, including favours, and caravan guilds fight openly over tolls.',
      '{name} grew rich as a customs town, and its toll-masters answer to no crown. Smuggling is an open secret.',
    ],
    amenities: ['a customs house', 'a caravanserai', 'a currency-changers’ arcade'],
    themes: ['many tongues in the streets', 'tolls and tallymen'],
  },
  port_city: {
    climates: { coastal: 6, tropical: 2, temperate: 1 },
    sizes: { town: 2, city: 4, metropolis: 3 },
    affluenceBias: 1,
    districts: { harbor: 5, market: 3, noble: 1, slum: 2, entertainment: 2 },
    hooks: [
      '{name} is a great harbour whose ships reach distant shores. Fortunes and rumours arrive on every tide, and the dockside is lawless after dark.',
      '{name} was a pirate haven until a merchant league bought the harbour. The old crews still drink here, and still remember.',
    ],
    amenities: ['a drydock and shipwrights’ yard', 'a harbourmaster’s tower', 'a sailors’ chapel'],
    themes: ['forest of masts', 'gulls and rope-smell'],
  },
  capital_post_revolution: {
    climates: { temperate: 3, coastal: 2, highland: 1 },
    sizes: { city: 4, metropolis: 3 },
    affluenceBias: 1,
    districts: { noble: 3, military: 2, market: 2, temple: 1, scholarly: 1, slum: 1 },
    hooks: [
      '{name} is the seat of a ruler who overthrew a tyrant. Peace is new here, for the first time in generations, but whispers say the old regime’s reputation for cruelty has not been fully buried.',
      '{name} is a capital still celebrating its liberation. Statues of the old king lie in pieces in the squares, and not everyone is glad.',
    ],
    amenities: [
      'a palace of the new order',
      'a hall of the revolution’s dead',
      'a people’s assembly house',
    ],
    themes: ['fresh banners over old stone', 'uneasy peace'],
  },
  pilgrimage_site: {
    climates: { highland: 2, temperate: 2, arid: 2, cold: 1 },
    sizes: { village: 3, town: 4, city: 2 },
    affluenceBias: 0,
    districts: { temple: 5, market: 3, residential: 2, gate: 1 },
    hooks: [
      '{name} grew around a holy site that draws pilgrims from far lands. The temple’s wealth is considerable, and so is the temptation to take it.',
      '{name} is said to be where a saint worked her last miracle. Faith, fraud and fortune-seekers all crowd the same streets.',
    ],
    amenities: ['a pilgrims’ hospice', 'a reliquary hall', 'a procession way'],
    themes: ['bells at all hours', 'crowds of the devout'],
  },
  frontier_outpost: {
    climates: { cold: 2, highland: 2, arid: 2, marsh: 2, temperate: 1 },
    sizes: { hamlet: 3, village: 4, town: 2 },
    affluenceBias: -1,
    districts: { military: 4, gate: 3, market: 2, slum: 1 },
    hooks: [
      '{name} is the last safe stop before the wild lands. Trappers, mercenaries and the desperate pass through, and the garrison is thinner than it admits.',
      '{name} was founded on a charter to hold the border, and the border is moving. Rumours of what lies beyond keep people nervous.',
    ],
    amenities: ['a palisade and watchtower', 'a trading post', 'a surgeon’s hut'],
    themes: ['rough timber and mud', 'everyone armed'],
  },
  fortress_town: {
    climates: { highland: 3, cold: 2, temperate: 2 },
    sizes: { town: 3, city: 3 },
    affluenceBias: 0,
    districts: { military: 5, noble: 2, craft: 2, market: 1, gate: 2 },
    hooks: [
      '{name} huddles beneath a famous fortress that has never fallen. The garrison commander holds more sway than the mayor, and prefers it that way.',
      '{name} is a walled stronghold town where citizens train from childhood. Outsiders are welcome in times of peace and watched in all times.',
    ],
    amenities: [
      'a curtain wall with a walkable rampart',
      'an armoury and proving yard',
      'a veterans’ hall',
    ],
    themes: ['marching boots and drill-horns', 'thick walls, thicker secrets'],
  },
  scholarly_seat: {
    climates: { temperate: 3, coastal: 2, highland: 2 },
    sizes: { town: 3, city: 4, metropolis: 1 },
    affluenceBias: 1,
    districts: { scholarly: 5, noble: 1, residential: 2, market: 1, temple: 1, entertainment: 1 },
    hooks: [
      '{name} is home to a renowned college and its vast library. Scholars hoard knowledge here, and some of it is dangerous.',
      '{name} prides itself on reason, and keeps a locked archive of the things reason cannot explain.',
    ],
    amenities: ['a great library', 'an observatory', 'a disputation hall'],
    themes: ['ink and lamplight', 'students arguing in doorways'],
  },
  oasis_stop: {
    climates: { arid: 8 },
    sizes: { hamlet: 2, village: 4, town: 3 },
    affluenceBias: 0,
    districts: { market: 3, gate: 2, residential: 2, temple: 1 },
    hooks: [
      '{name} exists because of a single deep spring. Whoever controls the water controls the town, and the families that do guard it fiercely.',
      '{name} is a caravan crossroads in the sands. Water, shade and rumours are the main trade.',
    ],
    amenities: ['a deep public well', 'a shaded caravanserai', 'a date-palm grove'],
    themes: ['sun-baked clay', 'shade is currency'],
  },
  ruin_built: {
    climates: { temperate: 2, highland: 2, marsh: 2, arid: 2, cold: 1 },
    sizes: { village: 2, town: 3, city: 2 },
    affluenceBias: -1,
    districts: { residential: 2, craft: 2, scholarly: 2, slum: 2, market: 2 },
    hooks: [
      '{name} was raised among the ruins of an older, greater city. Its people reuse ancient stone and prefer not to ask what the old builders left beneath.',
      '{name} sits atop a buried ruin. Strange finds surface in cellars, and a salvage trade has grown around them.',
    ],
    amenities: ['a salvage yard', 'an exposed ancient arch', 'a cellar-diggers’ guild house'],
    themes: ['mismatched ancient and new stone', 'cellars that go too deep'],
  },
};

const GENERAL_AMENITIES = [
  'a renowned inn',
  'a covered market hall',
  'a public bathhouse',
  'a well-stocked apothecary',
  'a charitable hospice',
  'a famed brewery',
  'a mercenary hiring hall',
  'a lending library',
  'a respectable thieves’ guild front',
  'a clock tower',
  'a gladiatorial or wrestling pit',
  'a town crier’s square',
  'a notable inn-and-stables',
  'a shrine to a local patron',
];

const RELICS = [
  'a saint’s bones kept in a silver reliquary',
  'a sword said to have ended an ancient war',
  'a bell that rings by itself before disaster',
  'a crown no one dares to wear',
  'a map carved into a standing stone',
  'a mirror that shows the viewer someone else',
  'a chalice that purifies any drink',
  'a founder’s tomb rumoured to be empty',
  'a lantern that has burned for centuries without fuel',
  'an iron key to a door nobody can find',
];

const NAME_PREFIXES = [
  'Salt',
  'Brin',
  'Oak',
  'Stone',
  'Ash',
  'Mist',
  'Raven',
  'Gold',
  'Wolf',
  'Thorn',
  'Hollow',
  'Silver',
  'Amber',
  'Dun',
  'Black',
  'Cold',
  'Fair',
  'Red',
  'Iron',
  'Elm',
];
const NAME_SUFFIXES = [
  'mark',
  'haven',
  'ford',
  'wick',
  'stead',
  'mere',
  'crest',
  'watch',
  'gate',
  'bury',
  'fell',
  'moor',
];
const CLIMATE_SUFFIXES: Partial<Record<Climate, string[]>> = {
  coastal: ['port', 'haven', 'mere'],
  marsh: ['moor', 'mere', 'wick'],
  highland: ['crest', 'fell', 'watch'],
  cold: ['fell', 'stead', 'watch'],
  arid: ['gate', 'stead', 'well'],
};

const DISTRICT_NAMES: Record<DistrictCharacter, readonly string[]> = {
  market: ['Market Ward', 'Bazaar Quarter'],
  harbor: ['Harborside', 'The Docks'],
  residential: ['Lowtown', 'Hearthside'],
  noble: ['High Quarter', 'Gilded Row'],
  temple: ['Temple Hill', 'Pilgrims’ Way'],
  craft: ['Artisans’ Row', 'Smiths’ Quarter'],
  slum: ['The Warrens', 'Gutterside'],
  military: ['Garrison Ward', 'Citadel Quarter'],
  scholarly: ['Scholars’ Court', 'Lantern Quarter'],
  entertainment: ['Revel Row', 'Lamplight Quarter'],
  gate: ['Gatewatch', 'Outer Gate'],
};

/** How a district's character nudges its affluence and density from the city's. */
const CHARACTER_SHIFT: Record<DistrictCharacter, { affluence: number; density: number }> = {
  market: { affluence: 0, density: 1 },
  harbor: { affluence: 0, density: 0 },
  residential: { affluence: 0, density: 0 },
  noble: { affluence: 2, density: -1 },
  temple: { affluence: 0, density: -1 },
  craft: { affluence: 0, density: 0 },
  slum: { affluence: -2, density: 1 },
  military: { affluence: 0, density: 0 },
  scholarly: { affluence: 1, density: -1 },
  entertainment: { affluence: 0, density: 1 },
  gate: { affluence: -1, density: -1 },
};

const BASE_SIZE_WEIGHTS: Record<Size, number> = {
  hamlet: 1,
  village: 2,
  town: 3,
  city: 2,
  metropolis: 1,
};

// ---- Helpers ----

const shift = <T>(list: readonly T[], value: T, delta: number): T =>
  list[Math.min(list.length - 1, Math.max(0, list.indexOf(value) + delta))]!;

/** Weighted pick over an ordered tier list, peaked at `center` (an index, possibly fractional). */
const pickNear = <T>(rand: Rand, list: readonly T[], center: number): T =>
  pickWeighted(
    rand,
    list.map((t, i) => [t, Math.max(0.25, 3 - Math.abs(i - center))] as const),
  );

const climateWeight = (a: Archetype, c: Climate) => ARCHETYPE_DEFS[a].climates[c] ?? 0.3;
const sizeWeight = (a: Archetype, s: Size) => ARCHETYPE_DEFS[a].sizes[s] ?? 0.1;

type Locked = Partial<Omit<CitySpec, 'seed' | 'pinned' | 'districts'>> & {
  districts?: DistrictInput[];
};
type Resolved = Omit<CitySpec, 'seed' | 'pinned'>;

// ---- Resolution ----

function resolve(locked: Locked, seed: number, exactDistricts: boolean): Resolved {
  const r = (label: string) => subRand(seed, label);
  const ARCH_IDS = Object.keys(ARCHETYPE_DEFS) as Archetype[];

  const climate: Climate =
    locked.climate ??
    (locked.archetype
      ? pickWeighted(
          r('climate'),
          CLIMATES.map((c) => [c, climateWeight(locked.archetype!, c)] as const),
        )
      : pick(r('climate'), CLIMATES));

  const size: Size =
    locked.size ??
    pickWeighted(
      r('size'),
      SIZES.map(
        (s) =>
          [s, locked.archetype ? sizeWeight(locked.archetype, s) : BASE_SIZE_WEIGHTS[s]] as const,
      ),
    );

  const archetype: Archetype =
    locked.archetype ??
    pickWeighted(
      r('archetype'),
      ARCH_IDS.map((a) => [a, climateWeight(a, climate) * sizeWeight(a, size)] as const),
    );
  const def = ARCHETYPE_DEFS[archetype];

  const name =
    locked.name ??
    (() => {
      const rand = r('name');
      const suffix = pick(rand, [...NAME_SUFFIXES, ...(CLIMATE_SUFFIXES[climate] ?? [])]);
      return pick(rand, NAME_PREFIXES) + suffix;
    })();

  const hook = locked.hook ?? pick(r('hook'), def.hooks).replaceAll('{name}', name);

  const affluence: Affluence =
    locked.affluence ?? pickNear(r('affluence'), AFFLUENCES, 2 + def.affluenceBias);

  const density: Density =
    locked.density ?? pickNear(r('density'), DENSITIES, (SIZES.indexOf(size) * 3) / 4);

  const districts = resolveDistricts(locked.districts, exactDistricts, {
    seed,
    size,
    affluence,
    density,
    climate,
    archetype,
  });

  const amenities =
    locked.amenities ??
    (() => {
      const rand = r('amenities');
      const [min, max] = SIZE_CONFIG[size].amenities;
      const n = randInt(rand, min, max);
      const specific = sample(rand, def.amenities, Math.ceil(n / 2));
      const general = sample(rand, GENERAL_AMENITIES, n - specific.length);
      return [...specific, ...general];
    })();

  const relics =
    locked.relics ??
    (() => {
      const rand = r('relics');
      const sizeIdx = SIZES.indexOf(size);
      const guaranteed = archetype === 'pilgrimage_site' || archetype === 'ruin_built' ? 1 : 0;
      const n = Math.max(guaranteed, randInt(rand, 0, sizeIdx >= 3 ? 2 : 1));
      return sample(rand, RELICS, n);
    })();

  return {
    name,
    climate,
    size,
    density,
    affluence,
    archetype,
    hook,
    districts,
    amenities,
    relics,
    storySeedIds: locked.storySeedIds ?? [],
  };
}

function resolveDistricts(
  given: DistrictInput[] | undefined,
  exact: boolean,
  ctx: {
    seed: number;
    size: Size;
    affluence: Affluence;
    density: Density;
    climate: Climate;
    archetype: Archetype;
  },
): DistrictSpec[] {
  const rand = subRand(ctx.seed, 'districts');
  const def = ARCHETYPE_DEFS[ctx.archetype];
  const [min, max] = SIZE_CONFIG[ctx.size].districts;

  const slots: DistrictInput[] = [...(given ?? [])];
  if (!(exact && slots.length > 0)) {
    const target = Math.max(slots.length, randInt(rand, min, max));
    while (slots.length < target) slots.push({});
  }

  const usedCharacters = new Set(slots.flatMap((d) => (d.character ? [d.character] : [])));
  const usedNames = new Set(slots.flatMap((d) => (d.name ? [d.name] : [])));

  const harborOk =
    ctx.climate === 'coastal' || ctx.archetype === 'port_city' || ctx.archetype === 'fishing_town';

  return slots.map((slot) => {
    let character = slot.character;
    if (!character) {
      const open = DISTRICT_CHARACTERS.filter(
        (c) => !usedCharacters.has(c) && (c !== 'harbor' || harborOk),
      );
      const pool = open.length > 0 ? open : DISTRICT_CHARACTERS;
      character = pickWeighted(
        rand,
        pool.map((c) => [c, def.districts[c] ?? 0.5] as const),
      );
      usedCharacters.add(character);
    }

    let name = slot.name;
    if (!name) {
      const options = DISTRICT_NAMES[character];
      const free = options.filter((n) => !usedNames.has(n));
      if (free.length > 0) {
        name = pick(rand, free);
      } else {
        let n = 2;
        while (usedNames.has(`${options[0]} ${n}`)) n++;
        name = `${options[0]} ${n}`;
      }
      usedNames.add(name);
    }

    const shifts = CHARACTER_SHIFT[character];
    const jitter = () => pick(rand, [-1, 0, 0, 1]);
    const themes =
      slot.themes ?? (rand() < 0.5 && def.themes.length > 0 ? [pick(rand, def.themes)] : []);

    return {
      name,
      character,
      affluence: slot.affluence ?? shift(AFFLUENCES, ctx.affluence, shifts.affluence + jitter()),
      density: slot.density ?? shift(DENSITIES, ctx.density, shifts.density + jitter()),
      themes,
      // Never rolled: these are the DM's own words, kept when the author pinned them.
      landmarks: slot.landmarks ?? [],
      brief: slot.brief ?? '',
    };
  });
}

// ---- Public API ----

export interface RollOptions {
  /** Terrain of the hex the city goes on. Sets the climate by default, without pinning it. */
  terrain?: Terrain;
}

/**
 * Fills in everything the author left out. Deterministic for a given (input, seed, options), and
 * each field rolls from its own stream, so pinning one field doesn't reshuffle the others.
 */
export function rollCitySpec(
  input: CitySpecInput,
  seed: number,
  options: RollOptions = {},
): CitySpec {
  const { exactDistricts, ...fields } = input;
  const pinned = CITY_SPEC_KEYS.filter((k) => fields[k] !== undefined);

  const locked: Locked = { ...fields };
  if (locked.climate === undefined && options.terrain) {
    locked.climate = climateFromTerrain(options.terrain);
  }

  return { ...resolve(locked, seed, exactDistricts ?? false), seed, pinned };
}

/**
 * Re-rolls the given fields with a new seed and keeps every other field exactly as it is.
 * Pinned fields are never changed. Rerolling `size` does not cascade into `districts`: list both
 * to redo both.
 */
export function rerollCitySpec(spec: CitySpec, keys: CitySpecKey[], seed: number): CitySpec {
  const redo = new Set(keys.filter((k) => !spec.pinned.includes(k)));
  const locked: Record<string, unknown> = {};
  for (const k of CITY_SPEC_KEYS) {
    if (!redo.has(k)) locked[k] = spec[k];
  }
  const resolved = resolve(locked as Locked, seed, !redo.has('districts'));
  // Rolled hooks mention the city by name, so keep a kept hook in step with a rerolled name.
  if (redo.has('name') && !redo.has('hook')) {
    resolved.hook = spec.hook.replaceAll(spec.name, resolved.name);
  }
  return { ...resolved, seed, pinned: spec.pinned };
}
