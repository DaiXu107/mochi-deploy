import { AudioSystem } from './audio'
import { BOARD, PLAYER_PRESETS, hostPlayerNames, marketPrice, marketRent, netWorth } from './data'
import { SHIPS, SHIP_LIST, SHIP_MODELS, SHIP_MODEL_LIST } from './ships'
import type { ShipId, ShipModelId } from './ships'
import { storage } from './storage'
import { GALAXY_EVENTS, NORMAL_GALAXY, STORIES, STORY_LIST } from './stories'
import type { Decision, GameMode, GameSnapshot, HazardType, InteractionKind, MarketState, Player, Tile, TradeOffer } from './types'

const SAVE_KEY = 'staropoly.save.v1'
const MAX_ROUNDS = 20
const BASE_CREDITS = 1500
const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))
const clone = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T

function mulberry32(seed: number): () => number {
  return () => {
    let t = seed += 0x6D2B79F5
    t = Math.imul(t ^ t >>> 15, t | 1)
    t ^= t + Math.imul(t ^ t >>> 7, t | 61)
    return ((t ^ t >>> 14) >>> 0) / 4294967296
  }
}

function initialSnapshot(): GameSnapshot {
  return {
    version: 0, screen: 'title', phase: 'awaitRoll', paused: false, playerCount: 2,
    mode: 'local', gameMode: 'simple', humanPlayer: 0, players: [], current: 0, round: 1, maxRounds: MAX_ROUNDS, dice: [1, 1], owners: {}, levels: {},
    decision: null, selectedTile: 0, logs: [], winner: null, muted: false, hasSave: false,
    setup: null, turnOrder: [], bonusRoll: false, notice: null, flight: null,
    overdrive: false, galaxy: { ...NORMAL_GALAXY }, markets: {}, interaction: null, tradeOffer: null,
  }
}

function isShipId(value: unknown): value is ShipId {
  return typeof value === 'string' && SHIP_LIST.some((ship) => ship.id === value)
}

function isShipModelId(value: unknown): value is ShipModelId {
  return typeof value === 'string' && SHIP_MODEL_LIST.some((model) => model.id === value)
}

function validSave(value: unknown): value is GameSnapshot {
  if (!value || typeof value !== 'object') return false
  const s = value as Partial<GameSnapshot>
  return s.screen === 'playing' && Array.isArray(s.players) && s.players.length >= 2 && s.players.length <= 3
    && typeof s.current === 'number' && typeof s.round === 'number' && !!s.owners && !!s.levels
}

function initialMarkets(): Record<number, MarketState> {
  return Object.fromEntries(BOARD.filter((tile) => tile.type === 'property').map((tile) => [tile.id, {
    priceFactor: 1, rentFactor: 1, gray: false, destroyed: false,
  }]))
}

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value))
const boardDistance = (a: number, b: number) => Math.min((a - b + BOARD.length) % BOARD.length, (b - a + BOARD.length) % BOARD.length)

export class StarGameStore {
  readonly audio = new AudioSystem()
  private snapshot = initialSnapshot()
  private listeners = new Set<() => void>()
  private random = mulberry32(Date.now() >>> 0)
  private session = 0
  private automating = false

  constructor() {
    this.snapshot.muted = this.audio.muted
    this.snapshot.hasSave = validSave(storage.get<unknown>(SAVE_KEY, null))
  }

  getSnapshot = (): GameSnapshot => this.snapshot
  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  private notify(save = false): void {
    this.snapshot = { ...this.snapshot, version: this.snapshot.version + 1 }
    for (const listener of this.listeners) listener()
    if (save && this.snapshot.screen === 'playing') this.persist()
  }

  private persist(): void {
    const copy = clone(this.snapshot)
    copy.hasSave = false
    storage.set(SAVE_KEY, copy)
    this.snapshot.hasSave = true
  }

  private log(text: string): void {
    this.snapshot.logs = [text, ...this.snapshot.logs].slice(0, 10)
  }

  private setNotice(kind: 'success' | 'error' | 'info', title: string, text: string, tileId: number): void {
    this.snapshot.notice = { id: this.snapshot.version + 1, playerId: this.snapshot.current, kind, title, text, tileId }
    this.snapshot.selectedTile = tileId
  }

  startNew(count: number, solo = false, gameMode: GameMode = 'simple'): void {
    this.session += 1
    this.automating = false
    const safeCount = Math.max(2, Math.min(3, Math.round(count)))
    const hostNames = hostPlayerNames()
    const players: Player[] = PLAYER_PRESETS.slice(0, safeCount).map((preset, id) => ({
      id, name: hostNames[id] || preset.name, color: preset.color, shipId: null, modelId: null, credits: BASE_CREDITS,
      position: 0, shields: 1, skipTurns: 0, bankrupt: false, cores: 0, nextBonus: 0,
      trail: [{ id: 1, round: 1, tileId: 0, dice: null, detail: '抵达地球母港，等待选择飞船' }],
      escapeBoost: true, pirateWins: 0, invinciblePirate: false, tractorRound: 0,
      stance: 'none', accomplicePenalty: 0, justiceActive: false, justiceAnchor: null,
      disguisedAs: null, lastTradeRound: 0, actionRound: 0,
    }))
    this.snapshot = {
      ...initialSnapshot(), screen: 'setup', playerCount: safeCount, players,
      mode: solo ? 'solo' : 'local', gameMode, humanPlayer: 0, markets: initialMarkets(),
      setup: {
        stage: 'order', rolling: false, roller: 0, candidates: players.map((p) => p.id),
        rolls: {}, order: [], shipCursor: 0, tieRound: 1, lastRoll: null,
      },
      logs: ['每位舰长掷一枚骰子，点数高者优先选船；同点者自动加掷。'],
      muted: this.audio.muted, hasSave: validSave(storage.get<unknown>(SAVE_KEY, null)),
    }
    this.audio.startMusic()
    this.audio.sfx('ui')
    this.notify()
  }

  private isAutomaticActor(): boolean {
    if (this.snapshot.mode !== 'solo') return false
    if (this.snapshot.screen === 'setup' && this.snapshot.setup) {
      const setup = this.snapshot.setup
      if (setup.stage === 'order') return false // 同时掷骰：由玩家点按钮触发，没有「自动轮」
      const actor = setup.order[setup.shipCursor]
      return actor !== this.snapshot.humanPlayer
    }
    return this.snapshot.screen === 'playing' && this.snapshot.current !== this.snapshot.humanPlayer
  }

