import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { Building2, CheckCircle2, ChevronRight, Coins, Dices, Flag, Focus, Gauge, HelpCircle, History, Home as HomeIcon, Info, MapPin, Pause, Play, Rocket, RotateCcw, Route, ShieldCheck, Sparkles, Volume2, VolumeX, X, XCircle } from 'lucide-react'
import confetti from 'canvas-confetti'
import { startGame, stopGame, resetCamera } from '../game/boot'
import { BOARD, GROUP_COLORS, hostFixedPlayers, marketPrice, marketRent, netWorth } from '../game/data'
import { gameStore } from '../game/store'
import { SHIPS, SHIP_MODEL_LIST, SHIP_MODELS } from '../game/ships'
import { STORIES } from '../game/stories'
import type { Decision, GameMode, GameNotice, GameSnapshot, Tile } from '../game/types'

// mochi 嵌入模式（全屏 iframe）：显示「返回小游戏」入口，通过 postMessage 让宿主关闭本页
const EMBEDDED = typeof window !== 'undefined' && window.parent !== window
function exitToHost() {
  try { window.parent.postMessage({ type: 'mochi:starmono-close' }, location.origin) } catch { /* 独立打开时忽略 */ }
}

const TYPE_NAMES: Record<string, string> = {
  start: '母港补给', property: '可投资星球', event: '随机星际事件', wormhole: '空间折叠', meteor: '船体风险', tax: '固定支出', supply: '资源补给', quarantine: '停泊休整', gotoQuarantine: '返回停泊港', rest: '安全区域',
}

function useMobileSolo(): boolean {
  const [mobile, setMobile] = useState(() => window.matchMedia('(max-width: 900px)').matches)
  useEffect(() => {
    const media = window.matchMedia('(max-width: 900px)')
    const update = () => setMobile(media.matches)
    media.addEventListener('change', update)
    return () => media.removeEventListener('change', update)
  }, [])
  return mobile
}

function Dice({ value, rolling }: { value: number; rolling: boolean }) {
  const positions: Record<number, number[]> = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] }
  return <span className={`die ${rolling ? 'rolling' : ''}`} aria-label={`骰子 ${value} 点`}>{Array.from({ length: 9 }, (_, i) => <i key={i} className={positions[value].includes(i) ? 'pip visible' : 'pip'} />)}</span>
}

const PROPERTY_PLANETS = [1, 3, 5, 7, 9, 10, 13, 15, 17, 19, 21, 23]

const ASSET_BASE = import.meta.env.BASE_URL // './'：子目录部署时资源按相对路径取

function pixelPlanet(tileId: number): string {
  const index = Math.max(0, PROPERTY_PLANETS.indexOf(tileId))
  return `${ASSET_BASE}assets/pixel-planets/planet-${String(index + 1).padStart(2, '0')}.png`
}

function PlanetImage({ tile }: { tile: Tile }) {
  if (tile.type === 'property') return <img className="planet-image pixel-planet-image" src={pixelPlanet(tile.id)} alt="" />
  if (tile.asset && tile.asset !== 'none') return <img className="planet-image" src={`${ASSET_BASE}assets/${tile.asset}.png`} alt="" />
  return <span className="tile-symbol" style={{ color: '#63e6d7' }}><Rocket size={25} /></span>
}

function AbilityCard({ title, description, status, planetId, onClick, disabled = false, actionLabel, armed = false }: {
  title: string
  description: string
  status: string
  planetId: number
  onClick?: () => void
  disabled?: boolean
  actionLabel?: string
  armed?: boolean
}) {
  const content = <>
    <span className="ability-card-top"><img src={pixelPlanet(planetId)} alt="" /><span className="ability-state"><i />{status}</span></span>
    <strong>{title}</strong>
    <p>{description}</p>
    <span className="ability-card-footer">{onClick ? disabled ? '等待可用时机' : '点击执行' : '被动能力'}{onClick && <ChevronRight size={12} />}</span>
  </>
  if (onClick) return <button type="button" className={`ability-card actionable ${armed ? 'armed' : ''}`} aria-label={actionLabel ?? title} disabled={disabled} onClick={onClick}>{content}</button>
  return <article className="ability-card">{content}</article>
}

function Rules({ onClose }: { onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => { ref.current?.focus() }, [])
  return <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose() }}>
    <div className="rules-modal" role="dialog" aria-modal="true" aria-labelledby="rules-title" tabIndex={-1} ref={ref} onKeyDown={(e) => { if (e.key === 'Escape') onClose() }}>
      <button className="icon-button close-button" onClick={onClose} aria-label="关闭规则"><X size={20} /></button>
      <span className="section-kicker">FLIGHT MANUAL</span><h2 id="rules-title">舰长，这样征服银河</h2>
      <ol className="rules-list">
        <li><Dices /><div><strong>先排序，再选船</strong><p>开局各掷一枚骰子决定选船顺序，同点加掷。按顺序选择飞船，每艘不可重复，场上最多三艘。</p></div></li>
        <li><Rocket /><div><strong>三种飞船特性</strong><p>资本机开局至少 2200 星币且投资成功率 100%；逃逸机有 80% 自动逃逸率及每局一次必定逃脱；幸运机掷出任意一个 6，本格结算后再掷一次。</p></div></li>
        <li><Sparkles /><div><strong>星核超载与资产联动</strong><p>双子骰、补给和剧情可获得量子星核，消耗 2 枚让本次航程 +3 格。收齐同组星球，通行费提高 50%。</p></div></li>
        <li><Route /><div><strong>银河局势与分支剧情</strong><p>每 4 回合可能出现影响租金、投资、陨石或补给的银河局势。星际际遇有多组随机剧情，不同选择承担不同风险与回报。</p></div></li>
        <li><Building2 /><div><strong>买星球，建星港</strong><p>普通投资成功率 85%，失败不扣款。再次停靠自己的星球可扩建，通行费最高升至基础值的 7 倍。</p></div></li>
        <li><ShieldCheck /><div><strong>逃逸与惩罚</strong><p>除「极光星舰」外都可主动逃逸，失败承受双倍惩罚。护盾可完整抵消一次陨石惩罚；「黑鹰队」失败双倍惩罚为停航两回合。</p></div></li>
        <li><Sparkles /><div><strong>小心未知星域</strong><p>虫洞随机位移，星际事件可能带来意外之财或维修账单。星币不足会破产，名下星球重新开放购买。</p></div></li>
        <li><Flag /><div><strong>成为星际首富</strong><p>最后未破产者立即获胜；若进入第 21 回合，则按现金、星球与建设总资产排名。</p></div></li>
      </ol>
      <p className="rules-note">手机端：你操作自己的舰队，其他舰长自动行动<br />桌面端：同屏轮流操作 · 空格掷骰 · 单指旋转 · 双指平移/缩放 · R 复位 · Esc 暂停</p>
      <button className="primary-button full" onClick={onClose}>明白了，出发</button>
    </div>
  </div>
}

