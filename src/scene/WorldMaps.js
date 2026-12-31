export const WORLD_MAPS = {
  citadel: {
    id: 'citadel',
    name: 'Ash Citadel',
    subtitle: 'Moonlit Gothic courtyard, ruined battlements & crypt expansions',
    enter: 'ENTER THE CITADEL',
    expansion: 'CITADEL EXPANDS',
    loading: 'Assembling Ash Citadel battlements & rune monoliths...',
  },
  highlands: {
    id: 'highlands',
    name: 'Highland Wilds',
    subtitle: 'Open alpine valley with craggy mountains, pine forests & lush meadows',
    enter: 'ENTER THE HIGHLANDS',
    expansion: 'HIGHLANDS EXPAND',
    loading: 'Raising mountain peaks, pine groves & grass meadows...',
  },
  volcano: {
    id: 'volcano',
    name: 'Caldera Depths',
    subtitle: 'Volcanic cavern with molten stalactites & red-hot basalt',
    enter: 'ENTER THE CALDERA',
    expansion: 'CALDERA EXPANDS',
    loading: 'Carving basalt vaults & lighting magma fissures...',
  },
};

export function worldMapId(value) {
  return typeof value === 'string' && Object.hasOwn(WORLD_MAPS, value) ? value : 'citadel';
}