  async autoPlay(): Promise<void> {
    if (this.automating || !this.isAutomaticActor() || this.snapshot.paused) return
    this.automating = true
    const token = this.session
    try {
      while (token === this.session && !this.snapshot.paused && this.isAutomaticActor()) {
        await wait(this.snapshot.screen === 'setup' ? 420 : 620)
        if (token !== this.session || this.snapshot.paused || !this.isAutomaticActor()) break
        const setup = this.snapshot.setup
        if (this.snapshot.screen === 'setup' && setup) {
          if (setup.stage === 'ships') {
            // FIX 2026-12-30：自选·简单模式只允许 capital/escape/lucky —— AI 选船时先把不合规的舰型过滤掉
            //（旧写法把所有 9 个机型都当候选，抽到 pirate/fuel/inspector 时 chooseShip 的守卫直接 return，
            //  只能靠反复重抽才蒙到一艘合法的）
            const simpleOnly = this.snapshot.gameMode === 'simple'
            const available = SHIP_MODEL_LIST.filter((model) => !this.snapshot.players.some((player) => player.shipId === model.shipId)
              && (!simpleOnly || ['capital', 'escape', 'lucky'].includes(model.shipId)))
            const model = available[Math.floor(this.random() * available.length)]
            if (model) this.chooseShip(model.id, true)
          }
          continue
        }
        if (this.snapshot.screen !== 'playing') break
        if (this.snapshot.phase === 'awaitRoll') {
          const actor = this.currentPlayer()
          if (actor.shipId === 'pirate' && actor.actionRound !== this.snapshot.round) {
            const targets = this.snapshot.players.filter((player) => player.id !== actor.id && !player.bankrupt && player.position === actor.position)
            if (targets.length && this.random() < 0.45) this.executePlunder(targets[0].id, 10 + Math.floor(this.random() * 5) * 10, true)
            else if (actor.invinciblePirate && actor.tractorRound !== this.snapshot.round && this.random() < 0.25) this.executeTractor(targets[0]?.id ?? this.snapshot.players.find((player) => player.id !== actor.id)?.id, true)
          } else if (actor.shipId === 'fuel' && actor.actionRound !== this.snapshot.round) {
            const targets = this.snapshot.players.filter((player) => player.id !== actor.id && !player.bankrupt && boardDistance(actor.position, player.position) <= 1)
            if (targets.length && this.random() < 0.45) this.executeFuel(targets[0].id, true)
          } else if (actor.shipId === 'inspector' && actor.actionRound !== this.snapshot.round) {
            const pirate = this.snapshot.players.find((player) => player.shipId === 'pirate' && !player.bankrupt)
            if (pirate && this.random() < 0.40) this.executeEnforce(pirate.id, true)
          }
          if (this.currentPlayer().cores >= 2 && !this.snapshot.overdrive && this.random() < 0.35) this.toggleOverdrive(true)
          await this.roll(true)
        } else if (this.snapshot.phase === 'decision' && this.snapshot.decision) {
          const decision = this.snapshot.decision
          if (decision.kind === 'story' && decision.storyId) {
            const options = STORIES[decision.storyId].options.filter((option) =>
              this.currentPlayer().credits >= (option.cost ?? 0) && this.currentPlayer().shields >= (option.shield ?? 0))
            const option = options[Math.floor(this.random() * options.length)]
            if (option) await this.chooseStory(option.id, true)
          } else {
            const invest = decision.kind === 'buy' || decision.kind === 'upgrade'
            const affordable = this.currentPlayer().credits >= decision.cost
            if (this.currentPlayer().shipId === 'pirate' && decision.kind === 'buy' && this.random() < 0.60) await this.invadeProperty(true)
            else {
              const accept = invest ? affordable && this.random() < (decision.kind === 'buy' ? 0.86 : 0.72) : this.random() < 0.58
              if (accept) await this.acceptDecision(true)
              else await this.declineDecision(true)
            }
          }
        } else break
      }
    } finally {
      this.automating = false
    }
  }

  async rollSetup(): Promise<void> {
    const setup = this.snapshot.setup
    if (this.snapshot.screen !== 'setup' || !setup || setup.stage !== 'order' || setup.rolling) return
    const token = this.session
    // 2026-12-21：一起投——点一次，本轮要掷的舰长（首次=全员；同点加掷=同点那批）同时摇骰，
    // 不再是「轮到谁谁一个个掷」；骰面滚动也放慢了（旧 7 步×55ms 一闪而过看不清点数）。
    const rollers = setup.candidates.filter((id) => setup.rolls[id] === undefined)
    if (!rollers.length) return
    setup.rolling = true
    this.notify()
    // 先定好每人最终点数（摇骰期间骰面用随机点数闪现）
    const finals: Record<number, number> = {}
    rollers.forEach((id) => { finals[id] = 1 + Math.floor(this.random() * 6) })
    const FLICK_STEPS = 10
    const FLICK_STEP_MS = 120
    for (let i = 0; i < FLICK_STEPS; i++) {
      rollers.forEach((id) => { setup.rolls[id] = 1 + Math.floor(this.random() * 6) })
      setup.lastRoll = setup.rolls[rollers[0]]
      this.snapshot.dice = [setup.lastRoll, 1]
      this.audio.sfx('move')
      this.notify()
      await wait(FLICK_STEP_MS)
      if (token !== this.session || this.snapshot.screen !== 'setup') return
    }
    // 开点：一起亮出每人的点数 + 记日志
    rollers.forEach((id) => {
      setup.rolls[id] = finals[id]
      this.log(`${this.snapshot.players[id].name} 掷出 ${finals[id]} 点。`)
    })
    setup.lastRoll = Math.max(...rollers.map((id) => finals[id]))
    this.snapshot.dice = [setup.lastRoll, 1]
    setup.rolling = false
    this.audio.sfx('pickup')
    this.notify()
    await wait(1500) // 开点后停住 1.5 秒（看清两颗骰子），再排顺位
    if (token !== this.session || this.snapshot.screen !== 'setup') return

    // 2026-12-21：一次比大小定顺位——每人掷一次后按点数从高到低直接排满顺序
    //（旧逻辑排完第 1 名后把剩下的人全部清空重掷一遍：2 人局里你掷小了还要再掷一次
    //  定第 2 顺位，正是「他比我大为什么我还要重投」）。只有同点的一批才加掷分先后。
    const playerName = (id: number) => this.snapshot.players[id].name
    let rest = setup.candidates.slice()
    while (rest.length) {
      const high = Math.max(...rest.map((id) => setup.rolls[id]))
      const tied = rest.filter((id) => setup.rolls[id] === high)
      if (tied.length > 1) {
        // 只清同点这批的点数（其他人已掷的点数保留，等这批分出先后再接着排）
        this.log(`${tied.map(playerName).join('、')} 同为 ${high} 点，进入同点加掷。`)
        tied.forEach((id) => { delete setup.rolls[id] })
        setup.candidates = rest
        setup.roller = tied[0]
        setup.tieRound += 1
        this.notify()
        return
      }
      const winner = tied[0]
      setup.order.push(winner)
      this.log(`${playerName(winner)} 获得第 ${setup.order.length} 顺位选船权。`)
      rest = rest.filter((id) => id !== winner)
    }
    setup.rolls = {}
    setup.candidates = []
    setup.tieRound = 1
    setup.stage = 'ships'
    setup.shipCursor = 0
    this.log(this.snapshot.gameMode === 'random' ? '选船顺序确定，正在随机分配六款机型。' : '选船顺序确定，请按顺序选择飞船；每艘飞船只能由一位舰长驾驶。')
    this.audio.sfx('ui')
    if (this.snapshot.gameMode === 'random') { this.assignRandomFleet(); return }
    this.notify()
  }

  chooseShip(modelId: ShipModelId, automated = false): void {
    const setup = this.snapshot.setup
    if (this.snapshot.screen !== 'setup' || !setup || setup.stage !== 'ships' || !isShipModelId(modelId) || (this.isAutomaticActor() && !automated)) return
    const playerId = setup.order[setup.shipCursor]
    const player = this.snapshot.players[playerId]
    const model = SHIP_MODELS[modelId]
    if (!player || this.snapshot.players.some((p) => p.shipId === model.shipId) || (this.snapshot.gameMode === 'simple' && !['capital', 'escape', 'lucky'].includes(model.shipId))) return
    const ship = SHIPS[model.shipId]
    player.shipId = model.shipId
    player.modelId = model.id
    player.credits = this.startingCredits(model.shipId)
    this.updateTrail(player, `选择${model.name} · 初始资金 ${player.credits}`)
    this.log(`${player.name} 选择「${model.name}」（${ship.short}），初始资金 ${player.credits} 星币。`)
    setup.shipCursor += 1
    this.audio.sfx('pickup')
    if (setup.shipCursor < setup.order.length) {
      this.notify()
      return
    }

    this.beginPlaying()
  }

  private assignRandomFleet(): void {
    const setup = this.snapshot.setup
    if (!setup) return
    const available = [...SHIP_LIST]
    for (const playerId of setup.order) {
      const index = Math.floor(this.random() * available.length)
      const ship = available.splice(index, 1)[0]
      const models = SHIP_MODEL_LIST.filter((model) => model.shipId === ship.id)
      const model = models[Math.floor(this.random() * models.length)]
      const player = this.snapshot.players[playerId]
      player.shipId = ship.id
      player.modelId = model.id
      player.credits = this.startingCredits(ship.id)
      this.updateTrail(player, `随机分配${model.name} · 初始资金 ${player.credits}`)
      this.log(`${player.name} 随机获得「${model.name}」（${ship.short}）。`)
    }
    this.applyPassiveDisguises(this.snapshot.players)
    this.beginPlaying()
  }

