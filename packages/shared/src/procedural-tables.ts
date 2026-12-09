import type { Affluence } from './city-spec';
import type { Terrain } from './schemas';

/**
 * Content tables for results that need no model: a name, a building's stock interior, a wilderness
 * encounter. Plain data, so adding a row is the whole job. The resolvers in `procedural.ts` roll
 * on these with a seed, so a result can be reproduced and rerolled.
 */

export const GIVEN_NAMES = [
  'Aldra',
  'Berrin',
  'Calla',
  'Dorn',
  'Edda',
  'Fenwick',
  'Garrow',
  'Hesper',
  'Ilsa',
  'Joss',
  'Korin',
  'Lyra',
  'Maren',
  'Nils',
  'Odette',
  'Perrin',
  'Quill',
  'Rurik',
  'Sable',
  'Tamsin',
  'Ulric',
  'Vesna',
  'Wren',
  'Yarrow',
  'Zeb',
] as const;

export const FAMILY_NAMES = [
  'Ashdown',
  'Brackwater',
  'Crowe',
  'Dunmere',
  'Eldry',
  'Fairweather',
  'Greaves',
  'Harrowgate',
  'Ironside',
  'Kettleby',
  'Lowrie',
  'Marlowe',
  'Nettle',
  'Orchard',
  'Pike',
  'Quarrel',
  'Rook',
  'Saltmarsh',
  'Thatcher',
  'Underhill',
  'Vane',
  'Whitlock',
] as const;

/** Trades, with the wealth tiers they typically sit in. */
export const TRADES: readonly { trade: string; affluence: readonly Affluence[] }[] = [
  { trade: 'beggar', affluence: ['destitute'] },
  { trade: 'ratcatcher', affluence: ['destitute', 'poor'] },
  { trade: 'dockhand', affluence: ['poor'] },
  { trade: 'fishmonger', affluence: ['poor', 'modest'] },
  { trade: 'baker', affluence: ['modest'] },
  { trade: 'tanner', affluence: ['poor', 'modest'] },
  { trade: 'smith', affluence: ['modest', 'comfortable'] },
  { trade: 'innkeeper', affluence: ['modest', 'comfortable'] },
  { trade: 'herbalist', affluence: ['modest', 'comfortable'] },
  { trade: 'scribe', affluence: ['comfortable'] },
  { trade: 'jeweller', affluence: ['comfortable', 'wealthy'] },
  { trade: 'shipping factor', affluence: ['wealthy'] },
  { trade: 'moneylender', affluence: ['wealthy', 'opulent'] },
  { trade: 'courtier', affluence: ['opulent'] },
];

export const QUIRKS = [
  'speaks only in proverbs',
  'never makes eye contact',
  'hums when nervous',
  'counts everything aloud',
  'collects odd buttons',
  'laughs a beat too late',
  'always seems to be eating',
  'insists on paying in small coins',
  'addresses everyone as "friend"',
  'is missing two fingers and will not say why',
] as const;

export const WANTS = [
  'to clear a debt before the next tide',
  'to find a missing sibling',
  'to be left entirely alone',
  'to see a rival ruined',
  'to leave town before the winter',
  'to earn a seat at the guildhall',
  'to keep a secret buried',
  'to be told the truth about something',
] as const;

export const SECRETS = [
  'owes money to someone dangerous',
  'is quietly selling information to a rival faction',
  'is not who they claim to be',
  'knows where something valuable is hidden',
  'witnessed a crime and told no one',
  'is slowly being blackmailed',
] as const;

export interface BuildingArchetype {
  id: string;
  name: string;
  affluence: readonly Affluence[];
  /** Cells wide and tall on the 25 ft block grid. */
  footprint: readonly [number, number];
  description: string;
  rooms: readonly { name: string; description: string }[];
}

/** The stock look and floor plan of an unremarkable building, before the DM promotes it. */
export const BUILDING_ARCHETYPES: readonly BuildingArchetype[] = [
  {
    id: 'hovel',
    name: 'Hovel',
    affluence: ['destitute', 'poor'],
    footprint: [1, 1],
    description: 'A patched one-room shack of scrap timber, smelling of damp and smoke.',
    rooms: [
      { name: 'Single room', description: 'Straw pallets, a cold hearth, a bucket in the corner.' },
    ],
  },
  {
    id: 'tenement',
    name: 'Tenement',
    affluence: ['poor', 'modest'],
    footprint: [1, 2],
    description:
      'A leaning three-storey block let by the room, with laundry strung across the windows.',
    rooms: [
      {
        name: 'Stair and landing',
        description: 'Creaking boards, a shared well-bucket, mismatched doors.',
      },
      { name: 'Rented room', description: 'A bed, a stool and a shuttered window onto the lane.' },
      {
        name: "Landlord's cubby",
        description: 'A cramped office with a ledger and a locked strongbox.',
      },
    ],
  },
  {
    id: 'cottage',
    name: 'Cottage',
    affluence: ['modest', 'comfortable'],
    footprint: [1, 1],
    description: 'A snug stone-and-thatch home with a kitchen garden and a stack of firewood.',
    rooms: [
      {
        name: 'Main room',
        description: 'Hearth, table and benches; the family lives and eats here.',
      },
      {
        name: 'Sleeping loft',
        description: 'Reached by ladder; straw ticks and a trunk of clothes.',
      },
    ],
  },
  {
    id: 'shopfront',
    name: 'Shopfront',
    affluence: ['modest', 'comfortable', 'wealthy'],
    footprint: [1, 2],
    description: 'A narrow timber-framed shop with a hanging sign, living quarters above.',
    rooms: [
      { name: 'Shop floor', description: 'A counter, shelves of stock and a bell on the door.' },
      { name: 'Back room', description: 'Crates, a work table and a trapdoor to the cellar.' },
      { name: 'Upstairs rooms', description: "The owner's bedroom and a small parlour." },
    ],
  },
  {
    id: 'townhouse',
    name: 'Townhouse',
    affluence: ['comfortable', 'wealthy', 'opulent'],
    footprint: [2, 2],
    description:
      'A tall, well-kept house of dressed stone with glazed windows and a brass knocker.',
    rooms: [
      {
        name: 'Entrance hall',
        description: 'Tiled floor, a coat stand and a stair with a carved rail.',
      },
      { name: 'Dining room', description: 'A long polished table under a small chandelier.' },
      { name: 'Study', description: 'Books, a writing desk and a locked drawer.' },
      { name: "Servants' quarters", description: 'Narrow rooms behind the kitchen.' },
    ],
  },
  {
    id: 'warehouse',
    name: 'Warehouse',
    affluence: ['poor', 'modest', 'comfortable', 'wealthy'],
    footprint: [2, 2],
    description: 'A barn-like store with broad doors, a hoist beam and the smell of tar and rope.',
    rooms: [
      {
        name: 'Loading floor',
        description: 'Stacked crates and barrels, a hand cart, wide double doors.',
      },
      { name: 'Loft', description: 'Bales and sacks under the rafters, reached by a ladder.' },
      { name: 'Tally office', description: "A glazed cubby with ledgers and a watchman's cot." },
    ],
  },
];

