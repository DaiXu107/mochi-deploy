export type ShipId = 'capital' | 'escape' | 'lucky' | 'pirate' | 'fuel' | 'inspector'

export interface ShipDefinition {
  id: ShipId
  name: string
  short: string
  callsign: string
  description: string
  startingBonus: number
  investmentChance: number
  escapeChance: number
  luckySix: boolean
}

export const SHIPS: Record<ShipId, ShipDefinition> = {
  capital: {
    id: 'capital', name: 'Vortyna（永续金轮）', short: '永续金轮', callsign: 'VORTYNA-01',
    description: '开局最低 2200 星币并有随机加成，收购与扩建成功率 100%。', startingBonus: 750, investmentChance: 1, escapeChance: 0.45, luckySix: false,
  },
  escape: {
    id: 'escape', name: '极光星舰', short: '极光星舰', callsign: 'AURORA-07',
    description: '负面格子自动尝试逃逸，成功率 80%；失败只受普通惩罚。', startingBonus: 0, investmentChance: 0.85, escapeChance: 0.80, luckySix: false,
  },
  lucky: {
    id: 'lucky', name: '达摩之轮', short: '达摩之轮', callsign: 'DHARMA-66',
    description: '骰子出现 6 时，完成本格结算后可再掷一次。', startingBonus: 0, investmentChance: 0.85, escapeChance: 0.45, luckySix: true,
  },
  pirate: {
    id: 'pirate', name: '黑鹰队', short: '黑鹰队', callsign: 'BLACKHAWK-13',
    description: '侵占无主地产，掠夺同格飞船现金与地产。', startingBonus: 0, investmentChance: 0.85, escapeChance: 0.45, luckySix: false,
  },
  fuel: {
    id: 'fuel', name: '绿洲一号', short: '绿洲一号', callsign: 'OASIS-01',
    description: '为同格或相邻飞船加油，每局选择一次唯一立场。', startingBonus: 0, investmentChance: 0.85, escapeChance: 0.45, luckySix: false,
  },
  inspector: {
    id: 'inspector', name: '天穹督查舰', short: '天穹督查', callsign: 'AEGIS-01',
    description: '上场自动伪装成缺席机型且不会被识破，罚款海盗并查封灰色地产。', startingBonus: 0, investmentChance: 0.85, escapeChance: 0.45, luckySix: false,
  },
}

export const SHIP_LIST = Object.values(SHIPS)

export type ShipModelId = 'capital' | 'capitalHeavy' | 'escape' | 'escapeTwin' | 'lucky' | 'luckyScout' | 'pirate' | 'fuel' | 'inspector'

export interface ShipModelDefinition {
  id: ShipModelId
  shipId: ShipId
  name: string
  design: string
}

export const SHIP_MODELS: Record<ShipModelId, ShipModelDefinition> = {
  capital: { id: 'capital', shipId: 'capital', name: 'Vortyna（永续金轮）', design: '宽体重型母舰' },
  capitalHeavy: { id: 'capitalHeavy', shipId: 'capital', name: 'Vortyna · 重装轮', design: '双引擎重装机甲' },
  escape: { id: 'escape', shipId: 'escape', name: '极光星舰', design: '低阻竞速机体' },
  escapeTwin: { id: 'escapeTwin', shipId: 'escape', name: '极光星舰 · 双子号', design: '双舰身高速侦察机' },
  lucky: { id: 'lucky', shipId: 'lucky', name: '达摩之轮', design: '紧凑跃迁快艇' },
  luckyScout: { id: 'luckyScout', shipId: 'lucky', name: '达摩之轮 · 星羽号', design: '展翼深空探测机' },
  pirate: { id: 'pirate', shipId: 'pirate', name: '黑鹰队', design: '非对称突击机体' },
  fuel: { id: 'fuel', shipId: 'fuel', name: '绿洲一号', design: '双舱重型补给机' },
  inspector: { id: 'inspector', shipId: 'inspector', name: '天穹督查舰', design: '中央指挥侦察机' },
}

export const SHIP_MODEL_LIST = Object.values(SHIP_MODELS)