  private applyPassiveDisguises(players: Player[]): void {
    const occupied = new Set(players.map((player) => player.shipId).filter((shipId): shipId is ShipId => shipId !== null))
    for (const inspector of players.filter((player) => player.shipId === 'inspector')) {
      const currentIsValid = inspector.disguisedAs !== null && inspector.disguisedAs !== 'inspector' && !occupied.has(inspector.disguisedAs)
        && inspector.modelId !== null && SHIP_MODELS[inspector.modelId].shipId === inspector.disguisedAs
      if (currentIsValid) continue
      const absent = SHIP_LIST.filter((ship) => ship.id !== 'inspector' && !occupied.has(ship.id))
      const disguise = absent[Math.floor(this.random() * absent.length)]
      if (!disguise) continue
      const models = SHIP_MODEL_LIST.filter((model) => model.shipId === disguise.id)
      const model = models[Math.floor(this.random() * models.length)]
      inspector.disguisedAs = disguise.id
      inspector.modelId = model.id
      this.updateTrail(inspector, `被动伪装为${model.name} · 不会被识破`)
      this.log(`${inspector.name} 上场即伪装为「${model.name}」，真实督查能力保持不变。`)
    }
  }

  private beginPlaying(): void {
    const setup = this.snapshot.setup
    if (!setup) return
    this.snapshot.screen = 'playing'
    this.snapshot.turnOrder = [...setup.order]
    this.snapshot.current = setup.order[0]
    this.snapshot.selectedTile = this.snapshot.players[this.snapshot.current].position
    this.snapshot.setup = null
    this.snapshot.phase = 'awaitRoll'
    this.log(`舰队集结完毕。${this.currentPlayer().name} 率先行动，愿好运与各位同在。`)
    this.notify(true)
  }

  continueSaved(forceSolo?: boolean): boolean {
    const saved = storage.get<unknown>(SAVE_KEY, null)
    if (!validSave(saved)) return false
    this.session += 1
    this.automating = false
    const solo = forceSolo ?? saved.mode === 'solo'
    const used = new Set<ShipId>()
    const hostNames = hostPlayerNames()
    const players = saved.players.map((player, id) => {
      let shipId = isShipId(player.shipId) && !used.has(player.shipId) ? player.shipId : null
      if (!shipId) {
        shipId = SHIP_LIST.find((ship) => !used.has(ship.id))?.id ?? SHIP_LIST[id % SHIP_LIST.length].id
      }
      used.add(shipId)
      const modelId = isShipModelId(player.modelId) && SHIP_MODELS[player.modelId].shipId === shipId ? player.modelId : shipId
      const trail = Array.isArray(player.trail) ? player.trail : [{ id: 1, round: saved.round, tileId: player.position, dice: null, detail: `停泊于${BOARD[player.position]?.name ?? '未知星域'}` }]
      return {
        ...player, name: hostNames[id] || player.name, shipId, modelId, trail, cores: player.cores ?? 0, nextBonus: player.nextBonus ?? 0,
        escapeBoost: player.escapeBoost ?? true, pirateWins: player.pirateWins ?? 0,
        invinciblePirate: player.invinciblePirate ?? false, tractorRound: player.tractorRound ?? 0,
        stance: player.stance ?? 'none', accomplicePenalty: player.accomplicePenalty ?? 0,
        justiceActive: player.justiceActive ?? false, justiceAnchor: player.justiceAnchor ?? null,
        disguisedAs: player.disguisedAs ?? null, lastTradeRound: player.lastTradeRound ?? 0, actionRound: player.actionRound ?? 0,
      }
    })
    this.applyPassiveDisguises(players)
    this.snapshot = {
      ...saved, players, version: this.snapshot.version + 1, paused: false, setup: null,
      mode: solo ? 'solo' : 'local', gameMode: saved.gameMode ?? 'simple', humanPlayer: solo ? 0 : (saved.humanPlayer ?? 0),
      markets: { ...initialMarkets(), ...(saved.markets ?? {}) }, interaction: null, tradeOffer: null,
      turnOrder: Array.isArray(saved.turnOrder) && saved.turnOrder.length === players.length ? saved.turnOrder : players.map((p) => p.id),
      bonusRoll: saved.bonusRoll === true, notice: null, flight: null,
      overdrive: false, galaxy: saved.galaxy ?? { ...NORMAL_GALAXY }, phase: saved.decision ? 'decision' : 'awaitRoll',
      muted: this.audio.muted, hasSave: true,
    }
    this.audio.startMusic()
    this.notify()
    return true
  }

  toTitle(): void {
    this.session += 1
    this.audio.stopMusic()
    this.snapshot = { ...this.snapshot, screen: 'title', paused: false, decision: null, setup: null }
    this.notify()
  }

  togglePause(): void {
    if (this.snapshot.screen !== 'playing') return
    this.snapshot.paused = !this.snapshot.paused
    this.audio.sfx('ui')
    this.notify()
  }

  toggleMute(): void {
    this.snapshot.muted = this.audio.toggleMute()
    this.notify()
  }

  selectTile(id: number): void {
    if (id < 0 || id >= BOARD.length) return
    this.snapshot.selectedTile = id
    this.notify()
  }

  toggleOverdrive(automated = false): void {
    const s = this.snapshot
    if (s.screen !== 'playing' || s.phase !== 'awaitRoll' || s.paused || (this.isAutomaticActor() && !automated)) return
    const player = this.currentPlayer()
    if (!s.overdrive && player.cores < 2) return
    s.overdrive = !s.overdrive
    this.audio.sfx('ui')
    this.log(s.overdrive ? `${player.name} 装载 2 枚星核，下次航程将额外前进 3 格。` : `${player.name} 取消星核超载，星核已返还。`)
    this.notify()
  }

  openInteraction(kind: InteractionKind): void {
    if (this.snapshot.phase !== 'awaitRoll' || this.snapshot.paused || this.isAutomaticActor()) return
    this.snapshot.interaction = { kind }
    this.notify()
  }

  closeInteraction(): void {
    this.snapshot.interaction = null
    this.notify()
  }

  private canUseAction(automated: boolean): boolean {
    return this.snapshot.screen === 'playing' && this.snapshot.phase === 'awaitRoll' && !this.snapshot.paused && (automated || !this.isAutomaticActor())
  }

  private currentPrice(tile: Tile): number {
    return marketPrice(tile, this.snapshot.markets)
  }

  private currentRent(tile: Tile): number {
    return marketRent(tile, this.snapshot.markets)
  }

  private currentPlayer(): Player {
    return this.snapshot.players[this.snapshot.current]
  }

  private shipOf(player: Player) {
    return SHIPS[player.shipId ?? 'escape']
  }

  private startingCredits(shipId: ShipId): number {
    if (shipId !== 'capital') return BASE_CREDITS
    const roll = this.random()
    let bonus: number
    if (roll < 0.70) bonus = 0.10 + this.random() * 0.40
    else if (roll < 0.95) bonus = 0.50 + this.random() * 0.50
    else if (roll < 0.99) bonus = 1 + this.random()
    else bonus = 2 - Math.log(Math.max(0.000001, 1 - this.random()))
    return Math.max(2200, Math.round(BASE_CREDITS * (1 + bonus)))
  }

  private bestProperty(playerId: number): Tile | null {
    return BOARD.filter((tile) => tile.type === 'property' && this.snapshot.owners[tile.id] === playerId && !this.snapshot.markets[tile.id]?.destroyed)
      .sort((a, b) => this.currentPrice(b) + (b.upgrade ?? 0) * (this.snapshot.levels[b.id] ?? 0) - this.currentPrice(a) - (a.upgrade ?? 0) * (this.snapshot.levels[a.id] ?? 0))[0] ?? null
  }

