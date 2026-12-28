import type { ShipId, ShipModelId } from './ships'
import type { GalaxyEvent, StoryId } from './stories'

export type Screen = 'title' | 'setup' | 'playing' | 'gameover'
export type Phase = 'awaitRoll' | 'rolling' | 'moving' | 'decision' | 'gameover'
export type TileType = 'start' | 'property' | 'event' | 'wormhole' | 'meteor' | 'tax' | 'supply' | 'quarantine' | 'gotoQuarantine' | 'rest'
export type PlanetAsset = 'mars' | 'jupiter' | 'none'
export type HazardType = 'meteor' | 'tax' | 'gotoQuarantine'
export type GameMode = 'simple' | 'random'
export type Stance = 'none' | 'accomplice' | 'justice'
export type InteractionKind = 'plunder' | 'tractor' | 'fuel' | 'enforce' | 'trade'

export interface Tile {
  id: number
  name: string
  short: string
  type: TileType
  group?: string
  price?: number
  rent?: number
  upgrade?: number
  asset?: PlanetAsset
}

export interface TravelEntry {
  id: number
  round: number
  tileId: number
  dice: [number, number] | null
  detail: string
}

export interface Player {
  id: number
  name: string
  color: string
  shipId: ShipId | null
  modelId: ShipModelId | null
  credits: number
  position: number
  shields: number
  skipTurns: number
  bankrupt: boolean
  cores: number
  nextBonus: number
  trail: TravelEntry[]
  escapeBoost: boolean
  pirateWins: number
  invinciblePirate: boolean
  tractorRound: number
  stance: Stance
  accomplicePenalty: number
  justiceActive: boolean
  justiceAnchor: number | null
  disguisedAs: ShipId | null
  lastTradeRound: number
  actionRound: number
}

export interface MarketState {
  priceFactor: number
  rentFactor: number
  gray: boolean
  destroyed: boolean
}

export interface TradeOffer {
  id: number
  from: number
  to: number
  side: 'buy' | 'sell'
  tileId: number
  price: number
}

export interface Decision {
  kind: 'buy' | 'upgrade' | 'escape' | 'story'
  tileId: number
  title: string
  description: string
  cost: number
  chance?: number
  hazard?: HazardType
  storyId?: StoryId
  guaranteed?: boolean
  rent?: number
  landlordId?: number
}

export interface SetupState {
  stage: 'order' | 'ships'
  rolling: boolean
  roller: number
  candidates: number[]
  rolls: Record<number, number>
  order: number[]
  shipCursor: number
  tieRound: number
  lastRoll: number | null
}

export interface FlightState {
  id: number
  playerId: number
  path: number[]
  duration: number
}

export interface GameNotice {
  id: number
  playerId: number
  kind: 'success' | 'error' | 'info'
  title: string
  text: string
  tileId: number
}

export interface GameSnapshot {
  version: number
  screen: Screen
  phase: Phase
  paused: boolean
  playerCount: number
  mode: 'local' | 'solo'
  gameMode: GameMode
  humanPlayer: number
  players: Player[]
  current: number
  round: number
  maxRounds: number
  dice: [number, number]
  owners: Record<number, number | null>
  levels: Record<number, number>
  decision: Decision | null
  selectedTile: number
  logs: string[]
  winner: number | null
  muted: boolean
  hasSave: boolean
  setup: SetupState | null
  turnOrder: number[]
  bonusRoll: boolean
  notice: GameNotice | null
  flight: FlightState | null
  overdrive: boolean
  galaxy: GalaxyEvent
  markets: Record<number, MarketState>
  interaction: { kind: InteractionKind } | null
  tradeOffer: TradeOffer | null
}

export interface TilePosition {
  x: number
  z: number
}