function Title({ snapshot, onRules, mobileSolo }: { snapshot: GameSnapshot; onRules: () => void; mobileSolo: boolean }) {
  const fixedCount = hostFixedPlayers() // 宿主锁定人数：2＝单人聊天入口、3＝群聊入口
  const [count, setCount] = useState(fixedCount || snapshot.playerCount || 2)
  const [gameMode, setGameMode] = useState<GameMode>('simple')
  return <div className="title-screen">
    {EMBEDDED && <button type="button" className="embed-close" onClick={exitToHost} aria-label="返回小游戏"><X size={18} /></button>}
    <div className="title-copy">
      <div className="brand-mark"><Rocket size={22} /><span>ORBITAL GAMES / 2316</span></div>
      <p className="title-kicker">GALACTIC PROPERTY LEAGUE</p>
      <h1>星际<br /><em>大富翁</em></h1>
      <p className="title-tagline">买下银河，也向朋友收租。</p>
      <p className="title-description">驾驶飞船穿梭 24 个星域，投资星球、升级空间站，在虫洞与陨石之间成为最后的星际首富。</p>
      <div className="player-select" aria-label="选择玩家人数">
        <span>本次航程</span>
        <div>{(fixedCount ? [fixedCount] : [2, 3]).map((n) => <button key={n} className={count === n ? 'selected' : ''} onClick={() => setCount(n)}>{n} 位舰长</button>)}</div>
      </div>
      <div className="player-select mode-select" aria-label="选择玩法模式">
        <span>航行规则</span>
        <div><button className={gameMode === 'simple' ? 'selected' : ''} onClick={() => setGameMode('simple')}>自选·简单</button><button className={gameMode === 'random' ? 'selected' : ''} onClick={() => setGameMode('random')}>随机·完整</button></div>
      </div>
      <button className="primary-button launch" onClick={() => gameStore.startNew(count, mobileSolo, gameMode)}>启航 <ChevronRight size={21} /></button>
      {snapshot.hasSave && <button className="secondary-button full" onClick={() => gameStore.continueSaved(mobileSolo ? true : undefined)}><History size={18} /> 继续上次航程</button>}
      <button className="text-button" onClick={onRules}><HelpCircle size={17} /> 查看航行规则</button>
    </div>
    <div className="title-tip"><span></span> 拖动星图，提前看看你的银河</div>
  </div>
}