  executePlunder(targetId: number, ratio: number, automated = false): void {
    if (!this.canUseAction(automated)) return
    const pirate = this.currentPlayer()
    const target = this.snapshot.players[targetId]
    if (pirate.shipId !== 'pirate' || !target || target.id === pirate.id || target.bankrupt || target.position !== pirate.position || pirate.actionRound === this.snapshot.round) return
    const amountRatio = clamp(Math.round(ratio), 10, 50) / 100
    pirate.actionRound = this.snapshot.round
    this.snapshot.interaction = null
    if (target.shipId === 'inspector') {
      const loss = Math.round(netWorth(this.snapshot.players, this.snapshot.owners, this.snapshot.levels, pirate.id, this.snapshot.markets) * 0.5)
      pirate.credits -= loss
      this.log(`${pirate.name} 试图掠夺督查机，被罚没当前总资产的 50%（${loss} 星币）。`)
      this.setNotice('error', '掠夺督查失败', `损失 ${loss} 星币；不要试图向执法者收取保护费。`, pirate.position)
      if (pirate.credits <= 0) this.goBankrupt(pirate)
      this.notify(true)
      return
    }
    if (target.shipId === 'fuel' && target.stance === 'accomplice') {
      this.log(`${target.name} 是星际从犯，免疫${pirate.name}的掠夺。`)
      this.notify(true)
      return
    }
    if (target.shipId === 'escape' && target.escapeBoost) {
      target.escapeBoost = false
      this.log(`${target.name} 使用每局一次必定逃脱，完整避开${pirate.name}的掠夺。`)
      this.setNotice('info', '必定逃脱', `${target.name} 避开了现金与地产掠夺。`, target.position)
      this.notify(true)
      return
    }
    const cash = Math.max(0, Math.min(target.credits, Math.ceil(target.credits * amountRatio)))
    target.credits -= cash
    pirate.credits += cash
    let won = cash > 0
    let result = `掠夺 ${Math.round(amountRatio * 100)}% 现金，获得 ${cash} 星币`
    const property = this.bestProperty(target.id)
    if (property) {
      const roll = 1 + Math.floor(this.random() * 6)
      const market = this.snapshot.markets[property.id]
      if (roll === 1 || roll === 6) {
        this.snapshot.owners[property.id] = pirate.id
        market.gray = true
        won = true
        result += `；地产骰 ${roll}，夺取${property.name}`
      } else if (roll === 4) {
        this.snapshot.owners[property.id] = null
        this.snapshot.levels[property.id] = 0
        result += `；地产骰 4，${property.name}变为无主`
      } else if (roll === 5) {
        market.destroyed = true
        result += `；地产骰 5，${property.name}被毁灭，需重建`
      } else result += `；地产骰 ${roll}，地产掠夺失败`
    }
    if (won) {
      pirate.pirateWins += 1
      if (pirate.pirateWins >= 3) pirate.invinciblePirate = true
    }
    this.setNotice(won ? 'success' : 'info', won ? '掠夺成功' : '掠夺结束', `${result}。累计成功 ${pirate.pirateWins} 次。`, pirate.position)
    this.log(`${pirate.name} 对 ${target.name}：${result}。`)
    if (target.credits <= 0) this.goBankrupt(target)
    this.notify(true)
  }

  executeTractor(targetId: number, automated = false): void {
    if (!this.canUseAction(automated)) return
    const pirate = this.currentPlayer()
    const target = this.snapshot.players[targetId]
    if (pirate.shipId !== 'pirate' || !pirate.invinciblePirate || !target || target.id === pirate.id || pirate.tractorRound === this.snapshot.round) return
    const forward = (target.position + 1) % BOARD.length
    const backward = (target.position - 1 + BOARD.length) % BOARD.length
    const next = boardDistance(forward, pirate.position) <= boardDistance(backward, pirate.position) ? forward : backward
    target.position = next
    pirate.tractorRound = this.snapshot.round
    this.snapshot.interaction = null
    this.snapshot.selectedTile = next
    this.log(`无敌海盗发动牵引：${target.name} 向${pirate.name}移动一格，抵达${BOARD[next].name}。`)
    this.notify(true)
  }

  executeFuel(targetId: number, automated = false): void {
    if (!this.canUseAction(automated)) return
    const fueler = this.currentPlayer()
    const target = this.snapshot.players[targetId]
    if (fueler.shipId !== 'fuel' || !target || target.id === fueler.id || target.bankrupt || boardDistance(fueler.position, target.position) > 1 || fueler.actionRound === this.snapshot.round) return
    const highest = Math.max(...BOARD.filter((tile) => tile.type === 'property').map((tile) => this.currentPrice(tile) + (tile.upgrade ?? 0) * (this.snapshot.levels[tile.id] ?? 0)))
    let gain = highest
    if (target.shipId === 'pirate' && fueler.stance === 'none') fueler.stance = 'accomplice'
    if (target.shipId === 'inspector' && fueler.stance === 'none') {
      fueler.stance = 'justice'
      fueler.justiceActive = true
      fueler.justiceAnchor = fueler.position
    }
    if (target.shipId === 'pirate' && fueler.stance === 'accomplice') {
      fueler.accomplicePenalty = Math.min(0.9, fueler.accomplicePenalty + 0.10)
      gain = Math.round(gain * (1 - fueler.accomplicePenalty))
    }
    if (target.shipId === 'inspector' && fueler.stance === 'justice') {
      fueler.justiceActive = true
      fueler.justiceAnchor = fueler.position
    }
    fueler.credits += gain
    target.credits += highest
    fueler.actionRound = this.snapshot.round
    this.snapshot.interaction = null
    const stance = fueler.stance === 'accomplice' ? '星际从犯' : fueler.stance === 'justice' ? '正义拥护者' : '未选择立场'
    this.setNotice('success', '加油完成', `${target.name} 获得 ${highest}，你获得 ${gain}。当前立场：${stance}。`, fueler.position)
    this.log(`${fueler.name} 为${target.name}加油，双方按最高市值地产获得资产。`)
    this.notify(true)
  }

  executeEnforce(targetId: number, automated = false): void {
    if (!this.canUseAction(automated)) return
    const enforcer = this.currentPlayer()
    const target = this.snapshot.players[targetId]
    const permitted = enforcer.shipId === 'inspector' || (enforcer.shipId === 'fuel' && enforcer.justiceActive)
    if (!permitted || !target || target.shipId !== 'pirate' || enforcer.actionRound === this.snapshot.round) return
    const fine = Math.max(0, Math.round(target.credits * 0.25))
    target.credits -= fine
    enforcer.credits += fine
    let seized = 0
    for (const tile of BOARD) {
      if (this.snapshot.owners[tile.id] === target.id && this.snapshot.markets[tile.id]?.gray && this.random() < 0.65) {
        this.snapshot.owners[tile.id] = null
        this.snapshot.levels[tile.id] = 0
        this.snapshot.markets[tile.id].gray = false
        seized += 1
      }
    }
    target.invinciblePirate = false
    target.pirateWins = 0
    enforcer.actionRound = this.snapshot.round
    this.snapshot.interaction = null
    this.setNotice('success', '督查执法完成', `罚款 ${fine} 星币，查封 ${seized} 块灰色地产，无敌海盗状态已解除。`, target.position)
    this.log(`${enforcer.name} 对${target.name}执法：罚款 ${fine}，查封 ${seized} 块灰色地产。`)
    if (target.credits <= 0) this.goBankrupt(target)
    this.notify(true)
  }

  proposeTrade(side: 'buy' | 'sell', targetId: number, tileId: number, price: number): boolean {
    if (this.snapshot.gameMode !== 'random' || !this.canUseAction(false)) return false
    const from = this.currentPlayer()
    const target = this.snapshot.players[targetId]
    const tile = BOARD[tileId]
    const owner = side === 'buy' ? target : from
    if (!target || target.id === from.id || !tile || tile.type !== 'property' || this.snapshot.owners[tileId] !== owner.id || this.snapshot.markets[tileId]?.destroyed || from.lastTradeRound === this.snapshot.round) return false
    const current = this.currentPrice(tile)
    const offer = Math.round(price)
    if (offer < Math.round(current * 0.5) || offer > Math.round(current * 1.5)) return false
    const cash = side === 'buy' ? from.credits : target.credits
    if (cash < offer) return false
    from.lastTradeRound = this.snapshot.round
    this.snapshot.interaction = null
    if (this.isAutomaticActor() || (this.snapshot.mode === 'solo' && targetId !== this.snapshot.humanPlayer)) {
      const fair = side === 'buy' ? offer >= current * 0.9 : offer <= current * 1.1
      if (fair) this.settleTrade({ id: this.snapshot.version + 1, from: from.id, to: targetId, side, tileId, price: offer })
      else this.log(`${target.name} 拒绝了${from.name}的地产报价。`)
      this.notify(true)
      return true
    }
    this.snapshot.tradeOffer = { id: this.snapshot.version + 1, from: from.id, to: targetId, side, tileId, price: offer }
    this.log(`${from.name} 向${target.name}发起${side === 'buy' ? '求购' : '出售'}：${tile.name}，报价 ${offer}。`)
    this.notify(true)
    return true
  }

