import type { MarketState, Tile, TilePosition } from './types'

const planet = (id: number, name: string, short: string, group: string, price: number, rent: number, asset: 'mars' | 'jupiter' = 'mars'): Tile => ({
  id, name, short, type: 'property', group, price, rent, upgrade: Math.round(price * 0.55), asset,
})

export const BOARD: Tile[] = [
  { id: 0, name: '地球母港', short: '母港', type: 'start' },
  planet(1, '月球静海基地', '月球', '近地', 120, 24),
  { id: 2, name: '星际际遇', short: '际遇', type: 'event' },
  planet(3, '火星奥林帕斯城', '火星', '近地', 140, 28),
  { id: 4, name: '轨道关税署', short: '关税', type: 'tax' },
  planet(5, '谷神星矿区', '谷神星', '近地', 160, 34),
  { id: 6, name: '太空停泊港', short: '停泊', type: 'quarantine' },
  planet(7, '木卫二冰下海洋', '木卫二', '巨行星', 180, 38),
  { id: 8, name: '曲率虫洞', short: '虫洞', type: 'wormhole' },
  planet(9, '木星大红斑站', '木星', '巨行星', 200, 44, 'jupiter'),
  planet(10, '木卫四前哨', '木卫四', '巨行星', 200, 44),
  { id: 11, name: '深空补给舰', short: '补给', type: 'supply' },
  { id: 12, name: '银河度假星云', short: '星云', type: 'rest' },
  planet(13, '土星光环城', '土星', '外环', 220, 50),
  { id: 14, name: '陨石乱流', short: '陨石', type: 'meteor' },
  planet(15, '土卫六甲烷港', '土卫六', '外环', 240, 54),
  { id: 16, name: '星际际遇', short: '际遇', type: 'event' },
  planet(17, '天王星镜面站', '天王星', '外环', 250, 58),
  { id: 18, name: '星际海盗伏击', short: '伏击', type: 'gotoQuarantine' },
  planet(19, '海王星风暴眼', '海王星', '远星', 270, 64),
  { id: 20, name: '曲率虫洞', short: '虫洞', type: 'wormhole' },
  planet(21, '冥王星极夜站', '冥王星', '远星', 290, 70),
  { id: 22, name: '星际际遇', short: '际遇', type: 'event' },
  planet(23, '比邻星新家园', '比邻星', '远星', 320, 80),
]

export const PLAYER_PRESETS = [
  { name: '青穹号', color: '#63e6d7' },
  { name: '赤霄号', color: '#ffad66' },
  { name: '紫电号', color: '#e89af7' },
] as const

// 2026-12-21：和恋人一起玩 —— 玩家名用宿主（mochi）通过 ?me=&ta= 传来的双方昵称，
// 不再固定「青穹号 / 赤霄号」；独立打开（没有参数）时退回中性默认称呼
export function hostPlayerNames(): string[] {
  let me = '你'
  let ta = 'TA'
  let p3 = '同行伙伴'
  try {
    const q = new URLSearchParams(location.search)
    me = (q.get('me') || '').trim() || me
    ta = (q.get('ta') || '').trim() || ta
    p3 = (q.get('p3') || '').trim() || p3
  } catch { /* ignore */ }
  return [me, ta, p3]
}

// 2026-12-30：宿主用 ?players=2|3 锁人数——单人聊天入口只许两人局、群聊入口只许三人局（0＝未指定，照旧可选）
export function hostFixedPlayers(): number {
  try {
    const n = Number(new URLSearchParams(location.search).get('players'))
    return n === 2 || n === 3 ? n : 0
  } catch { return 0 }
}

export const GROUP_COLORS: Record<string, string> = {
  近地: '#63e6d7', 巨行星: '#ffad66', 外环: '#f1dc78', 远星: '#e89af7',
}

export function tilePosition(id: number): TilePosition {
  const corner = 4.35
  const step = 1.43
  if (id === 0) return { x: corner, z: corner }
  if (id <= 5) return { x: corner - id * step, z: corner }
  if (id === 6) return { x: -corner, z: corner }
  if (id <= 11) return { x: -corner, z: corner - (id - 6) * step }
  if (id === 12) return { x: -corner, z: -corner }
  if (id <= 17) return { x: -corner + (id - 12) * step, z: -corner }
  if (id === 18) return { x: corner, z: -corner }
  return { x: corner, z: -corner + (id - 18) * step }
}

export function marketPrice(tile: Tile, markets?: Record<number, MarketState>): number {
  return Math.round((tile.price ?? 0) * (markets?.[tile.id]?.priceFactor ?? 1))
}

export function marketRent(tile: Tile, markets?: Record<number, MarketState>): number {
  return Math.round((tile.rent ?? 0) * (markets?.[tile.id]?.rentFactor ?? 1))
}

export function netWorth(players: GamePlayer[], owners: Record<number, number | null>, levels: Record<number, number>, playerId: number, markets?: Record<number, MarketState>): number {
  const player = players[playerId]
  if (!player || player.bankrupt) return 0
  return player.credits + BOARD.reduce((sum, tile) => {
    if (owners[tile.id] !== playerId) return sum
    if (markets?.[tile.id]?.destroyed) return sum
    return sum + marketPrice(tile, markets) + (tile.upgrade ?? 0) * (levels[tile.id] ?? 0)
  }, 0)
}

type GamePlayer = { credits: number; bankrupt: boolean }