function Setup({ snapshot }: { snapshot: GameSnapshot }) {
  const setup = snapshot.setup
  if (!setup) return null
  const selecting = setup.stage === 'ships'
  const selectorId = selecting ? setup.order[setup.shipCursor] : setup.roller
  const selector = snapshot.players[selectorId]
  const automatic = snapshot.mode === 'solo' && selectorId !== snapshot.humanPlayer
  return <div className="setup-screen">
    <section className="setup-panel" aria-labelledby="setup-title">
      <div className="setup-heading">
        <div><span className="section-kicker">FLEET ASSIGNMENT / 01</span><h1 id="setup-title">{selecting ? '选择你的星际座驾' : '掷骰决定选船顺序'}</h1></div>
        <button className="text-button" onClick={() => gameStore.toTitle()}><X size={17} /> 返回主菜单</button>
      </div>
      <div className="setup-order" aria-label="选船顺序">
        {snapshot.players.map((player) => {
          const rank = setup.order.indexOf(player.id)
          const roll = setup.rolls[player.id]
          return <div key={player.id} className={`${selecting && selectorId === player.id ? 'current' : ''} ${rank >= 0 ? 'ranked' : ''}`} style={{ '--player': player.color } as React.CSSProperties}>
            <span className="order-avatar"><Rocket size={17} /></span>
            <div><strong>{player.name}</strong><small>{rank >= 0 ? `第 ${rank + 1} 顺位` : roll !== undefined ? `${roll} 点` : setup.rolling ? '投掷中…' : '等待投骰'}</small></div>
            {rank >= 0 && <b>#{rank + 1}</b>}
          </div>
        })}
      </div>

      {!selecting ? <div className="order-roll-zone">
        <div className="setup-dice">
          {setup.candidates.map((id) => {
            const dp = snapshot.players[id]
            return <div key={id} className="setup-die-cell" style={{ '--player': dp.color } as React.CSSProperties}>
              <Dice value={setup.rolls[id] ?? 1} rolling={setup.rolling} />
              <span className="setup-die-name">{dp.name}</span>
            </div>
          })}
        </div>
        <div className="order-roll-copy"><span className="section-kicker">TIE-BREAK PROTOCOL</span><h2>{setup.rolling ? '骰子旋转中…' : setup.tieRound > 1 ? '同点加掷' : '一起投骰'}</h2><p>每人各掷一枚，一次比大小从高到低排定选船顺序；同点只由同点舰长加掷分先后。</p></div>
        <button className="primary-button" disabled={setup.rolling} onClick={() => void gameStore.rollSetup()}><Dices size={21} />{setup.rolling ? '骰子旋转中…' : setup.tieRound > 1 ? '一起加掷' : '一起投骰'}<span>{setup.rolling ? '' : 'SPACE'}</span></button>
      </div> : <div className="ship-select-zone">
        <p className="ship-select-lead">{automatic ? <><strong>{selector.name}</strong> 正在选择飞船，请稍候。</> : <><strong>{selector.name}</strong>，请选择飞船。{snapshot.gameMode === 'random' ? '六种机体共享三种属性，同属性只能上场一款，本次航程最多三艘。' : '三种机体各有所长，每种只能上场一款。'}</>}</p>
        <div className="ship-choice-grid">{SHIP_MODEL_LIST.filter((model) => snapshot.gameMode === 'random' || (model.id === model.shipId && ['capital', 'escape', 'lucky'].includes(model.shipId)) /* 自选·简单只列基础三机：capital/escape/lucky 的本体，不带重装/侦察变体，也不含海盗/补给/督查 */).map((model) => {
          const ship = SHIPS[model.shipId]
          const owner = snapshot.players.find((player) => player.shipId === model.shipId)
          return <button key={model.id} className={`ship-choice ${owner ? 'taken' : ''}`} disabled={!!owner || automatic} onClick={() => gameStore.chooseShip(model.id)}>
            <span className={`ship-icon ${model.shipId}`}>{model.shipId === 'capital' ? <Coins size={27} /> : model.shipId === 'escape' ? <ShieldCheck size={27} /> : <Sparkles size={27} />}</span>
            <span className="ship-callsign">{ship.callsign} / {model.design}</span>
            <strong>{model.name}</strong>
            <span className="ship-description">{ship.description}</span>
            <span className="ship-metrics"><i>{ship.id === 'capital' ? '开局 ≥¤2200' : `资金 ¤${1500 + ship.startingBonus}`}</i><i>投资 {Math.round(ship.investmentChance * 100)}%</i><i>逃逸 {Math.round(ship.escapeChance * 100)}%</i></span>
            <span className="ship-pick">{owner ? `${owner.name} 已选择同属性飞船` : automatic ? '等待选择' : '选择此飞船'}<ChevronRight size={16} /></span>
          </button>
        })}</div>
        <p className="setup-rule-note">除「极光星舰」外都可主动逃逸，失败承受双倍惩罚；「极光星舰」自动尝试，失败仅受普通惩罚。「达摩之轮」掷出任意一个 6，本格结算后再掷一次。</p>
      </div>}
      <div className="setup-log" aria-live="polite"><History size={15} /><span>{snapshot.logs[0]}</span></div>
    </section>
  </div>
}

function PlayerCard({ player, snapshot, isUser = false }: { player: GameSnapshot['players'][number]; snapshot: GameSnapshot; isUser?: boolean }) {
  const active = snapshot.current === player.id && snapshot.screen === 'playing'
  const owned = BOARD.filter((tile) => snapshot.owners[tile.id] === player.id).length
  const ship = SHIPS[player.shipId ?? 'escape']
  return <div className={`player-card ${active ? 'active' : ''} ${player.bankrupt ? 'bankrupt' : ''}`} style={{ '--player': player.color } as React.CSSProperties}>
    <div className="player-avatar"><Rocket size={20} /></div>
    <div className="player-info"><strong>{player.name}{isUser ? <span>你</span> : active && <span>行动中</span>}</strong><small>{player.bankrupt ? '舰队破产' : `${ship.short} · ${owned} 星球 · 资产 ${netWorth(snapshot.players, snapshot.owners, snapshot.levels, player.id, snapshot.markets)}`}</small></div>
    <div className="player-money"><strong>¤ {player.credits}</strong><small><ShieldCheck size={12} /> {player.shields}</small></div>
  </div>
}

function NoticeToast({ notice }: { notice: GameNotice }) {
  const [visible, setVisible] = useState(true)
  useEffect(() => {
    setVisible(true)
    const timer = window.setTimeout(() => setVisible(false), 5000)
    return () => window.clearTimeout(timer)
  }, [notice.id])
  if (!visible) return null
  return <div className={`acquisition-toast ${notice.kind}`} role={notice.kind === 'error' ? 'alert' : 'status'}>
    <span className="toast-icon">{notice.kind === 'success' ? <CheckCircle2 size={23} /> : notice.kind === 'error' ? <XCircle size={23} /> : <Info size={23} />}</span>
    <div><strong>{notice.title}</strong><p>{notice.text}</p><span>星域详情已同步更新</span></div>
    <button onClick={() => setVisible(false)} aria-label="关闭资产提示"><X size={16} /></button>
  </div>
}

type ConsoleTab = 'ship' | 'tile' | 'history'

function FleetConsole({ snapshot, visiblePlayers, selectedId, onSelect, tab, onTab }: {
  snapshot: GameSnapshot
  visiblePlayers: GameSnapshot['players']
  selectedId: number
  onSelect: (id: number) => void
  tab: ConsoleTab
  onTab: (tab: ConsoleTab) => void
}) {
  const player = snapshot.players[selectedId] ?? snapshot.players[snapshot.current]
  const ship = SHIPS[player.shipId ?? 'escape']
  const model = SHIP_MODELS[player.modelId ?? player.shipId ?? 'escape']
  const tile = BOARD[snapshot.selectedTile]
  const owner = snapshot.owners[tile.id]
  const ownerPlayer = owner !== undefined && owner !== null ? snapshot.players[owner] : null
  const owned = BOARD.filter((item) => snapshot.owners[item.id] === player.id).length
  const groupLinked = ownerPlayer && tile.group && BOARD.filter((item) => item.type === 'property' && item.group === tile.group)
    .every((item) => snapshot.owners[item.id] === ownerPlayer.id)
  const portfolio = BOARD.filter((item) => item.type === 'property' && snapshot.owners[item.id] === player.id)
  const portfolioValue = portfolio.reduce((sum, item) => snapshot.markets[item.id]?.destroyed ? sum : sum + marketPrice(item, snapshot.markets) + (item.upgrade ?? 0) * (snapshot.levels[item.id] ?? 0), 0)
  const status = player.bankrupt ? '舰队破产' : player.skipTurns > 0 ? `停航 ${player.skipTurns} 回合` : player.id === snapshot.current ? '当前行动中' : '跃迁待命'
  const latest = player.trail[0]
  const humanControl = snapshot.mode !== 'solo' || player.id === snapshot.humanPlayer
  const canRoll = player.id === snapshot.current && humanControl && snapshot.phase === 'awaitRoll' && !snapshot.paused
  const canSpecial = canRoll && player.actionRound !== snapshot.round
  const canTrade = canRoll && snapshot.gameMode === 'random' && player.lastTradeRound !== snapshot.round
  const grayCount = portfolio.filter((item) => snapshot.markets[item.id]?.gray).length
  return <section className={`fleet-console ${visiblePlayers.length === 1 ? 'single' : ''}`} style={{ '--player': player.color } as React.CSSProperties} aria-label={`${player.name}飞船控制台`}>
    {/* 2026-12-21：只有一位可查看的飞船（手机单人视角）时不再出这条「我的飞船」横栏——
        下面已有一条「能力 / 地产资产 / 足迹」横栏，两条叠着信息冗余；多人同屏才需要选看哪艘 */}
    {visiblePlayers.length > 1 && <div className="fleet-selector" role="group" aria-label="选择要查看的飞船">
      {visiblePlayers.map((item) => <button key={item.id} className={item.id === player.id ? 'selected' : ''} style={{ '--player': item.color } as React.CSSProperties} onClick={() => onSelect(item.id)} aria-label={`查看${item.name}状态`} aria-pressed={item.id === player.id}>
        <Rocket size={14} /><span>{item.name}</span>{item.id === snapshot.current && <i title="当前行动" />}
      </button>)}
    </div>}
    <div className="console-tabs" role="tablist" aria-label="飞船控制台栏目">
      <button role="tab" aria-selected={tab === 'ship'} className={tab === 'ship' ? 'selected' : ''} onClick={() => onTab('ship')}><Gauge size={14} />能力</button>
      <button role="tab" aria-selected={tab === 'tile'} className={tab === 'tile' ? 'selected' : ''} onClick={() => onTab('tile')}><Building2 size={14} />地产资产 <span>{owned}</span></button>
      <button role="tab" aria-selected={tab === 'history'} className={tab === 'history' ? 'selected' : ''} onClick={() => onTab('history')}><Route size={14} />足迹 <span>{player.trail.length}</span></button>
    </div>

    {tab === 'ship' && <div className="ship-dashboard" role="tabpanel">
      <div className="ship-status-head"><span className="ship-emblem"><Rocket size={21} /></span><div><span>{ship.callsign}</span><strong>{model.name}</strong><small>{player.name} · {status}</small></div><i className={player.bankrupt ? 'offline' : ''} /></div>
      <div className="ship-vitals"><div><span>星币</span><strong>¤ {player.credits}</strong></div><div><span>总资产</span><strong>¤ {netWorth(snapshot.players, snapshot.owners, snapshot.levels, player.id, snapshot.markets)}</strong></div><div><span>量子护盾</span><strong>{player.shields} 层</strong></div><div><span>星球资产</span><strong>{owned} 颗</strong></div></div>
      <div className="current-coordinate"><MapPin size={13} /><span>当前位置</span><strong>{BOARD[player.position].name}</strong></div>
      <div className="ability-grid" aria-label={`${model.name}能力卡片`}>
        {ship.id === 'capital' && <AbilityCard title="原价重建" planetId={7} status="资产修复" description="名下毁灭地产可按原始价格重建。" />}
        {ship.id === 'escape' && <AbilityCard title="必定逃脱" planetId={6} status={player.escapeBoost ? '本局可用' : '已使用'} description="完全避开陷阱、租金或海盗掠夺，每局一次。" />}
        {ship.id === 'lucky' && <AbilityCard title="幸运续掷" planetId={8} status="六点触发" description="六点结算后续掷；海盗落点可受限重掷。" />}
        {ship.id === 'pirate' && <AbilityCard title="掠夺" planetId={9} status={`已征服 ${player.pirateWins} 次`} description="掠夺同格飞船现金与地产，三次成功激活无敌。" onClick={() => gameStore.openInteraction('plunder')} disabled={!canSpecial} />}
        {ship.id === 'pirate' && player.invinciblePirate && <AbilityCard title="无敌牵引" planetId={10} status="无敌海盗" description="牵引任意飞船向你移动一格，不触发落点事件。" onClick={() => gameStore.openInteraction('tractor')} disabled={!canRoll || player.tractorRound === snapshot.round} />}
        {ship.id === 'fuel' && <AbilityCard title="加油" planetId={1} status={player.stance === 'none' ? '立场未锁定' : player.stance === 'accomplice' ? '星际从犯' : '正义拥护者'} description="为同格或相邻飞船补给，自身地产持有但免租。" onClick={() => gameStore.openInteraction('fuel')} disabled={!canSpecial} />}
        {(ship.id === 'inspector' || (ship.id === 'fuel' && player.justiceActive)) && <AbilityCard title="督查执法" planetId={6} status={ship.id === 'fuel' ? '临时授权' : '主动能力'} description="罚款海盗并概率查封灰色地产，解除无敌状态。" onClick={() => gameStore.openInteraction('enforce')} disabled={!canSpecial} />}
        {ship.id === 'inspector' && <AbilityCard title="永久伪装" planetId={3} status={player.disguisedAs ? `${SHIPS[player.disguisedAs].short}·不会识破` : '上场自动伪装'} description="上场即伪装成缺席机型，仅改变外观；不消耗行动，真实督查能力不变。" />}
        <AbilityCard title="星际投资" planetId={5} status={`${Math.round(ship.investmentChance * 100)}%`} description={ship.id === 'capital' ? '收购与扩建必定成功，资金随机加成。' : ship.id === 'inspector' ? '投资成功收益双倍，扩张商业版图。' : '收购或扩建星球，失败不扣除星币。'} />
        <AbilityCard title="紧急逃逸" planetId={2} status={`${Math.round(ship.escapeChance * 100)}%`} description={ship.id === 'escape' ? '自动尝试逃逸，失败仅承受普通惩罚。' : '主动规避负面格子，失败承受双倍惩罚。'} />
        {snapshot.gameMode === 'random' && <AbilityCard title="地产交易" planetId={11} status={player.lastTradeRound === snapshot.round ? '本回合已报价' : '市场开放'} description="向其他玩家定向求购或出售名下地产。" onClick={() => gameStore.openInteraction('trade')} disabled={!canTrade} />}
        <AbilityCard title="星核超载 +3 格" planetId={12} status={snapshot.overdrive && canRoll ? '已装载' : `${player.cores} / 2 星核`} description={player.nextBonus > 0 ? `下次航程额外 +${player.nextBonus} 格；超载可再增加 3 格。` : '消耗 2 枚量子星核，本次航程额外前进 3 格。'} onClick={() => gameStore.toggleOverdrive()} disabled={!canRoll || (!snapshot.overdrive && player.cores < 2)} armed={snapshot.overdrive && canRoll} actionLabel="星核超载 +3 格" />
      </div>
      {latest && <button className="latest-footprint" onClick={() => onTab('history')}><Route size={13} /><span>最近足迹 · {latest.detail}</span><ChevronRight size={13} /></button>}
    </div>}

    {tab === 'tile' && <div className="tile-panel" role="tabpanel">
      <div className="tile-inspector">
        <div className="tile-visual"><PlanetImage tile={tile} /></div>
        <div className="tile-copy"><span className="section-kicker">{TYPE_NAMES[tile.type]}</span><h2>{tile.name}</h2>
          {tile.type === 'property' ? <><div className="tile-stats"><span>{snapshot.gameMode === 'random' ? '当前地价' : '地价'} ¤{marketPrice(tile, snapshot.markets)}</span><span>基础通行费 ¤{marketRent(tile, snapshot.markets)}</span><span>星港 {snapshot.levels[tile.id] ?? 0} 级</span>{snapshot.markets[tile.id]?.gray && <span className="gray-stat">灰色地产</span>}{snapshot.markets[tile.id]?.destroyed && <span className="destroyed-stat">已毁灭 · 待重建</span>}{groupLinked && <span className="linked-stat">星系联动 ×1.5</span>}{snapshot.galaxy.rentMultiplier !== 1 && <span>{snapshot.galaxy.name} ×{snapshot.galaxy.rentMultiplier}</span>}</div>
            <div className={`asset-registration ${ownerPlayer ? 'acquired' : 'unowned'}`}>
              {ownerPlayer ? <CheckCircle2 size={14} /> : <MapPin size={14} />}
              <div><strong>{ownerPlayer ? '已收购 · 资产已登记' : '尚未收购 · 可投资'}</strong><span>{ownerPlayer ? `${ownerPlayer.name} · ${SHIPS[ownerPlayer.shipId ?? 'escape'].short} · ${snapshot.levels[tile.id] ?? 0} 级星港${ownerPlayer.shipId === 'fuel' ? ' · 持有但免租' : ''}` : '当前无持有人，成功收购后将在这里显示你的资产。'}</span></div>
            </div>
            {snapshot.notice?.tileId === tile.id && (snapshot.mode !== 'solo' || snapshot.notice.playerId === snapshot.humanPlayer) && <div className={`tile-result ${snapshot.notice.kind}`}>{snapshot.notice.title} · {snapshot.notice.text}</div>}
          </> : <p>{tile.type === 'event' ? '未知事件，可能有意外的收获。' : tile.type === 'wormhole' ? '下一站，交给曲率引擎。' : '探索星域，经营你的舰队资产。'}</p>}
        </div>
      </div>
      <section className="asset-portfolio" aria-label={`${player.name}名下全部资产`}>
        <div className="asset-portfolio-heading">
          <div><Building2 size={14} /><span><strong>{player.name}</strong> · 名下全部资产</span></div>
          <span>{portfolio.length} 颗星球</span>
        </div>
        <div className="asset-portfolio-total"><span>组合估值{grayCount > 0 && <em> · {grayCount} 块灰色地产</em>}</span><strong>¤ {portfolioValue}</strong></div>
        {portfolio.length > 0 ? <div className="asset-portfolio-list">{portfolio.map((item) => {
          const level = snapshot.levels[item.id] ?? 0
          const groupSet = BOARD.filter((groupItem) => groupItem.type === 'property' && groupItem.group === item.group)
            .every((groupItem) => snapshot.owners[groupItem.id] === player.id)
          const gray = snapshot.markets[item.id]?.gray ?? false
          const destroyed = snapshot.markets[item.id]?.destroyed ?? false
          const rent = destroyed || player.shipId === 'fuel' ? 0 : Math.min((item.rent ?? 0) * 2, Math.round(marketRent(item, snapshot.markets) * [1, 2, 4, 7][level] * (groupSet ? 1.5 : 1) * snapshot.galaxy.rentMultiplier))
          const value = destroyed ? 0 : marketPrice(item, snapshot.markets) + (item.upgrade ?? 0) * level
          return <button key={item.id} className={`property-card ${gray ? 'gray' : ''} ${destroyed ? 'destroyed' : ''} ${item.id === tile.id ? 'selected' : ''}`} style={{ '--group': GROUP_COLORS[item.group!] } as React.CSSProperties} onClick={() => gameStore.selectTile(item.id)} aria-label={`查看${item.name}资产详情`} aria-pressed={item.id === tile.id}>
            <span className="property-card-top"><img src={pixelPlanet(item.id)} alt="" /><span className="property-state">{destroyed ? '已毁灭' : gray ? '灰色地产' : groupSet ? '星系联动' : `${level} 级星港`}</span></span>
            <strong className="property-name">{item.name}</strong>
            <small className="property-group">{item.group}星域 · {item.short}</small>
            <span className="property-card-metrics"><span>资产估值<strong>¤ {value}</strong></span><span>{destroyed ? '等待重建' : player.shipId === 'fuel' ? '免租持有' : '当前通行费'}<strong>{destroyed ? '—' : player.shipId === 'fuel' ? '¤ 0' : `¤ ${rent}`}</strong></span></span>
            <span className="property-card-footer">查看星域<ChevronRight size={12} /></span>
          </button>
        })}</div> : <div className="asset-portfolio-empty"><MapPin size={18} /><div><strong>尚未持有星球资产</strong><span>成功收购后，这里会完整列出 {player.name} 的所有星球。</span></div></div>}
      </section>
    </div>}

    {tab === 'history' && <div className="history-panel" role="tabpanel">
      <div className="history-summary"><Route size={14} /><span>{player.name} 的航行记录</span><strong>{player.trail.length} 站</strong></div>
      <div className="history-trail">{player.trail.map((entry, index) => <button key={entry.id} onClick={() => { gameStore.selectTile(entry.tileId); onTab('tile') }}>
        <span className="trail-node">{index === 0 ? <MapPin size={12} /> : <i />}</span>
        <span className="trail-copy"><strong>{BOARD[entry.tileId]?.name ?? '未知星域'}</strong><small>{entry.detail}</small><em>第 {entry.round} 回合{entry.dice ? ` · ${entry.dice[0]} + ${entry.dice[1]} 点` : ' · 系统记录'}</em></span>
        <ChevronRight size={13} />
      </button>)}</div>
    </div>}
  </section>
}

function StoryDecision({ decision, snapshot }: { decision: Decision; snapshot: GameSnapshot }) {
  const story = decision.storyId ? STORIES[decision.storyId] : null
  const player = snapshot.players[snapshot.current]
  const [feedback, setFeedback] = useState('')
  if (!story) return null
  return <>
    <span className="section-kicker">{story.signal}</span><h2 id="decision-title">{story.title}</h2>
    <div className="story-signal"><Sparkles size={17} /><span>深空偶发剧情 · 你的选择会写入航行足迹</span></div>
    <p>{story.text}</p>
    <div className="story-options">{story.options.map((option) => {
      const creditsShort = Math.max(0, (option.cost ?? 0) - player.credits)
      const shieldsShort = Math.max(0, (option.shield ?? 0) - player.shields)
      const unavailable = creditsShort > 0 || shieldsShort > 0
      return <button key={option.id} aria-disabled={unavailable} onClick={() => {
        if (creditsShort > 0) setFeedback(`还差 ${creditsShort} 星币，无法选择「${option.label}」。可以选择其他免费选项。`)
        else if (shieldsShort > 0) setFeedback(`还差 ${shieldsShort} 层量子护盾，无法选择「${option.label}」。可以选择其他选项。`)
        else { setFeedback(''); void gameStore.chooseStory(option.id) }
      }}>
        <span className="story-option-icon">{option.cost ? <Coins size={18} /> : option.shield ? <ShieldCheck size={18} /> : <Rocket size={18} />}</span>
        <span><strong>{option.label}{option.cost ? ` · ¤${option.cost}` : ''}</strong><small>{option.description}</small>{unavailable && <em>{creditsShort > 0 ? `星币不足 · 还差 ${creditsShort}` : `护盾不足 · 还差 ${shieldsShort}`}（点击查看）</em>}</span>
        <ChevronRight size={17} />
      </button>
    })}</div>
    {feedback && <div className="story-feedback" role="alert"><Info size={14} /><span>{feedback}</span></div>}
    <div className="story-player-status"><span>{player.name}</span><span>¤ {player.credits}</span><span>护盾 {player.shields}</span><span>星核 {player.cores}</span></div>
  </>
}

function InteractionDialog({ snapshot }: { snapshot: GameSnapshot }) {
  const interaction = snapshot.interaction
  const player = snapshot.players[snapshot.current]
  const [ratio, setRatio] = useState(30)
  const [side, setSide] = useState<'buy' | 'sell'>('buy')
  const others = snapshot.players.filter((item) => item.id !== player.id && !item.bankrupt)
  const [targetId, setTargetId] = useState(others[0]?.id ?? 0)
  const [tileId, setTileId] = useState(0)
  const [price, setPrice] = useState(0)
  if (!interaction) return null
  const close = () => gameStore.closeInteraction()
  const title = { plunder: '掠夺同格飞船', tractor: '无敌海盗 · 牵引', fuel: '星际加油', enforce: '督查执法', trade: '定向地产交易' }[interaction.kind]
  const tradeTiles = BOARD.filter((tile) => tile.type === 'property' && snapshot.owners[tile.id] === (side === 'buy' ? targetId : player.id) && !snapshot.markets[tile.id]?.destroyed)
  const selectedTradeTile = tradeTiles.find((tile) => tile.id === tileId) ?? tradeTiles[0]
  const targetButtons = (targets: GameSnapshot['players'], action: (id: number) => void) => <div className="story-options">{targets.length ? targets.map((target) => <button key={target.id} onClick={() => action(target.id)}><span className="story-option-icon"><Rocket size={18} /></span><span><strong>{target.name} · {SHIPS[target.shipId ?? 'escape'].short}</strong><small>{BOARD[target.position].name} · 现金 ¤{target.credits} · 星球 {BOARD.filter((tile) => snapshot.owners[tile.id] === target.id).length}</small></span><ChevronRight size={17} /></button>) : <p className="interaction-empty">当前没有符合条件的目标。</p>}</div>
  return <div className="modal-backdrop decision-backdrop interaction-backdrop"><div className="decision-modal interaction-modal" role="dialog" aria-modal="true" aria-labelledby="interaction-title">
    <button className="icon-button close-button" onClick={close} aria-label="关闭行动"><X size={18} /></button>
    <span className="section-kicker">FLEET ACTION</span><h2 id="interaction-title">{title}</h2>
    {interaction.kind === 'plunder' && <>
      <p>选择同格目标与现金掠夺比例。若目标是督查机，将损失当前总资产的 50%；逃逸机可消耗必定逃脱。</p>
      <label className="ratio-control"><span>现金掠夺比例 <strong>{ratio}%</strong></span><input aria-label="掠夺比例" type="range" min="10" max="50" step="10" value={ratio} onChange={(event) => setRatio(Number(event.target.value))} /></label>
      {targetButtons(others.filter((target) => target.position === player.position), (id) => gameStore.executePlunder(id, ratio))}
    </>}
    {interaction.kind === 'tractor' && <><p>令任意一艘飞船沿最短航线向你移动一格。每回合可使用一次，不触发落点事件。</p>{targetButtons(others, (id) => gameStore.executeTractor(id))}</>}
    {interaction.kind === 'fuel' && <><p>双方获得当前最高市值地产对应的资产。第一次给海盗机或督查机加油时，将锁定本局唯一立场。</p>{targetButtons(others.filter((target) => Math.min((target.position - player.position + 24) % 24, (player.position - target.position + 24) % 24) <= 1), (id) => gameStore.executeFuel(id))}</>}
    {interaction.kind === 'enforce' && <><p>罚款海盗机当前现金的 25%，并有 65% 概率查封其每一块灰色地产，同时解除无敌海盗。</p>{targetButtons(others.filter((target) => target.shipId === 'pirate'), (id) => gameStore.executeEnforce(id))}</>}
    {interaction.kind === 'trade' && <div className="trade-form">
      <div className="trade-side"><button className={side === 'buy' ? 'selected' : ''} onClick={() => { setSide('buy'); setTileId(0) }}>定向求购</button><button className={side === 'sell' ? 'selected' : ''} onClick={() => { setSide('sell'); setTileId(0) }}>定向出售</button></div>
      <label>交易对象<select value={targetId} onChange={(event) => { setTargetId(Number(event.target.value)); setTileId(0) }}>{others.map((target) => <option key={target.id} value={target.id}>{target.name}</option>)}</select></label>
      <label>选择地产<select value={selectedTradeTile?.id ?? 0} onChange={(event) => { const id = Number(event.target.value); setTileId(id); setPrice(marketPrice(BOARD[id], snapshot.markets)) }}>{tradeTiles.map((tile) => <option key={tile.id} value={tile.id}>{tile.name} · 市值 ¤{marketPrice(tile, snapshot.markets)}</option>)}</select></label>
      {selectedTradeTile ? <><label>报价（¤{Math.round(marketPrice(selectedTradeTile, snapshot.markets) * 0.5)}～¤{Math.round(marketPrice(selectedTradeTile, snapshot.markets) * 1.5)}）<input type="number" value={price || marketPrice(selectedTradeTile, snapshot.markets)} onChange={(event) => setPrice(Number(event.target.value))} /></label><button className="primary-button full" onClick={() => { gameStore.proposeTrade(side, targetId, selectedTradeTile.id, price || marketPrice(selectedTradeTile, snapshot.markets)); }}>发送报价</button></> : <p className="interaction-empty">{side === 'buy' ? '对方暂无可交易地产。' : '你暂无可出售地产。'}</p>}
    </div>}
  </div></div>
}

function TradeOfferDialog({ snapshot }: { snapshot: GameSnapshot }) {
  const offer = snapshot.tradeOffer
  if (!offer) return null
  const from = snapshot.players[offer.from]
  const target = snapshot.players[offer.to]
  return <div className="modal-backdrop"><div className="decision-modal" role="dialog" aria-modal="true"><span className="section-kicker">PROPERTY OFFER</span><h2>等待{target.name}回应</h2><p>{from.name} 向你{offer.side === 'buy' ? '求购' : '出售'}「{BOARD[offer.tileId].name}」，报价 {offer.price} 星币。接受后现金与地产归属立即交换。</p><button className="primary-button full" onClick={() => gameStore.respondTrade(true)}>接受交易</button><button className="secondary-button full" onClick={() => gameStore.respondTrade(false)}>拒绝报价</button></div></div>
}

function GameHUD({ snapshot, onRules }: { snapshot: GameSnapshot; onRules: () => void }) {
  const current = snapshot.players[snapshot.current]
  const solo = snapshot.mode === 'solo'
  const humanTurn = !solo || snapshot.current === snapshot.humanPlayer
  const visiblePlayers = solo ? snapshot.players.filter((player) => player.id === snapshot.humanPlayer) : snapshot.players
  const canRoll = snapshot.phase === 'awaitRoll' && !snapshot.paused && humanTurn
  const [selectedPlayerId, setSelectedPlayerId] = useState(solo ? snapshot.humanPlayer : snapshot.current)
  const [consoleTab, setConsoleTab] = useState<ConsoleTab>('ship')
  useEffect(() => { setSelectedPlayerId(solo ? snapshot.humanPlayer : snapshot.current) }, [snapshot.current, snapshot.humanPlayer, solo])
  useEffect(() => { if (snapshot.notice && (!solo || snapshot.notice.playerId === snapshot.humanPlayer)) setConsoleTab('tile') }, [snapshot.notice?.id, snapshot.humanPlayer, solo])
  return <>
    <header className="game-topbar">
      <div className="mini-brand"><Rocket size={19} /><strong>星际大富翁</strong><span>STAROPOLY</span></div>
      <div className="round-status"><div className="round-chip">第 {Math.min(snapshot.round, snapshot.maxRounds)} / {snapshot.maxRounds} 回合</div><div className={`galaxy-chip ${snapshot.galaxy.id !== 'normal' ? 'active' : ''}`} title={snapshot.galaxy.description}><Sparkles size={12} /><span>{snapshot.galaxy.name}</span></div></div>
      <div className="top-actions">
        <button className="camera-reset" onClick={resetCamera} aria-label="视角复位"><Focus size={18} /><span>视角复位</span></button>
        <button className="icon-button" onClick={onRules} aria-label="游戏说明"><HelpCircle size={19} /></button>
        <button className="icon-button" onClick={() => gameStore.toggleMute()} aria-label={snapshot.muted ? '开启声音' : '静音'}>{snapshot.muted ? <VolumeX size={19} /> : <Volume2 size={19} />}</button>
        <button className="icon-button" onClick={() => gameStore.togglePause()} aria-label="暂停游戏"><Pause size={19} /></button>
        {EMBEDDED && <button className="icon-button embed-close-inline" onClick={exitToHost} aria-label="返回小游戏"><X size={19} /></button>}
      </div>
    </header>

    <aside className="command-panel">
      <div className="console-scroll">
        {/* 2026-12-21：只有一位可查看的飞船（手机单人视角）时不出玩家卡横栏——下面控制台已把星币/总资产/护盾/星球资产列全，重复占位；多人同屏才显示 */}
        {visiblePlayers.length > 1 && <div className="player-list">{visiblePlayers.map((player) => <PlayerCard key={player.id} player={player} snapshot={snapshot} isUser={solo && player.id === snapshot.humanPlayer} />)}</div>}
        <FleetConsole snapshot={snapshot} visiblePlayers={visiblePlayers} selectedId={selectedPlayerId} onSelect={setSelectedPlayerId} tab={consoleTab} onTab={setConsoleTab} />
      </div>

      <div className="action-zone">
        <div className="turn-row"><div><span className="turn-dot" style={{ background: current.color }}></span><strong>{current.name}</strong><small>{!humanTurn ? snapshot.phase === 'decision' ? '正在选择行动…' : '正在掷骰与航行…' : snapshot.phase === 'rolling' ? '计算跃迁坐标…' : snapshot.phase === 'moving' ? '飞船跃迁中…' : snapshot.phase === 'decision' ? '等待你的决策' : snapshot.bonusRoll ? '幸运六点 · 本格结算后续掷' : `${SHIPS[current.shipId ?? 'escape'].short} · 等待你的指令`}</small></div><div className="dice-pair"><Dice value={snapshot.dice[0]} rolling={snapshot.phase === 'rolling'} /><Dice value={snapshot.dice[1]} rolling={snapshot.phase === 'rolling'} /></div></div>
        <button className="primary-button roll-button" disabled={!canRoll} onClick={() => void gameStore.roll()}><Dices size={22} />{!humanTurn ? current.name + ' 航行中…' : snapshot.phase === 'awaitRoll' ? '掷骰跃迁' : '跃迁进行中'}<span>{humanTurn ? 'SPACE' : 'AUTO'}</span></button>
      </div>

      <details className="voyage-log">
        <summary><History size={16} /> 航行日志 <span>{snapshot.logs.length}</span></summary>
        <div>{snapshot.logs.map((log, i) => <p key={`${snapshot.version}-${i}`} className={i === 0 ? 'latest' : ''}>{log}</p>)}</div>
      </details>
    </aside>
  </>
}

export default function Home() {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const snapshot = useSyncExternalStore(gameStore.subscribe, gameStore.getSnapshot)
  const mobileSolo = useMobileSolo()
  const [showRules, setShowRules] = useState(false)
  const celebrated = useRef(false)

  useEffect(() => {
    if (!canvasRef.current) return
    startGame(canvasRef.current)
    return () => stopGame()
  }, [])

  useEffect(() => { void gameStore.autoPlay() }, [snapshot.version])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.code === 'Space' && !showRules) {
        event.preventDefault()
        if (snapshot.screen === 'setup') void gameStore.rollSetup()
        else void gameStore.roll()
      }
      if (event.key === 'Escape') {
        if (showRules) setShowRules(false)
        else if (snapshot.screen === 'playing') gameStore.togglePause()
      }
      if (event.key.toLowerCase() === 'm') gameStore.toggleMute()
      if (event.key.toLowerCase() === 'r') resetCamera()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [showRules, snapshot.screen])

  useEffect(() => {
    if (snapshot.screen === 'gameover' && !celebrated.current) {
      celebrated.current = true
      void confetti({ particleCount: 150, spread: 85, origin: { y: 0.62 }, colors: ['#63e6d7', '#ffad66', '#e89af7', '#f1dc78'] })
    }
    if (snapshot.screen !== 'gameover') celebrated.current = false
  }, [snapshot.screen])

  const winner = snapshot.winner === null ? null : snapshot.players[snapshot.winner]
  const rankings = [...snapshot.players].sort((a, b) => netWorth(snapshot.players, snapshot.owners, snapshot.levels, b.id, snapshot.markets) - netWorth(snapshot.players, snapshot.owners, snapshot.levels, a.id, snapshot.markets))

  return <main id="game-root">
    <canvas id="game-canvas" ref={canvasRef} aria-label="三维星际大富翁棋盘，拖动旋转，滚轮缩放" />
    {snapshot.screen === 'title' && <Title snapshot={snapshot} onRules={() => setShowRules(true)} mobileSolo={mobileSolo} />}
    {snapshot.screen === 'setup' && <Setup snapshot={snapshot} />}
    {(snapshot.screen === 'playing' || snapshot.screen === 'gameover') && <GameHUD snapshot={snapshot} onRules={() => setShowRules(true)} />}

    {snapshot.decision && snapshot.screen === 'playing' && (snapshot.mode !== 'solo' || snapshot.current === snapshot.humanPlayer) && <div className="modal-backdrop decision-backdrop">
      <div className="decision-modal" role="dialog" aria-modal="true" aria-labelledby="decision-title">
        {snapshot.decision.kind === 'story' ? <StoryDecision decision={snapshot.decision} snapshot={snapshot} /> : <>
          <span className="section-kicker">{snapshot.decision.kind === 'escape' ? 'EVASIVE MANEUVER' : 'INVESTMENT WINDOW'}</span><h2 id="decision-title">{snapshot.decision.title}</h2>
          <p>{snapshot.decision.description}</p>
          {snapshot.decision.kind === 'escape' ? <div className="escape-odds"><ShieldCheck size={23} /><div><strong>{snapshot.decision.guaranteed ? '每局一次 · 必定逃脱' : `逃逸成功率 ${Math.round((snapshot.decision.chance ?? 0) * 100)}%`}</strong><span>{snapshot.decision.guaranteed ? '也可放弃能力并按普通标准结算' : '失败：双倍惩罚 · 放弃：普通惩罚'}</span></div></div> : <div className="decision-cost"><Coins size={22} /><strong>¤ {snapshot.decision.cost}</strong><span>当前余额 ¤ {snapshot.players[snapshot.current].credits} · 成功率 {Math.round((snapshot.decision.chance ?? 0) * 100)}%</span></div>}
          {snapshot.decision.kind === 'buy' && snapshot.players[snapshot.current].shipId === 'pirate' && <button className="secondary-button full invasion-button" onClick={() => void gameStore.invadeProperty()}><Flag size={17} /> 65% 概率免费侵占（形成灰色地产）</button>}
          <button className="primary-button full" disabled={snapshot.decision.kind !== 'escape' && snapshot.players[snapshot.current].credits < snapshot.decision.cost} onClick={() => void gameStore.acceptDecision()}>{snapshot.decision.guaranteed ? '使用本局一次必定逃脱' : snapshot.decision.kind === 'escape' ? '尝试逃逸' : snapshot.decision.kind === 'buy' ? '尝试收购' : '尝试扩建'} <ChevronRight size={19} /></button>
          <button className="secondary-button full" onClick={() => void gameStore.declineDecision()}>{snapshot.decision.rent !== undefined ? `支付 ¤${snapshot.decision.rent} 通行费` : snapshot.decision.kind === 'escape' ? '接受普通惩罚' : '暂不投资，结束回合'}</button>
        </>}
      </div>
    </div>}

    {snapshot.interaction && snapshot.screen === 'playing' && <InteractionDialog key={snapshot.interaction.kind} snapshot={snapshot} />}
    {snapshot.tradeOffer && <TradeOfferDialog snapshot={snapshot} />}

    {snapshot.notice && (snapshot.mode !== 'solo' || snapshot.notice.playerId === snapshot.humanPlayer) && <NoticeToast key={snapshot.notice.id} notice={snapshot.notice} />}

    {snapshot.paused && <div className="modal-backdrop"><div className="pause-modal" role="dialog" aria-modal="true"><Rocket size={36} /><span className="section-kicker">PAUSED</span><h2>舰队原地待命</h2><p>星图和回合计时已暂停。</p><button className="primary-button full" onClick={() => gameStore.togglePause()}><Play size={18} /> 继续航程</button><button className="text-button" onClick={() => gameStore.toTitle()}><HomeIcon size={16} /> 返回主菜单</button></div></div>}

    {snapshot.screen === 'gameover' && winner && <div className="modal-backdrop victory-backdrop"><div className="victory-modal"><span className="section-kicker">GALACTIC CHAMPION</span><div className="winner-ship" style={{ color: winner.color }}><Rocket size={45} /></div><h2>{winner.name} 成为星际首富</h2><p>{snapshot.round > snapshot.maxRounds ? '20 回合结算完成，银河商业版图已经尘埃落定。' : '其他舰队均已破产，你赢下了整个银河。'}</p><div className="rankings">{rankings.map((p, i) => <div key={p.id}><span>#{i + 1} {p.name}</span><strong>¤ {netWorth(snapshot.players, snapshot.owners, snapshot.levels, p.id)}</strong></div>)}</div><button className="primary-button full" onClick={() => gameStore.startNew(snapshot.playerCount, snapshot.mode === 'solo', snapshot.gameMode)}><RotateCcw size={18} /> 再来一局</button><button className="text-button" onClick={() => gameStore.toTitle()}><HomeIcon size={16} /> 返回主菜单</button></div></div>}

    {showRules && <Rules onClose={() => setShowRules(false)} />}
    <div className="sr-only" aria-live="polite">{snapshot.logs[0]}</div>
  </main>
}