  respondTrade(accept: boolean): void {
    const offer = this.snapshot.tradeOffer
    if (!offer) return
    this.snapshot.tradeOffer = null
    if (accept) this.settleTrade(offer)
    else this.log(`${this.snapshot.players[offer.to].name} 拒绝了地产交易。`)
    this.notify(true)
  }

  private settleTrade(offer: TradeOffer): void {
    const buyer = this.snapshot.players[offer.side === 'buy' ? offer.from : offer.to]
    const seller = this.snapshot.players[offer.side === 'buy' ? offer.to : offer.from]
    if (buyer.credits < offer.price || this.snapshot.owners[offer.tileId] !== seller.id) return
    buyer.credits -= offer.price
    seller.credits += offer.price
    this.snapshot.owners[offer.tileId] = buyer.id
    this.setNotice('success', '地产交易完成', `${BOARD[offer.tileId].name} 以 ${offer.price} 星币成交，现归${buyer.name}。`, offer.tileId)
    this.log(`${seller.name} 将${BOARD[offer.tileId].name}出售给${buyer.name}，成交价 ${offer.price}。`)
  }

  private recordTrail(player: Player, tileId: number, detail: string, dice: [number, number] | null = null): void {
    const id = (player.trail[0]?.id ?? 0) + 1
    player.trail = [{ id, round: this.snapshot.round, tileId, dice, detail }, ...player.trail].slice(0, 30)
  }

  private updateTrail(player: Player, detail: string): void {
    if (player.trail[0]) player.trail[0].detail = detail
  }

  private async waitIfPaused(token: number): Promise<boolean> {
    while (this.snapshot.paused && token === this.session) await wait(100)
    return token === this.session && this.snapshot.screen === 'playing'
  }

  async roll(automated = false): Promise<void> {
    const s = this.snapshot
    if (s.screen !== 'playing' || s.phase !== 'awaitRoll' || s.paused || (this.isAutomaticActor() && !automated)) return
    const player = this.currentPlayer()
    this.snapshot.notice = null
    if (player.bankrupt) { await this.finishTurn(); return }
    if (player.skipTurns > 0) {
      this.snapshot.overdrive = false
      player.skipTurns -= 1
      this.log(`${player.name} 正在停泊检修，本回合无法跃迁（剩余停航 ${player.skipTurns} 回合）。`)
      this.audio.sfx('hit')
      this.notify(true)
      await this.finishTurn()
      return
    }
    const token = this.session
    this.snapshot.phase = 'rolling'
    this.notify()
    for (let i = 0; i < 7; i++) {
      this.snapshot.dice = [1 + Math.floor(this.random() * 6), 1 + Math.floor(this.random() * 6)]
      this.audio.sfx('move')
      this.notify()
      await wait(65)
      if (token !== this.session) return
    }
    let dice: [number, number] = [1 + Math.floor(this.random() * 6), 1 + Math.floor(this.random() * 6)]
    let useOverdrive = this.snapshot.overdrive
    let storyBonus = player.nextBonus
    let pirateReroll = false
    const projected = (player.position + dice[0] + dice[1] + (useOverdrive ? 3 : 0) + storyBonus) % BOARD.length
    if (this.shipOf(player).luckySix && this.snapshot.players.some((item) => item.shipId === 'pirate' && !item.bankrupt && item.position === projected)) {
      pirateReroll = true
      dice = [1 + Math.floor(this.random() * 6), 1 + Math.floor(this.random() * 6)]
      useOverdrive = false
      storyBonus = 0
      this.log(`下一落点存在海盗机，幸运机触发受限重掷：禁止使用道具、能力与六点续掷。`)
    } else player.nextBonus = 0
    this.snapshot.dice = dice
    this.snapshot.phase = 'moving'
    this.snapshot.bonusRoll = !pirateReroll && this.shipOf(player).luckySix && dice.includes(6)
    if (dice[0] === dice[1]) {
      player.cores += 1
      this.log(`${player.name} 触发双子共振，获得 1 枚量子星核。`)
    }
    if (useOverdrive) player.cores -= 2
    this.snapshot.overdrive = false
    const steps = dice[0] + dice[1] + (useOverdrive ? 3 : 0) + storyBonus
    this.log(`${player.name} 掷出 ${dice[0]} + ${dice[1]}${useOverdrive ? '，星核超载 +3' : ''}${storyBonus ? `，未来航线 +${storyBonus}` : ''}，开始跃迁。${this.snapshot.bonusRoll ? ' 幸运六点已记录，本格结算后续掷！' : ''}`)
    this.notify()
    const path = Array.from({ length: steps + 1 }, (_, index) => (player.position + index) % BOARD.length)
    this.snapshot.flight = { id: this.snapshot.version + 1, playerId: player.id, path, duration: 700 + steps * 120 }
    this.notify()
    await wait(this.snapshot.flight.duration)
    if (!await this.waitIfPaused(token)) return
    player.position = path[path.length - 1]
    if (player.justiceActive && player.justiceAnchor !== null && path.slice(1).includes(player.justiceAnchor)) {
      player.justiceActive = false
      player.justiceAnchor = null
      this.log(`${player.name} 再次经过授权格，一圈督查权限到期。`)
    }
    if (path.includes(0)) {
      player.credits += 200
      this.log(`${player.name} 经过地球母港，获得 200 星币补给。`)
      this.audio.sfx('pickup')
    }
    this.snapshot.flight = null
    this.snapshot.selectedTile = player.position
    this.notify()
    await this.resolveLanding(player, token, dice)
  }

  private payRent(player: Player, landlord: Player, tile: Tile, rent: number): void {
    if (landlord.shipId === 'fuel') {
      this.log(`${landlord.name} 是加油机，持有地产但不收取租金；${player.name} 无需支付。`)
      this.updateTrail(player, `停靠${tile.name} · 加油机地产免租`)
      this.notify()
      return
    }
    const paid = Math.min(player.credits, rent)
    player.credits -= paid
    if (!landlord.bankrupt) landlord.credits += paid
    if (landlord.shipId === 'pirate') {
      const accomplice = this.snapshot.players.find((item) => item.shipId === 'fuel' && item.stance === 'accomplice')
      if (accomplice) accomplice.credits += paid
    }
    this.updateTrail(player, `停靠${tile.name} · 支付通行费 ${paid}`)
    this.log(`${player.name} 向 ${landlord.name} 支付 ${paid} 星币通行费。`)
    this.audio.sfx('hit')
    if (player.credits <= 0) this.goBankrupt(player)
    this.notify()
  }

