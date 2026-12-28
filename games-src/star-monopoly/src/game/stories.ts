export type StoryId = 'rescue' | 'relic' | 'casino' | 'merchant' | 'time' | 'ghost'

export interface StoryOption {
  id: string
  label: string
  description: string
  cost?: number
  shield?: number
}

export interface StoryDefinition {
  id: StoryId
  title: string
  signal: string
  text: string
  options: StoryOption[]
}

export const STORIES: Record<StoryId, StoryDefinition> = {
  rescue: {
    id: 'rescue', title: '漂流殖民船的求救信号', signal: 'DISTRESS / COLONY-71',
    text: '一艘失去动力的殖民船正漂向碎石带。船上还有数百名乘客，而货舱里的稀有星核正在发出微弱蓝光。',
    options: [
      { id: 'rescue', label: '牵引救援', description: '支付 100 星币维修牵引索；获得 300 星币、1 层护盾与 1 枚星核。', cost: 100 },
      { id: 'salvage', label: '只打捞货舱', description: '不冒险接近船体，立即获得 180 星币。' },
    ],
  },
  relic: {
    id: 'relic', title: '机械文明的沉默图书馆', signal: 'ANOMALY / ARCHIVE',
    text: '遗迹仍在向无人接收的频道广播。控制台可以取出知识核心，也可能触发沉睡的防御系统。',
    options: [
      { id: 'study', label: '研究知识核心', description: '65% 概率获得 300 星币与 2 枚星核；失败则支付 120 星币维修费。' },
      { id: 'dismantle', label: '安全拆解外壳', description: '放弃核心，稳定获得 160 星币。' },
    ],
  },
  casino: {
    id: 'casino', title: '零重力舰桥牌局', signal: 'INVITATION / LUCK',
    text: '领航员们围着量子牌桌欢呼。庄家声称机器绝对公平，但每个人都露出了心照不宣的微笑。',
    options: [
      { id: 'bet', label: '押注 100 星币', description: '48% 概率赢得 360 星币与 1 枚星核；失败失去押金。', cost: 100 },
      { id: 'safe', label: '卖一份航行情报', description: '不参与赌局，获得 40 星币与 1 枚星核。' },
    ],
  },
  merchant: {
    id: 'merchant', title: '没有注册码的星际商人', signal: 'TRADE / UNREGISTERED',
    text: '一艘小型货船发来加密报价。商品看起来保养良好，只是包装上的所属企业被刻意刮掉了。',
    options: [
      { id: 'buy', label: '购买双份护盾', description: '支付 140 星币，获得 2 层量子护盾。', cost: 140 },
      { id: 'sell', label: '出售一层护盾', description: '交出 1 层护盾，获得 180 星币与 1 枚星核。', shield: 1 },
      { id: 'leave', label: '礼貌离开', description: '不交易，商人赠送 20 星币航道数据费。' },
    ],
  },
  time: {
    id: 'time', title: '爱因斯坦罗森桥回声', signal: 'TEMPORAL / ECHO',
    text: '你看见几秒后的自己从虫洞另一端挥手。短暂重叠足以截取一条未来航线，也可能只是代价高昂的幻觉。',
    options: [
      { id: 'chart', label: '截取未来航线', description: '下次航行额外前进 3 格，无需消耗星核。' },
      { id: 'memory', label: '出售未来记忆', description: '获得 180 星币与 1 枚星核。' },
    ],
  },
  ghost: {
    id: 'ghost', title: '幽灵舰队的最后通牒', signal: 'UNKNOWN / FLEET',
    text: '雷达上出现一支早已注销的舰队。对方没有武器充能，只要求你为一段被遗忘的航行记录支付“保管费”。',
    options: [
      { id: 'negotiate', label: '支付 80 星币', description: '获得 220 星币历史数据版税与 1 枚星核。', cost: 80 },
      { id: 'evade', label: '按飞船能力逃逸', description: '成功获得 2 枚星核；失败支付 100 星币，不会双倍惩罚。' },
    ],
  },
}

export const STORY_LIST = Object.values(STORIES)

export interface GalaxyEvent {
  id: string
  name: string
  description: string
  rentMultiplier: number
  investmentBonus: number
  meteorMultiplier: number
  supplyBonus: number
}

export const NORMAL_GALAXY: GalaxyEvent = {
  id: 'normal', name: '平稳星历', description: '银河航线运行平稳。',
  rentMultiplier: 1, investmentBonus: 0, meteorMultiplier: 1, supplyBonus: 0,
}

export const GALAXY_EVENTS: GalaxyEvent[] = [
  { ...NORMAL_GALAXY, id: 'trade', name: '自由贸易周', description: '所有星球通行费提高 50%。', rentMultiplier: 1.5 },
  { ...NORMAL_GALAXY, id: 'investment', name: '投资浪潮', description: '收购与扩建成功率提高 8%，最高 98%。', investmentBonus: 0.08 },
  { ...NORMAL_GALAXY, id: 'meteor', name: '活跃陨石带', description: '无护盾时的陨石维修费提高 50%。', meteorMultiplier: 1.5 },
  { ...NORMAL_GALAXY, id: 'supply', name: '补给热潮', description: '深空补给舰额外提供 100 星币。', supplyBonus: 100 },
]
