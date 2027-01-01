/** What can be found in a raid, where, and what it is worth. Money in reais. */

export interface LootDef {
  name: string;
  value: number;
  /** How many share a slot. 1 if it isn't given: big things, and those worth the most. */
  stack?: number;
}

export const LOOT = {
  coffee: { name: 'Coffee', value: 15, stack: 4 },
  canned_food: { name: 'Canned food', value: 20, stack: 4 },
  batteries: { name: 'Batteries', value: 30, stack: 4 },
  copper_wire: { name: 'Copper wire', value: 40, stack: 3 },
  tools: { name: 'Tools', value: 55, stack: 2 },
  medicine: { name: 'Medicine', value: 90, stack: 3 },
  phone: { name: 'Phone', value: 80, stack: 3 },
  radio: { name: 'Radio', value: 110, stack: 2 },
  camera: { name: 'Camera', value: 130, stack: 2 },
  cash: { name: 'Roll of cash', value: 140 },
  gold_chain: { name: 'Gold chain', value: 220, stack: 3 },
  watch: { name: 'Watch', value: 260, stack: 3 },
  laptop: { name: 'Laptop', value: 300 },
  saint: { name: 'Wooden saint', value: 340 },
  pelt: { name: 'Jaguar pelt', value: 380 },
  police_file: { name: 'Police file', value: 450, stack: 2 },
  gold_nugget: { name: 'Gold nugget', value: 560, stack: 2 },
  bonds: { name: 'Bearer bonds', value: 620, stack: 2 },
  ledger: { name: 'The boss\'s ledger', value: 700 },
  gold_bar: { name: 'Gold bar', value: 850 },
} satisfies Record<string, LootDef>;
export type LootId = keyof typeof LOOT;

export const CONTAINER_KINDS = ['drawer', 'fridge', 'toolbox', 'locker', 'safe', 'altar', 'trunk', 'cargo', 'till', 'files', 'vault'] as const;
export type ContainerKind = (typeof CONTAINER_KINDS)[number];

export interface ContainerDef {
  name: string;
  /** Seconds of holding the use key. */
  time: number;
  /** How far enemies hear the search, metres. */
  noise: number;
  /** Number of finds, at random in this range, and the relative odds of each. */
  finds: readonly [number, number];
  odds: Partial<Record<LootId, number>>;
  /** Chance that supplies for the player lie in there as well. */
  supplies: number;
  /** Side of the front, a square, and depth, metres. The front shows this texture once. */
  size: number;
  depth: number;
  front: string;
  body: string;
}

export const CONTAINERS: Record<ContainerKind, ContainerDef> = {
  drawer: {
    name: 'drawers', time: 1.2, noise: 4, finds: [1, 2], supplies: 0.35, size: 1, depth: 0.5, front: 'favela_wood_door', body: 'favela_boards',
    odds: { coffee: 2, batteries: 4, phone: 3, cash: 2, gold_chain: 1, watch: 0.6, medicine: 1.5 },
  },
  fridge: {
    name: 'fridge', time: 1, noise: 4, finds: [1, 2], supplies: 0.2, size: 1, depth: 0.5, front: 'favela_cooler', body: 'favela_tin',
    odds: { coffee: 3, canned_food: 6, medicine: 1 },
  },
  toolbox: {
    name: 'tool cabinet', time: 1.4, noise: 7, finds: [1, 2], supplies: 0.6, size: 1, depth: 0.5, front: 'favela_tools', body: 'favela_boards',
    odds: { batteries: 3, copper_wire: 4, tools: 4, radio: 1.5 },
  },
  locker: {
    name: 'locker', time: 1.8, noise: 9, finds: [1, 2], supplies: 0.8, size: 1, depth: 0.5, front: 'door_metal', body: 'favela_tin',
    odds: { radio: 3, medicine: 3, cash: 3, watch: 1.5, police_file: 0.7 },
  },
  // Worth a lot, takes long and is loud.
  safe: {
    name: 'safe', time: 5, noise: 26, finds: [2, 3], supplies: 0, size: 1, depth: 0.75, front: 'door_safe', body: 'favela_tin',
    odds: { cash: 3, gold_chain: 3, watch: 2, saint: 2, police_file: 1.5, ledger: 1 },
  },
  // In the forest and the town's church: few, far apart, and worth the walk.
  altar: {
    name: 'altar', time: 2.2, noise: 5, finds: [2, 3], supplies: 0, size: 1, depth: 0.75, front: 'favela_flowers', body: 'favela_plaster',
    odds: { saint: 4, gold_chain: 2.5, cash: 2, watch: 1 },
  },
  trunk: {
    name: 'hunters\' chest', time: 2, noise: 8, finds: [1, 3], supplies: 0.9, size: 1, depth: 0.75, front: 'favela_crates', body: 'favela_boards',
    odds: { pelt: 3, tools: 2, radio: 2, medicine: 1.5, cash: 2 },
  },
  cargo: {
    name: 'cargo', time: 2.6, noise: 12, finds: [1, 3], supplies: 0.3, size: 1, depth: 1, front: 'wood_crate', body: 'wood_crate',
    odds: { gold_nugget: 2, medicine: 2.5, radio: 2, police_file: 1.5, watch: 1.5, cash: 1.5 },
  },
  // In the city.
  till: {
    name: 'cash register', time: 1.4, noise: 9, finds: [1, 2], supplies: 0.15, size: 1, depth: 0.75, front: 'centro_till', body: 'favela_boards',
    odds: { cash: 5, phone: 1.5, watch: 0.6, coffee: 1.5 },
  },
  files: {
    name: 'filing cabinet', time: 1.6, noise: 6, finds: [1, 2], supplies: 0.25, size: 1, depth: 0.5, front: 'centro_files', body: 'favela_tin',
    odds: { batteries: 2, camera: 2.5, laptop: 1.5, police_file: 0.8, cash: 1.2, coffee: 1 },
  },
  // Like the safe: worth a lot, slow and loud.
  vault: {
    name: 'deposit boxes', time: 4, noise: 22, finds: [2, 3], supplies: 0, size: 1, depth: 0.5, front: 'centro_vault', body: 'favela_tin',
    odds: { cash: 3, gold_chain: 2.5, watch: 2, bonds: 1.6, gold_bar: 0.8 },
  },
};