  private async resolveLanding(player: Player, token: number, dice: [number, number] | null = null): Promise<void> {
    if (token !== this.session) return
    const tile = BOARD[player.position]
    this.recordTrail(player, tile.id, `抵达${tile.name}`, dice)
    this.log(`${player.name} 抵达「${tile.name}」。`)
    if (tile.type === 'property') {
      const owner = this.snapshot.owners[tile.id]
      const chance = Math.min(1, this.shipOf(player).investmentChance + this.snapshot.galaxy.investmentBonus)
      if (owner === undefined || owner === null) {
        const market = this.snapshot.markets[tile.id]
        const rebuildMultiplier = market?.destroyed && player.shipId !== 'capital' ? 2 : 1
        this.snapshot.decision = {
          kind: 'buy', tileId: tile.id, title: `${market?.destroyed ? '重建' : '收购'} ${tile.name}`, chance,
          description: `当前市场价 ${this.currentPrice(tile)} 星币，动态通行费 ${this.currentRent(tile)} 星币；投资成功率 ${Math.round(chance * 100)}%。${this.shipOf(player).id === 'pirate' ? '也可尝试免费侵占，但会形成灰色地产。' : ''}${rebuildMultiplier === 2 ? '毁灭区域需双倍重建。' : ''}`,
          cost: this.currentPrice(tile) * rebuildMultiplier,
        }
        this.updateTrail(player, `抵达${tile.name} · 等待收购决策`)
        this.snapshot.phase = 'decision'
        this.audio.sfx('ui')
        this.notify(true)
        return
      }
      if (owner === player.id) {
        const level = this.snapshot.levels[tile.id] ?? 0
        if (this.snapshot.markets[tile.id]?.destroyed) {
          const rebuildCost = this.currentPrice(tile) * (player.shipId === 'capital' ? 1 : 2)
          this.snapshot.decision = {
            kind: 'upgrade', tileId: tile.id, title: `重建 ${tile.name}`, chance,
            description: `该区域已毁灭，重建后恢复为零级地产。${player.shipId === 'capital' ? '资本机可按原价重建。' : '重建费用为当前地价双倍。'}`,
            cost: rebuildCost,
          }
          this.updateTrail(player, `抵达${tile.name} · 等待重建决策`)
          this.snapshot.phase = 'decision'
          this.notify(true)
          return
        }
        if (level >= 3) {
          this.updateTrail(player, `巡视${tile.name} · 三级星港已完工`)
          this.log(`${tile.name} 已是三级星港，无需继续扩建。`)
          this.notify()
        } else {
          this.snapshot.decision = {
            kind: 'upgrade', tileId: tile.id, title: `扩建 ${tile.name}`, chance,
            description: `当前 ${level} 级空间站。投资成功率 ${Math.round(chance * 100)}%，失败不扣款；成功后通行费提高。`, cost: Math.round((tile.upgrade ?? 0) * this.snapshot.markets[tile.id].priceFactor),
          }
          this.updateTrail(player, `抵达${tile.name} · 等待扩建决策`)
          this.snapshot.phase = 'decision'
          this.notify(true)
          return
        }
      } else {
        const landlord = this.snapshot.players[owner]
        const level = this.snapshot.levels[tile.id] ?? 0
        const multiplier = [1, 2, 4, 7][level]
        const groupSet = BOARD.filter((item) => item.type === 'property' && item.group === tile.group)
          .every((item) => this.snapshot.owners[item.id] === owner)
        const rent = this.snapshot.markets[tile.id]?.destroyed ? 0 : Math.min((tile.rent ?? 0) * 2, Math.round(this.currentRent(tile) * multiplier * (groupSet ? 1.5 : 1) * this.snapshot.galaxy.rentMultiplier))
        if (player.shipId === 'escape' && rent > 0) {
          if (this.random() < 0.8) {
            this.log(`${player.name} 自动逃逸成功，避开${landlord.name}的通行费。`)
            this.updateTrail(player, `停靠${tile.name} · 自动逃租成功`)
            this.notify()
          } else if (player.escapeBoost) {
            this.snapshot.decision = {
              kind: 'escape', tileId: tile.id, title: '自动逃租失败', cost: 0, chance: 1,
              guaranteed: true, rent, landlordId: landlord.id,
              description: `可使用本局一次必定逃脱，或支付 ${rent} 星币通行费。`,
            }
            this.snapshot.phase = 'decision'
            this.notify(true)
            return
          } else this.payRent(player, landlord, tile, rent)
        } else this.payRent(player, landlord, tile, rent)
      }
    } else if (tile.type === 'event') {
      // FIX 2026-12-30：落「星际际遇」格后必须 return——drawEvent 已把 phase 置成 'decision' 并挂起剧情决策，
      // 旧代码这里少了 return，继续走到函数末尾的 finishTurn() 直接把回合结束了（phase 变 moving→awaitRoll、
      // 轮到下一位），snapshot.decision 却仍留着这条剧情 → 面板再次弹出时 phase 已不是 decision，
      // chooseStory 的第一道守卫直接 return＝「点选项没反应/卡死」，退出重进后 continueSaved 把 phase
      // 按 decision 复原成 'decision' 又能点 → 用户报的「隐藏剧情面板点了选项会卡死，出去重进才能继续」。
      this.drawEvent(player)
      return
    } else if (tile.type === 'wormhole') {
      const destinations = BOARD.filter((item) => item.type === 'property')
      const target = destinations[Math.floor(this.random() * destinations.length)]
      player.position = target.id
      this.snapshot.selectedTile = target.id
      this.updateTrail(player, `穿越虫洞 · 折叠至${target.name}`)
      this.log(`虫洞开启！${player.name} 被折叠到「${target.name}」。`)
      this.audio.sfx('explosion')
      this.notify()
      await wait(350)
      await this.resolveLanding(player, token)
      return
    } else if (tile.type === 'meteor' || tile.type === 'tax' || tile.type === 'gotoQuarantine') {
      await this.resolveHazard(player, tile)
      return
    } else if (tile.type === 'supply') {
      const supply = 140 + this.snapshot.galaxy.supplyBonus
      player.credits += supply
      player.cores += 1
      this.updateTrail(player, `深空补给 · 星币 +${supply} · 星核 +1`)
      this.log(`${player.name} 获得深空补给，星币 +${supply}、量子星核 +1。`)
      this.audio.sfx('pickup')
      this.notify()
    } else if (tile.type === 'start') {
      player.credits += 100
      this.updateTrail(player, '母港停泊 · 星币 +100')
      this.log(`${player.name} 停靠母港，额外获得 100 星币停泊奖励。`)
      this.notify()
    } else {
      this.updateTrail(player, `在${tile.name}休整`)
      this.log(`${player.name} 在「${tile.name}」短暂休整。`)
      this.notify()
    }
    await this.finishTurn()
  }

  private async resolveHazard(player: Player, tile: Tile): Promise<void> {
    const ship = this.shipOf(player)
    const hazard = tile.type as HazardType
    if (ship.id === 'escape') {
      const escaped = this.random() < ship.escapeChance
      if (escaped) {
        this.log(`${player.name} 驾驶「${ship.name}」，以 ${Math.round(ship.escapeChance * 100)}% 逃逸能力成功避开「${tile.name}」。`)
        this.audio.sfx('move')
        this.notify()
      } else if (player.escapeBoost) {
        this.snapshot.decision = {
          kind: 'escape', tileId: tile.id, title: `自动逃逸失败 · ${tile.name}`, cost: 0,
          chance: 1, hazard, guaranteed: true,
          description: '可使用本局一次必定逃脱，或按普通标准接受惩罚。',
        }
        this.updateTrail(player, `自动逃逸失败 · 等待必定逃脱决策`)
        this.snapshot.phase = 'decision'
        this.audio.sfx('ui')
        this.notify(true)
        return
      } else {
        this.log(`${player.name} 自动逃逸失败，按普通标准接受惩罚。`)
        this.applyPenalty(player, hazard, 1)
      }
      this.updateTrail(player, escaped ? `自动逃逸成功 · 避开${tile.name}` : this.snapshot.logs[0])
      await this.finishTurn()
      return
    }
    const normal = this.hazardText(hazard, 1)
    const doubled = this.hazardText(hazard, 2)
    this.snapshot.decision = {
      kind: 'escape', tileId: tile.id, title: `遭遇 ${tile.name}`, cost: 0,
      chance: ship.escapeChance, hazard,
      description: `可尝试逃逸（成功率 ${Math.round(ship.escapeChance * 100)}%），失败将承受双倍惩罚：${doubled}。直接接受则为：${normal}。`,
    }
    this.updateTrail(player, `遭遇${tile.name} · 等待逃逸决策`)
    this.snapshot.phase = 'decision'
    this.audio.sfx('ui')
    this.notify(true)
  }

  private hazardText(hazard: HazardType, multiplier: number): string {
    if (hazard === 'meteor') return `消耗 1 层护盾，或支付 ${Math.round(120 * multiplier * this.snapshot.galaxy.meteorMultiplier)} 星币维修费`
    if (hazard === 'tax') return `缴纳 ${100 * multiplier} 星币关税`
    return `返回停泊港并停航 ${multiplier} 回合`
  }