export interface EncounterDef {
  name: string;
  /** Creature count range. */
  count: readonly [number, number];
  danger: 'low' | 'medium' | 'high';
  summary: string;
}

const common: EncounterDef[] = [
  {
    name: 'Traveling peddler',
    count: [1, 1],
    danger: 'low',
    summary: 'A peddler with a laden mule, glad of company and gossip.',
  },
  {
    name: 'Bandits',
    count: [3, 6],
    danger: 'medium',
    summary: 'Ragged robbers who ask politely before they stop being polite.',
  },
  {
    name: 'Patrol',
    count: [2, 4],
    danger: 'low',
    summary: 'A local patrol, suspicious of strangers but open to a bribe or a good story.',
  },
];

/** Wilderness encounters by terrain. Settlement terrains are intentionally empty. */
export const ENCOUNTERS: Partial<Record<Terrain, readonly EncounterDef[]>> = {
  plains: [
    ...common,
    {
      name: 'Wolves',
      count: [3, 7],
      danger: 'medium',
      summary: 'A hungry pack circling at the edge of sight.',
    },
    {
      name: 'Wild boar',
      count: [1, 2],
      danger: 'low',
      summary: 'A boar, irritable and between you and the road.',
    },
  ],
  forest: [
    ...common,
    {
      name: 'Dire wolves',
      count: [2, 4],
      danger: 'high',
      summary: 'Too big, too quiet, and already downwind.',
    },
    {
      name: 'Giant spiders',
      count: [1, 3],
      danger: 'high',
      summary: 'Webs strung across the trail at throat height.',
    },
    {
      name: 'Hermit',
      count: [1, 1],
      danger: 'low',
      summary: 'An eccentric who knows the woods and wants something odd in trade.',
    },
  ],
  hills: [
    ...common,
    {
      name: 'Goblin raiders',
      count: [4, 8],
      danger: 'medium',
      summary: 'A raiding party driving stolen sheep home.',
    },
    {
      name: 'Hill giant',
      count: [1, 1],
      danger: 'high',
      summary: 'A bored giant hurling boulders at things that move.',
    },
  ],
  mountains: [
    {
      name: 'Rockfall',
      count: [1, 1],
      danger: 'medium',
      summary: 'The pass groans, then lets go.',
    },
    {
      name: 'Griffon',
      count: [1, 2],
      danger: 'high',
      summary: 'A territorial griffon dropping from the thermals.',
    },
    {
      name: 'Dwarven prospectors',
      count: [2, 5],
      danger: 'low',
      summary: 'Prospectors who trade ore for news from the lowlands.',
    },
  ],
  water: [
    {
      name: 'River pirates',
      count: [3, 6],
      danger: 'medium',
      summary: 'Flat boats slip from the reeds and demand a toll.',
    },
    { name: 'Giant crocodile', count: [1, 1], danger: 'high', summary: 'A log that is not a log.' },
    {
      name: 'Ferryman',
      count: [1, 1],
      danger: 'low',
      summary: 'A gloomy ferryman who only crosses at his own hour.',
    },
  ],
  swamp: [
    {
      name: 'Bog lurkers',
      count: [2, 5],
      danger: 'medium',
      summary: 'Pale shapes rise from the muck, grasping.',
    },
    {
      name: "Will-o'-wisps",
      count: [1, 3],
      danger: 'high',
      summary: 'Lights that lead somewhere deeper.',
    },
    {
      name: "Witch's hut",
      count: [1, 1],
      danger: 'medium',
      summary: 'A hut on stilts, a kettle already on the boil.',
    },
  ],
  desert: [
    {
      name: 'Sand scorpions',
      count: [2, 5],
      danger: 'medium',
      summary: 'The dunes shift and the tails come up.',
    },
    {
      name: 'Caravan',
      count: [3, 8],
      danger: 'low',
      summary: 'A caravan resting out the heat, short of water.',
    },
    {
      name: 'Dust devil',
      count: [1, 1],
      danger: 'high',
      summary: 'A spinning column of sand with something angry inside.',
    },
  ],
  road: [...common],
};

export const ENCOUNTER_TWISTS = [
  'They are being chased by something worse.',
  'One of them is wounded and desperate.',
  'They carry something that belongs to a faction the party knows.',
  'They are not hostile, merely scared, until someone draws steel.',
  'A second group is watching from cover.',
  'The weather turns just as it begins.',
] as const;