  private applyPenalty(player: Player, hazard: HazardType, multiplier: number): void {
    if (hazard === 'meteor') {
      if (player.shields > 0) {
        player.shields -= 1
        this.log(`${player.name} 消耗 1 层护盾，完整抵消本次陨石惩罚。`)
      } else {
        const repair = Math.round(120 * multiplier * this.snapshot.galaxy.meteorMultiplier)
        player.credits -= repair
        this.log(`船体受损！${player.name} 支付 ${repair} 星币维修费。`)
        if (player.credits <= 0) this.goBankrupt(player)
      }
      this.audio.sfx('explosion')
    } else if (hazard === 'tax') {
      player.credits -= 100 * multiplier
      this.log(`${player.name} 缴纳 ${100 * multiplier} 星币跨星系关税。`)
      if (player.credits <= 0) this.goBankrupt(player)
      this.audio.sfx('hit')
    } else {
      player.position = 6
      player.skipTurns = Math.max(player.skipTurns, multiplier)
      this.snapshot.selectedTile = 6
      this.log(`${player.name} 遭遇海盗，撤回停泊港并停航 ${multiplier} 回合。`)
      this.audio.sfx('lose')
    }
    this.updateTrail(player, this.snapshot.logs[0])
    this.notify()
  }

  private drawEvent(player: Player): void {
    const story = STORY_LIST[Math.floor(this.random() * STORY_LIST.length)]
    this.snapshot.decision = {
      kind: 'story', tileId: player.position, title: story.title, description: story.text,
      cost: 0, storyId: story.id,
    }
    this.snapshot.phase = 'decision'
    this.updateTrail(player, `遭遇剧情 · ${story.title}`)
    this.audio.sfx('ui')
    this.notify(true)
  }

  async chooseStory(optionId: string, automated = false): Promise<void> {
    const s = this.snapshot
    const decision = s.decision
    if (s.screen !== 'playing' || s.phase !== 'decision' || s.paused || decision?.kind !== 'story' || !decision.storyId || (this.isAutomaticActor() && !automated)) return
    const story = STORIES[decision.storyId]
    const option = story.options.find((item) => item.id === optionId)
    if (!option) return
    const player = this.currentPlayer()
    if (player.credits < (option.cost ?? 0) || player.shields < (option.shield ?? 0)) return
    s.decision = null
    player.credits -= option.cost ?? 0
    player.shields -= option.shield ?? 0
    let kind: 'success' | 'error' | 'info' = 'success'
    let title = '剧情完成'
    let text = ''
    if (story.id === 'rescue') {
      if (optionId === 'rescue') { player.credits += 300; player.shields += 1; player.cores += 1; title = '殖民船获救'; text = '乘客们平安跃迁。净获得 200 星币、1 层护盾与 1 枚星核。' }
      else { player.credits += 180; title = '货舱打捞完成'; text = '获得 180 星币，殖民船则继续漂向深空。'; kind = 'info' }
    } else if (story.id === 'relic') {
      if (optionId === 'study') {
        if (this.random() < 0.65) { player.credits += 300; player.cores += 2; title = '知识核心解密'; text = '获得 300 星币与 2 枚星核，遗迹向你开放。' }
        else { player.credits -= 120; title = '防御系统苏醒'; text = '支付 120 星币维修费，所幸成功撤离。'; kind = 'error' }
      } else { player.credits += 160; title = '遗迹拆解完成'; text = '获得 160 星币，知识核心仍沉睡在黑暗中。'; kind = 'info' }
    } else if (story.id === 'casino') {
      if (optionId === 'bet') {
        if (this.random() < 0.48) { player.credits += 360; player.cores += 1; title = '量子牌局获胜'; text = '返还押金并赢得奖金，净获得 260 星币与 1 枚星核。' }
        else { title = '牌局惜败'; text = '100 星币押金留在了牌桌上。'; kind = 'error' }
      } else { player.credits += 40; player.cores += 1; title = '情报交易完成'; text = '获得 40 星币与 1 枚星核，没有承担赌局风险。' }
    } else if (story.id === 'merchant') {
      if (optionId === 'buy') { player.shields += 2; title = '护盾装配完成'; text = '支付 140 星币，获得 2 层量子护盾。' }
      else if (optionId === 'sell') { player.credits += 180; player.cores += 1; title = '护盾交易完成'; text = '失去 1 层护盾，获得 180 星币与 1 枚星核。' }
      else { player.credits += 20; title = '礼貌离港'; text = '获得 20 星币航道数据费。'; kind = 'info' }
    } else if (story.id === 'time') {
      if (optionId === 'chart') { player.nextBonus = Math.max(player.nextBonus, 3); title = '未来航线已锁定'; text = '下次航行额外前进 3 格，无需消耗星核。' }
      else { player.credits += 180; player.cores += 1; title = '记忆交易完成'; text = '获得 180 星币与 1 枚星核。' }
    } else if (story.id === 'ghost') {
      if (optionId === 'negotiate') { player.credits += 220; player.cores += 1; title = '幽灵记录解密'; text = '净获得 140 星币与 1 枚星核。' }
      else if (this.random() < this.shipOf(player).escapeChance) { player.cores += 2; title = '摆脱幽灵舰队'; text = '逃逸成功，获得 2 枚星核。' }
      else { player.credits -= 100; title = '幽灵舰队拦截'; text = '支付 100 星币保管费，没有双倍惩罚。'; kind = 'error' }
    }
    if (player.credits <= 0) this.goBankrupt(player)
    this.setNotice(kind, title, text, decision.tileId)
    this.updateTrail(player, `${story.title} · ${text}`)
    this.log(`${player.name}：${title}。${text}`)
    this.audio.sfx(kind === 'error' ? 'lose' : 'pickup')
    this.notify(true)
    await this.finishTurn()
  }

  private goBankrupt(player: Player): void {
    if (player.bankrupt) return
    player.bankrupt = true
    player.credits = 0
    if (player.id === this.snapshot.current) this.snapshot.bonusRoll = false
    for (const tile of BOARD) {
      if (this.snapshot.owners[tile.id] === player.id) {
        this.snapshot.owners[tile.id] = null
        this.snapshot.levels[tile.id] = 0
        if (this.snapshot.markets[tile.id]) this.snapshot.markets[tile.id].gray = false
      }
    }
    this.log(`${player.name} 舰队破产，旗下星球重新开放竞标。`)
    this.audio.sfx('lose')
  }

  async invadeProperty(automated = false): Promise<void> {
    const s = this.snapshot
    const decision = s.decision
    const player = this.currentPlayer()
    if (s.phase !== 'decision' || decision?.kind !== 'buy' || player.shipId !== 'pirate' || (this.isAutomaticActor() && !automated)) return
    s.decision = null
    if (this.random() < 0.65) {
      s.owners[decision.tileId] = player.id
      s.levels[decision.tileId] = 0
      s.markets[decision.tileId].gray = true
      s.markets[decision.tileId].destroyed = false
      this.setNotice('success', '无主地产侵占成功', `${BOARD[decision.tileId].name} 未花钱取得，已标记为灰色地产。`, decision.tileId)
      this.log(`${player.name} 免费侵占${BOARD[decision.tileId].name}，形成灰色地产。`)
    } else {
      this.setNotice('error', '侵占失败', '未获得地产，也未扣除星币。', decision.tileId)
      this.log(`${player.name} 侵占${BOARD[decision.tileId].name}失败。`)
    }
    this.notify(true)
    await this.finishTurn()
  }

  async acceptDecision(automated = false): Promise<void> {
    const s = this.snapshot
    if (s.phase !== 'decision' || !s.decision || s.paused || (this.isAutomaticActor() && !automated)) return
    const decision: Decision = s.decision
    const player = this.currentPlayer()
    if (decision.guaranteed) {
      if (player.shipId !== 'escape' || !player.escapeBoost) return
      player.escapeBoost = false
      s.decision = null
      this.updateTrail(player, '使用每局一次必定逃脱')
      this.log(`${player.name} 使用必定逃脱，避开本次${decision.rent !== undefined ? '通行费' : '陷阱'}。`)
      this.audio.sfx('move')
      this.notify(true)
      await this.finishTurn()
      return
    }
    if (decision.kind === 'escape' && decision.hazard) {
      const escaped = this.random() < (decision.chance ?? 0)
      s.decision = null
      if (escaped) {
        this.updateTrail(player, '主动逃逸成功 · 避开负面格子')
        this.log(`${player.name} 逃逸成功，避开本次负面格子。`)
        this.audio.sfx('move')
      } else {
        this.log(`${player.name} 逃逸失败，接受双倍惩罚！`)
        this.applyPenalty(player, decision.hazard, 2)
      }
      this.notify(true)
      await this.finishTurn()
      return
    }

    if (player.credits < decision.cost) {
      this.setNotice('error', '资金不足', `当前星币不足以${decision.kind === 'buy' ? '收购' : '扩建'}，资产归属未改变。`, decision.tileId)
      this.log(`星币不足，无法${decision.kind === 'buy' ? '收购' : '扩建'}。`)
      this.notify()
      return
    }
    const chance = decision.chance ?? this.shipOf(player).investmentChance
    const succeeded = this.random() < chance
    s.decision = null
    if (!succeeded) {
      this.setNotice('error', decision.kind === 'buy' ? '收购失败' : '扩建失败', `${BOARD[decision.tileId].name} 投资审批未通过，未扣除星币。`, decision.tileId)
      this.updateTrail(player, '投资审批未通过 · 未扣除星币')
      this.log(`${player.name} 投资审批未通过，未扣除星币。`)
      this.audio.sfx('lose')
      this.notify(true)
      await this.finishTurn()
      return
    }
    player.credits -= decision.cost
    if (decision.kind === 'buy') {
      s.owners[decision.tileId] = player.id
      s.levels[decision.tileId] = 0
      s.markets[decision.tileId].gray = false
      s.markets[decision.tileId].destroyed = false
      this.log(`${player.name} 以 ${decision.cost} 星币收购「${BOARD[decision.tileId].name}」。`)
    } else {
      const rebuilding = s.markets[decision.tileId].destroyed
      s.levels[decision.tileId] = rebuilding ? 0 : (s.levels[decision.tileId] ?? 0) + 1
      s.markets[decision.tileId].destroyed = false
      this.log(`${player.name} 将「${BOARD[decision.tileId].name}」${rebuilding ? '重建完成' : `扩建至 ${s.levels[decision.tileId]} 级`}。`)
    }
    if (player.shipId === 'inspector') {
      const beneficiary = s.players.find((item) => item.shipId === 'fuel' && item.justiceActive) ?? player
      beneficiary.credits += decision.cost * 2
      this.log(`${beneficiary.name} 获得督查投资双倍收益 ${decision.cost * 2} 星币。`)
    }
    this.setNotice('success', decision.kind === 'buy' ? '收购成功' : '扩建成功', decision.kind === 'buy'
      ? `${BOARD[decision.tileId].name} 已登记在 ${player.name} 名下，支出 ${decision.cost} 星币。`
      : `${BOARD[decision.tileId].name} 已升至 ${s.levels[decision.tileId]} 级星港。`, decision.tileId)
    this.updateTrail(player, decision.kind === 'buy'
      ? `收购${BOARD[decision.tileId].name} · 支出 ${decision.cost}`
      : `扩建${BOARD[decision.tileId].name} · 支出 ${decision.cost}`)
    this.audio.sfx('pickup')
    this.notify(true)
    await this.finishTurn()
  }

  async declineDecision(automated = false): Promise<void> {
    const s = this.snapshot
    if (s.phase !== 'decision' || !s.decision || s.paused || (this.isAutomaticActor() && !automated)) return
    const decision = s.decision
    const player = this.currentPlayer()
    s.decision = null
    if (decision.kind === 'escape' && decision.hazard) {
      this.log(`${player.name} 放弃逃逸，接受普通惩罚。`)
      this.applyPenalty(player, decision.hazard, 1)
    } else if (decision.rent !== undefined && decision.landlordId !== undefined) {
      this.payRent(player, this.snapshot.players[decision.landlordId], BOARD[decision.tileId], decision.rent)
    } else {
      this.setNotice('info', decision.kind === 'buy' ? '放弃收购' : '放弃扩建', `${BOARD[decision.tileId].name} 的资产归属未改变，未扣除星币。`, decision.tileId)
      this.updateTrail(player, '放弃投资 · 保留星币')
      this.log(`${player.name} 放弃本次投资，保留星币。`)
    }
    this.audio.sfx('ui')
    this.notify(true)
    await this.finishTurn()
  }

  private updateMarket(): void {
    if (this.snapshot.gameMode !== 'random') return
    for (const tile of BOARD) {
      if (tile.type !== 'property') continue
      const market = this.snapshot.markets[tile.id]
      market.priceFactor = clamp(market.priceFactor * (0.95 + this.random() * 0.12), 0.70, 1.60)
      market.rentFactor = clamp(market.rentFactor * (0.94 + this.random() * 0.14), 0.60, 1.80)
    }
    this.log('银河地产市场完成一轮调价：地价 ±5%～7%，房租 ±6%～8%，均已限制上下限。')
  }

  private async finishTurn(): Promise<void> {
    const token = this.session
    this.snapshot.phase = 'moving'
    this.notify()
    await wait(450)
    if (!await this.waitIfPaused(token)) return
    const active = this.snapshot.players.filter((p) => !p.bankrupt)
    if (active.length <= 1) {
      this.snapshot.bonusRoll = false
      this.endGame(active[0]?.id ?? this.snapshot.current)
      return
    }
    const player = this.currentPlayer()
    if (this.snapshot.bonusRoll && !player.bankrupt) {
      this.snapshot.bonusRoll = false
      this.snapshot.phase = 'awaitRoll'
      if (!this.snapshot.notice) this.snapshot.selectedTile = player.position
      this.log(`${player.name} 的幸运六点生效：本格已结算完毕，现在获得一次额外掷骰！`)
      this.audio.sfx('pickup')
      this.notify(true)
      return
    }
    this.snapshot.bonusRoll = false
    const order = this.snapshot.turnOrder.length === this.snapshot.players.length
      ? this.snapshot.turnOrder : this.snapshot.players.map((p) => p.id)
    const previousIndex = Math.max(0, order.indexOf(this.snapshot.current))
    let nextIndex = previousIndex
    do { nextIndex = (nextIndex + 1) % order.length } while (this.snapshot.players[order[nextIndex]].bankrupt)
    const next = order[nextIndex]
    this.snapshot.current = next
    // FIX 2026-12-30：回合 +1 的判据从「轮到 order[0]」改成「这一圈绕回去了（nextIndex <= previousIndex）」——
    // 旧写法在三人局里若 order[0] 破产（被 do-while 跳过）就永远回不到 index 0 → round 卡死在第 1 回合，
    // 20 回合上限结算永不触发（游戏只能靠别人破产结束）
    if (nextIndex <= previousIndex) {
      this.snapshot.round += 1
      this.updateMarket()
      if (this.snapshot.round <= this.snapshot.maxRounds && this.snapshot.round % 4 === 0) {
        const event = GALAXY_EVENTS[Math.floor(this.random() * GALAXY_EVENTS.length)]
        this.snapshot.galaxy = { ...event }
        this.log(`银河局势变化：${event.name}——${event.description}`)
        this.audio.sfx('ui')
      }
    }
    if (this.snapshot.round > this.snapshot.maxRounds) {
      const richest = [...this.snapshot.players].sort((a, b) =>
        netWorth(this.snapshot.players, this.snapshot.owners, this.snapshot.levels, b.id, this.snapshot.markets)
        - netWorth(this.snapshot.players, this.snapshot.owners, this.snapshot.levels, a.id, this.snapshot.markets))[0]
      this.endGame(richest.id)
      return
    }
    this.snapshot.phase = 'awaitRoll'
    if (!this.snapshot.notice) this.snapshot.selectedTile = this.currentPlayer().position
    this.log(`轮到 ${this.currentPlayer().name}。`)
    this.notify(true)
  }

  private endGame(winner: number): void {
    this.snapshot.screen = 'gameover'
    this.snapshot.phase = 'gameover'
    this.snapshot.winner = winner
    this.snapshot.paused = false
    this.snapshot.bonusRoll = false
    storage.remove(SAVE_KEY)
    this.snapshot.hasSave = false // FIX 2026-12-30：结束即清存档标记，否则回主菜单还挂着「继续上次航程」，点了没反应
    this.audio.stopMusic()
    this.audio.sfx('win')
    this.log(`${this.snapshot.players[winner].name} 成为星际首富！`)
    this.notify()
  }

  resetStorage(): void {
    storage.remove(SAVE_KEY)
    this.snapshot.hasSave = false
    this.notify()
  }
}

export const gameStore = new StarGameStore()
