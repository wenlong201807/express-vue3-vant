const { Router } = require('express')

// WSP 网关响应信封：前端统一按 {code, msg, data} 解析，code=200 成功
const wspOk = (data, msg = 'success') => ({ code: 200, msg, data })

/**
 * 客户收益中心（R26102373）本地联调 mock 端点，无 DB，内存演示数据。
 * 契约对齐 homeH5/src/api/incomeApi.js；种子与口径自 nestjs-server income controller 逐字搬运
 * （2026-11-16 全链路验证过的数据形状），待共性收益数据表接入后替换为真实查询。
 * 信封 { code, msg, data }，code=200 成功（与 wsp 网关一致，前端按 code===200 解析）。
 * 口径悬挂点（Q1 客户等级枚举 / Q10 亏损区间档位）以常量集中在文件头部，评审后只改这里。
 */

// Q1：客户等级口径（2026-11-18 二轮 UI 对齐 a-1/a-2/a-4：全部/私行/财富/优质/白金/钻石，与前端 INCOME_CUST_TYPES 同步）；
// 首页矩阵两行数据源：custCount=客户数量行 / aumYi=AUM(亿)行，基数对齐 UI 稿 a-2
const custAumColumns = [
  { type: 'all', label: '总客户', custCount: 2382, aumYi: 2698.63 },
  { type: 'private', label: '私行客户', custCount: 375, aumYi: 1235.69 },
  { type: 'wealth', label: '财富客户', custCount: 1239, aumYi: 963.58 },
  { type: 'premium', label: '优质客户', custCount: 2579, aumYi: 96.58 },
  { type: 'platinum', label: '白金客户', custCount: 1286, aumYi: 452.3 },
  { type: 'diamond', label: '钻石客户', custCount: 86, aumYi: 128.74 },
]

// 区间档位（2026-11-18 二轮 UI 对齐 a-7：盈利/亏损合并为 11 档单码表，一个弹框多选；档位口径待 Q10 评审）
const allRanges = [
  { code: 'p_80_inf', label: '80%以上' },
  { code: 'p_60_80', label: '60%-80%' },
  { code: 'p_40_60', label: '40%-60%' },
  { code: 'p_20_40', label: '20%-40%' },
  { code: 'p_0_20', label: '0%-20%' },
  { code: 'f_flat', label: '持平' },
  { code: 'l_0_20', label: '0%~-20%' },
  { code: 'l_20_40', label: '-20%~-40%' },
  { code: 'l_40_60', label: '-40%~-60%' },
  { code: 'l_60_80', label: '-60%~-80%' },
  { code: 'l_80_inf', label: '-80%以上' },
]

// 区间 code → 区间收益率判定（收益状况快捷项与区间为 AND、区间多选之间 OR）
const rangePredicates = {
  // 盈利区间
  p_80_inf: (y) => y >= 80,
  p_60_80: (y) => y > 60 && y <= 80,
  p_40_60: (y) => y > 40 && y <= 60,
  p_20_40: (y) => y > 20 && y <= 40,
  p_0_20: (y) => y > 0 && y <= 20,
  f_flat: (y) => y === 0,
  // 亏损区间
  l_0_20: (y) => y < 0 && y >= -20,
  l_20_40: (y) => y < -20 && y >= -40,
  l_40_60: (y) => y < -40 && y >= -60,
  l_60_80: (y) => y < -60 && y >= -80,
  l_80_inf: (y) => y < -80,
}

// 演示客户：覆盖 盈利/亏损/无持仓 三态与管辖客户归属场景；
// 二轮 UI 新增字段：wealthScore 财富分 / userNo 用户号红标 / maxDrawdown 最大回撤（部分卡）/ holdProducts 持仓产品（单一产品过滤）
const handmadeCustomers = [
  {
    custId: 'C0001',
    custName: '张*远',
    custLevel: '私行客户',
    rankChg: 3,
    productLines: ['public', 'private', 'financial'],
    holdProducts: ['P0001', 'P0003', 'P0007'],
    wealthScore: 86,
    wealthScoreChg: 25,
    userNo: '用户3594',
    gender: '男',
    age: 52,
    custNo: '1673********73',
    aumTotal: 3568986.56,
    canContact: true,
    hasBill: true,
    intervalProfit: 189025.39,
    intervalYield: 18.49,
    annualYield: 4.51,
    maxDrawdown: -6.32,
  },
  {
    custId: 'C0002',
    custName: '李*敏',
    custLevel: '财富客户',
    rankChg: -2,
    productLines: ['public'],
    holdProducts: ['P0005'],
    wealthScore: 72,
    wealthScoreChg: -18,
    userNo: '用户3591',
    gender: '女',
    age: 38,
    custNo: '1302********09',
    ownerManagerName: '陈经理', // 管辖客户：追加归属理财经理（R19）
    aumTotal: 486520.1,
    canContact: true,
    hasBill: true,
    intervalProfit: -15230.1,
    intervalYield: -3.21,
    annualYield: -0.88,
    maxDrawdown: -2.15,
  },
  {
    custId: 'C0003',
    custName: '王*国',
    custLevel: '优质客户',
    productLines: [], // 无持仓 → 三条线均无
    holdProducts: [],
    wealthScore: 64,
    wealthScoreChg: 0,
    userNo: '用户3592',
    gender: '男',
    age: 45,
    custNo: '4406********31',
    aumTotal: 98350.0,
    canContact: true,
    hasBill: false,
    intervalProfit: null, // 无持仓 → 前端展示 '--'（R19）
    intervalYield: null,
    annualYield: null,
    maxDrawdown: null,
  },
]

// 分页联调种子：追加生成数据至 45 条（超过一页 pageSize=20），验证上拉加载/下拉刷新；
// 字段形状与脱敏口径与手工条目一致（姓名打码、custNo 中段掩码、含负收益与归属经理）
const generatedCustomers = Array.from({ length: 42 }, (_, i) => {
  const surnames = '赵钱孙周吴郑王冯陈'
  const given = '伟芳娜秀敏静丽强磊军洋勇艳杰娟涛明超霞平刚桂英'
  const profit = ((i * 37) % 21) - 7 // -7 ~ 13，含负收益
  // 持有产品线（产品类型过滤数据源）→ 映射具体持仓产品（单一产品过滤数据源），与产品线保持同型轮转
  const linePattern = [
    ['public', 'private', 'financial'],
    ['public'],
    ['private', 'financial'],
    ['financial'],
  ][i % 4]
  const lineFirstProd = { public: 'P0001', private: 'P0003', financial: 'P0007' }
  return {
    custId: `C${String(i + 4).padStart(4, '0')}`,
    custName: `${surnames[i % surnames.length]}*${given[(i * 7) % given.length]}`,
    custLevel: [
      '私行客户',
      '财富客户',
      '优质客户',
      '白金客户',
      '钻石客户',
    ][i % 5],
    rankChg: ((i * 13) % 9) - 4, // 排名变动：-4~4，0 不展示箭头
    productLines: linePattern,
    holdProducts: linePattern.map((l) => lineFirstProd[l]),
    wealthScore: 60 + ((i * 7) % 40),
    wealthScoreChg: ((i * 11) % 41) - 20,
    userNo: `用户${3595 + (i % 90)}`,
    gender: i % 2 ? '女' : '男',
    age: 26 + ((i * 3) % 45),
    custNo: `${1000 + i * 13}********${String(10 + (i % 89)).padStart(2, '0')}`,
    ...(i % 5 === 0
      ? { ownerManagerName: `理财经理${String.fromCharCode(65 + (i % 26))}` }
      : {}),
    aumTotal: Math.round(50000 + i * 123456.78),
    canContact: i % 4 !== 3,
    hasBill: i % 2 === 0,
    intervalProfit: profit * 1000 + i,
    intervalYield: Number((profit * 1.7).toFixed(2)),
    annualYield: Number((profit * 0.9).toFixed(2)),
    // 最大回撤：约 3/5 的卡有值（a-5 部分卡展示最大回撤），其余 null 不渲染
    maxDrawdown: i % 5 < 3 ? Number((-((i * 3) % 30) / 4 - 1).toFixed(2)) : null,
  }
})

const customers = [...handmadeCustomers, ...generatedCustomers]

// ============================================================================
// txt 正式契约端点（《收益中心-接口.txt》2026-11-26 版）：GET /incomeCenter
// 与上方旧草案端点并存互不影响；入参/返回体严格按契约文档，返回 page 信封与 data 平级。
// 口径备注（对应文档审查报告）：
// - 盈亏区间边界统一左闭右开（P1-1 勘误口径）：1=[0,5) 2=[5,10) 3=[10,20) 4=[20,40)
//   5=[40,+∞) 6=[-5,0) 7=[-10,-5) 8=[-20,-10) 9=[-40,-20) 10=(-∞,-40]
// - incomeStatus 与 incomeRateRange 同时传时取 AND（P1-2 联动口径）
// - onlyTotal=1 时 orderRules 免填（P1-5），data 返回空数组、总数看 page.records
// - encCustId 形态对齐平台 SM4Helper 输出规范：URL-safe Base64 无 padding（P1-4）
// ============================================================================

// 契约码表（数字类型，见契约 1-6 节）
const CONTRACT_PERIODS = {
  1: '本月', 2: '本年', 3: '近一月', 4: '近三月',
  5: '近半年', 6: '近一年', 7: '上一年', 8: '历史以来',
}
const CONTRACT_LINES = { 1: 'public', 2: 'private', 4: 'financial', 6: 'all' }
const CONTRACT_GRADES = {
  1: '普通客户', 2: '潜力客户', 3: '优质客户', 4: '财富客户', 5: '私行客户',
}
// 契约 gradeCode（返回体两位字符码，与请求 custGrades 数字码是两套体系，P1-6）
const CONTRACT_GRADE_CODES = {
  普通客户: '01', 潜力客户: '02', 优质客户: '03', 财富客户: '04', 私行客户: '05',
}
// 盈亏区间判定（左闭右开；10 为下界闭）
const contractRangePredicates = {
  1: (r) => r >= 0 && r < 5,
  2: (r) => r >= 5 && r < 10,
  3: (r) => r >= 10 && r < 20,
  4: (r) => r >= 20 && r < 40,
  5: (r) => r >= 40,
  6: (r) => r >= -5 && r < 0,
  7: (r) => r >= -10 && r < -5,
  8: (r) => r >= -20 && r < -10,
  9: (r) => r >= -40 && r < -20,
  10: (r) => r < -40,
}
// 排序字段：契约 fieldName → 返回字段（tot_amt 即返回体 total）
const CONTRACT_SORT_FIELDS = {
  tot_amt: 'total',
  range_acc_income: 'rangeAccIncome',
  range_acc_income_rate: 'rangeAccIncomeRate',
  range_acc_income_year_rate: 'rangeAccIncomeYearRate',
}

// 契约演示数据：手工边界 12 条（区间边界精确值/无持仓 null/各等级/管辖归属）
// + 确定性生成 24 条（覆盖四条线×六档客群×正负收益），合计 36 条
const handmadeContract = [
  { id: '1864347991', name: '边界零收益', grade: '优质客户', lines: { public: [1200.5, 0, 0], financial: [860.0, 0, 0] }, total: 152340.78, mgr: ['755992', '姚尧'] },
  { id: '1864347992', name: '边界正五', grade: '财富客户', lines: { public: [23000, 5, 12.1] }, total: 468520.1, mgr: null },
  { id: '1864347993', name: '边界正四十', grade: '私行客户', lines: { private: [680000, 40, 88.2] }, total: 3568986.56, mgr: ['755992', '姚尧'] },
  { id: '1864347994', name: '边界负五', grade: '普通客户', lines: { public: [-15230.1, -5, -11.2] }, total: 98350.0, mgr: null },
  { id: '1864347995', name: '边界负四十', grade: '潜力客户', lines: { financial: [-88600, -40, -77.3] }, total: 76210.35, mgr: null },
  { id: '1864347996', name: '无持仓客户', grade: '优质客户', lines: {}, total: 41200.0, mgr: null },
  { id: '1864347997', name: '仅私募亏损', grade: '财富客户', lines: { private: [-4200, -3.21, -0.88] }, total: 288400.5, mgr: ['755100', '陈经理'] },
  { id: '1864347998', name: '巨亏私行', grade: '私行客户', lines: { private: [-520000, -52.5, -99.1] }, total: 1988600.0, mgr: ['755992', '姚尧'] },
  { id: '1864347999', name: '高赚普通', grade: '普通客户', lines: { public: [31000, 62.0, 71.5] }, total: 52300.9, mgr: null },
  { id: '1864348000', name: '多线持有', grade: '财富客户', lines: { public: [15800, 8.2, 9.6], private: [9200, 6.1, 7.2], financial: [4300, 3.3, 4.0] }, total: 866200.66, mgr: null },
  { id: '1864348001', name: '年化缺失', grade: '优质客户', lines: { public: [6600, 4.5, null] }, total: 138500.0, mgr: null },
  { id: '1864348002', name: '收益缺失', grade: '潜力客户', lines: { financial: [null, null, null] }, total: 64800.0, mgr: null },
]
const generatedContract = Array.from({ length: 24 }, (_, i) => {
  const surnames = '赵钱孙周吴郑王冯陈'
  const grades = ['普通客户', '潜力客户', '优质客户', '财富客户', '私行客户']
  // 收益率轮转铺满各区间档：-55 ~ 45（%），保证 1-10 档均有命中
  const rate = [-55, -35, -25, -15, -12, -8, -3, 0, 2, 7, 12, 25, 45, -45, -18, -2, 4, 9, 15, 33, 52, -6, 17, 38][i]
  const lines = {}
  if (i % 3 !== 2) lines.public = [Math.round(rate * 2600 + i), rate, Number((rate * 0.8).toFixed(2))]
  if (i % 4 !== 1) lines.private = [Math.round(rate * 5200 + i * 2), Number((rate + 6).toFixed(2)), Number((rate * 1.1).toFixed(2))]
  if (i % 4 !== 3) lines.financial = [Math.round(rate * 1800 + i * 3), Number((rate - 2).toFixed(2)), Number((rate * 0.7).toFixed(2))]
  return {
    id: String(1864348100 + i * 7),
    name: `${surnames[i % surnames.length]}生成${i + 1}`,
    grade: grades[i % 5],
    lines,
    total: Math.round(80000 + i * 96800.5),
    mgr: i % 6 === 0 ? ['755' + String(200 + i), `经理${String.fromCharCode(65 + i)}`] : null,
  }
})
// 契约行统一补齐派生字段（脱敏名/首字母/性别年龄/标签系）
const encFake = (id) =>
  Buffer.from(`sm4_${id}`).toString('base64')
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
const contractCustomers = [...handmadeContract, ...generatedContract].map((c, i) => ({
  ...c,
  nameMasked: c.name.length > 2 ? `${c.name[0]}**` : `${c.name[0]}*`,
  initial: 'ABCDEFGHJKLMNPQRSTWXYZ'[i % 23],
  encCustId: encFake(c.id),
  gender: i % 2,
  age: 26 + ((i * 3) % 45),
  attentionStatus: i % 3 === 0 ? 1 : 0,
  wealthScore: Number((55 + ((i * 13) % 45) + 0.5).toFixed(1)),
  scoreInterval: ((i * 11) % 41) - 20,
  accIncome: i % 4 === 0 ? Math.round(c.total * 0.031) : null,
  income: i % 4 === 0 ? Math.round(c.total * 0.004) : null,
  incomeRate: i % 4 === 0 ? Number((((i * 7) % 40) / 10 + 0.3).toFixed(2)) : null,
  oneYearAccIncome: i % 5 === 0 ? Math.round(c.total * 0.082) : null,
  oneYearAccIncomeRate: i % 5 === 0 ? Number((((i * 9) % 60) / 10 + 0.8).toFixed(2)) : null,
  canContact: i % 4 !== 3,
  hasBill: i % 2 === 0,
}))


// 收益状况过滤（txt 接口3 语义：条件决定人数，0 不可跳转）：
// profit 留收益率>0，loss 留<0，空串不过滤；亏损区间多选 OR、与快捷项 AND 并存（txt 7.1）
const applyIncomeFilters = (rows, q) => {
  let out = [...rows]
  const yieldOf = (r) => Number(r.intervalYield)
  // 产品类型（多选 OR-任一命中；无持仓客户无产品线自然被排除）
  const types = String(q.productTypes || '')
    .split(',')
    .filter(Boolean)
  if (types.length) {
    out = out.filter((r) => (r.productLines || []).some((t) => types.includes(t)))
  }
  // 单一产品（readme 筛选22：产品搜索页选中 id 作参数，持有该产品的客户才保留）
  if (q.productId) {
    out = out.filter((r) => (r.holdProducts || []).includes(q.productId))
  }
  // 收益状况三态（readme 筛选21：不选=盈亏区间默认全部不过滤；盈利/亏损按收益率正负）
  if (q.pnlQuick === 'profit') {
    out = out.filter((r) => yieldOf(r) > 0)
  } else if (q.pnlQuick === 'loss') {
    out = out.filter((r) => yieldOf(r) < 0)
  }
  const codes = String(q.lossRanges || '')
    .split(',')
    .filter(Boolean)
  if (codes.length) {
    const preds = codes.map((c) => rangePredicates[c]).filter(Boolean)
    out = out.filter((r) => preds.some((p) => p(yieldOf(r))))
  }
  // 客户类型过滤（all 不过滤；演示列 label 与种子 custLevel 一致：私行客户/财富客户/…）
  if (q.custType && q.custType !== 'all') {
    const keep = custAumColumns.find((c) => c.type === q.custType)
    out = out.filter((r) => keep && r.custLevel === keep.label)
  }
  return out
}

// 排序：income 模式按指标，asset 模式按总资产（互斥 R17）；null 指标沉底
const sortCustomers = (rows, q) => {
  const metric = q.sortMode === 'asset' ? 'aumTotal' : q.sortMetric || 'intervalYield'
  const out = [...rows]
  out.sort((a, b) => {
    const av = Number(a[metric] ?? -Infinity)
    const bv = Number(b[metric] ?? -Infinity)
    return q.sortOrder === 'asc' ? av - bv : bv - av
  })
  return out
}

function incomeRouter() {
  const router = Router()

  // 收益中心入口身份（R01/R02）：演示为三级理财经理（默认全部客户）
  router.get('/identity', (_req, res) => {
    res.json(wspOk({ authLevel: '3', allowAllCust: true, defaultCustType: 'all' }))
  })

  // 看板：客户数量+AUM（R05/R06，每日跑批落表数据的演示态）；
  // 二轮 UI 对齐 a-1/a-2：columns 即 2行×N列 矩阵数据源（custCount 数量行 / aumYi AUM行）
  router.get('/dashboard/custAum', (_req, res) => {
    res.json(wspOk({ updateDate: '11月3日', columns: custAumColumns }))
  })

  // 看板/主页面：盈亏四分类（R08）；
  // readme 1：入参聚合 看板时间口径 dashboardTime（近一年/本月/本年）+ 筛选页收益周期 period
  // + 产品条线 productLine + 点击列客户层级 custLevel（首页矩阵列点击联动），返回 updateDate 展示「数据更新至：X月X日」
  router.get('/dashboard/pnl', (req, res) => {
    const period = String(req.query.period || 'near1y')
    const custType = String(req.query.custType || 'all')
    const productLine = String(req.query.productLine || 'all')
    const dashboardTime = String(req.query.dashboardTime || 'near1y')
    const custLevel = String(req.query.custLevel || 'all')
    const shift =
      (period.length + custType.length + productLine.length +
        dashboardTime.length + custLevel.length) % 7
    res.json(
      wspOk({
        // 基数对齐设计稿（28/5/13/698，覆盖 744）；shift 演示参数联动
        profitCnt: 28 - shift,
        lossCnt: 5,
        flatCnt: 13,
        noPositionCnt: 698,
        updateDate: '11月3日',
        calcTime: '2026-11-03 06:00:00',
      })
    )
  })

  // 主页面：客户收益列表（txt 接口2 契约：POST，分页+排序+筛选三场景复用一个接口）
  router.post('/cust/list', (req, res) => {
    const q = req.body || {}
    let rows = applyIncomeFilters(customers, q)
    rows = sortCustomers(rows, q)
    // Q28：明文姓名演示——plainName=1 时返回完整姓名
    if (String(q.plainName) === '1') {
      rows = rows.map((r) => ({
        ...r,
        custName: String(r.custName).replace('*', String(r.custId).slice(-1)),
      }))
    }
    const pi = Math.max(1, Number(q.pageIndex) || 1)
    const ps = Math.max(1, Number(q.pageSize) || 20)
    res.json(wspOk({ total: rows.length, list: rows.slice((pi - 1) * ps, pi * ps) }))
  })

  // 筛选页：条件计数（txt 接口3：入参筛选条件返回数字，为 0 时前端不允许跳转）；
  // 与列表共用同一过滤逻辑，保证确定按钮人数与列表 total 一致（txt 10.2）
  router.get('/cust/filterCount', (req, res) => {
    const rows = applyIncomeFilters(customers, req.query)
    res.json(wspOk({ count: rows.length }))
  })

  // 筛选页：区间枚举（2026-11-18 二轮 UI 对齐 a-7：盈利/亏损合并 11 档单码表，一个弹框多选；
  // type 参数保留兼容旧调用但不再分流）
  router.get('/enum/lossRanges', (_req, res) => {
    res.json(wspOk({ ranges: allRanges }))
  })

  // 主页面：客户收益列表（txt 正式契约版，GET；与上方旧草案 POST /cust/list 并存）
  router.get('/incomeCenter', (req, res) => {
    const q = req.query
    const bad = (msg) => res.json({ code: 400, msg, data: null })

    // ---- 入参解析与校验（契约 1-10 节；数字码枚举非法即 400）----
    const rangeTypeCd = Number(q.rangeTypeCd || 6)
    if (!CONTRACT_PERIODS[rangeTypeCd]) return bad('rangeTypeCd 非法，须为 1-8')
    const productType = Number(q.productType || 6)
    if (!CONTRACT_LINES[productType]) return bad('productType 非法，须为 1/2/4/6')
    let incomeStatus = 0
    if (q.incomeStatus !== undefined && q.incomeStatus !== '') {
      incomeStatus = Number(q.incomeStatus)
      if (incomeStatus !== 1 && incomeStatus !== 2) return bad('incomeStatus 非法，须为 1 或 2')
    }
    const rangeCodes = String(q.incomeRateRange || '')
      .split(',').filter(Boolean).map(Number)
    if (rangeCodes.some((c) => !contractRangePredicates[c])) {
      return bad('incomeRateRange 含非法档位码，须为 1-10')
    }
    const custGrades = q.custGrades === undefined || q.custGrades === '' ? 6 : Number(q.custGrades)
    if (![1, 2, 3, 4, 5, 6].includes(custGrades)) return bad('custGrades 非法，须为 1-6')
    const onlyTotal = Number(q.onlyTotal || 0) === 1
    // 排序方式 + 排序数据类型（2026-11-26 契约维度补充）：key 恒传、值可空；
    // 排序语义以 orderRules 为准，此处做值域校验（sortType 1按收益 2按资产；
    // sortDataType 1区间收益 2区间收益率 3区间年化，按资产排序时为空）
    let sortType = 0
    if (q.sortType !== undefined && q.sortType !== '') {
      sortType = Number(q.sortType)
      if (sortType !== 1 && sortType !== 2) return bad('sortType 非法，须为 1 或 2')
    }
    if (q.sortDataType !== undefined && q.sortDataType !== '') {
      const sdt = Number(q.sortDataType)
      if (![1, 2, 3].includes(sdt)) return bad('sortDataType 非法，须为 1、2 或 3')
    }
    // orderRules：JSON 字符串，仅 onlyTotal=1 豁免必填（契约 6 节 + 审查 P1-5）
    let orderRules = []
    if (String(q.orderRules || '').trim()) {
      try {
        orderRules = JSON.parse(q.orderRules)
      } catch (e) {
        return bad('orderRules 须为合法 JSON 字符串')
      }
      if (!Array.isArray(orderRules) || !orderRules.length) return bad('orderRules 须为非空数组')
      for (const r of orderRules) {
        if (!CONTRACT_SORT_FIELDS[r.fieldName]) return bad(`fieldName 非法：${r.fieldName}`)
        if (r.orderType !== 'ASC' && r.orderType !== 'DESC') return bad('orderType 须为 ASC 或 DESC')
      }
    } else if (!onlyTotal) {
      return bad('orderRules 必填（二选一，不能全为空；onlyTotal=1 时豁免）')
    }
    const pageSize = Math.min(200, Math.max(1, Number(q.pageSize) || 20))
    const currentPage = Math.max(1, Number(q.currentPage) || 1)
    const isOpenEye = q.isOpenEye === undefined ? 1 : Number(q.isOpenEye)
    if (isOpenEye !== 0 && isOpenEye !== 1) return bad('isOpenEye 须为 0 或 1')

    // ---- 行组装：周期联动演示（同条件同结果，不同周期数值有差异）----
    // lines[lineKey] = [区间收益, 区间收益率%, 年化收益率%]；总组合=聚合全部持有线
    const lineKey = CONTRACT_LINES[productType]
    const shift = (rangeTypeCd * 7) % 5 // 0-4 演示系数
    let rows = contractCustomers.map((c) => {
      let profit = null; let rate = null; let year = null
      const keys = lineKey === 'all' ? Object.keys(c.lines) : [lineKey]
      const vals = keys.map((k) => c.lines[k]).filter(Boolean)
      if (vals.length) {
        profit = vals.reduce((s, v) => s + (v[0] || 0), 0) + shift * 137
        rate = Number((vals.reduce((s, v) => s + (v[1] || 0), 0) / vals.length + shift * 0.3).toFixed(2))
        year = vals.some((v) => v[2] === null)
          ? null
          : Number((vals.reduce((s, v) => s + (v[2] || 0), 0) / vals.length + shift * 0.1).toFixed(2))
      }
      return {
        accIncome: c.accIncome,
        age: c.age,
        attentionStatus: c.attentionStatus,
        custManagerName: c.mgr ? c.mgr[1] : null,
        custManagerNo: c.mgr ? c.mgr[0] : null,
        encCustId: c.encCustId,
        gender: c.gender,
        gradeCode: CONTRACT_GRADE_CODES[c.grade],
        gradeName: c.grade,
        id: c.id,
        income: c.income,
        incomeRate: c.incomeRate,
        initial: c.initial,
        name: isOpenEye === 1 ? c.nameMasked : c.name,
        oneYearAccIncome: c.oneYearAccIncome,
        oneYearAccIncomeRate: c.oneYearAccIncomeRate,
        scoreInterval: c.scoreInterval,
        total: c.total,
        wealthScore: c.wealthScore,
        rangeAccIncome: profit,
        rangeAccIncomeRate: rate,
        rangeAccIncomeYearRate: year,
        canContact: c.canContact,
        hasBill: c.hasBill,
      }
    })

    // ---- 过滤：条线持有（总组合不过滤）→ 收益状况 AND 盈亏区间 → 客户类型 ----
    if (lineKey !== 'all') {
      rows = rows.filter((r) => r.rangeAccIncomeRate !== null)
    }
    if (incomeStatus === 1 || incomeStatus === 2 || rangeCodes.length) {
      rows = rows.filter((r) => {
        if (r.rangeAccIncomeRate === null) return false
        let keep = true
        if (incomeStatus === 1) keep = r.rangeAccIncomeRate > 0
        if (incomeStatus === 2) keep = r.rangeAccIncomeRate < 0
        if (rangeCodes.length) {
          const inRange = rangeCodes.some((c) => contractRangePredicates[c](r.rangeAccIncomeRate))
          keep = keep && inRange
        }
        return keep
      })
    }
    if (custGrades !== 6) {
      rows = rows.filter((r) => r.gradeName === CONTRACT_GRADES[custGrades])
    }

    // ---- 排序：orderRules 按序；null 指标沉底 ----
    for (const rule of [...orderRules].reverse()) {
      const field = CONTRACT_SORT_FIELDS[rule.fieldName]
      rows.sort((a, b) => {
        const av = a[field] === null || a[field] === undefined ? -Infinity : Number(a[field])
        const bv = b[field] === null || b[field] === undefined ? -Infinity : Number(b[field])
        return rule.orderType === 'ASC' ? av - bv : bv - av
      })
    }

    const records = rows.length
    const totalPage = Math.max(1, Math.ceil(records / pageSize))
    const page = { currentPage, pageSize, records, totalPage }
    // onlyTotal：只回总数（契约 7 节），data 空数组
    const data = onlyTotal
      ? []
      : rows.slice((currentPage - 1) * pageSize, currentPage * pageSize)
    res.json({ code: 200, msg: '操作成功！', data, page })
  })

  return router
}

/**
 * AI 小顾问题模板（R26102373 R22，2026-11-22 接入）：收益中心卡「AI小顾」按钮链路。
 * 前端 sessionAiApi.GetAiChatPrompt → POST {BackGateway}/manager/aiChat/getAiChatPrompt
 * （axios POST params 实际进 body）；入参 { chatType: 8, promptParam: { category, content } }，
 * 返回 data=问题模板字符串，前端经 sessionStorage __jump_session_cache__ 携往 {HomeH5}/sessionAi 自动发送。
 */
const aiChatRouter = () => {
  const router = Router()
  router.post('/getAiChatPrompt', (req, res) => {
    const { chatType, promptParam = {} } = req.body || {}
    if (!chatType) {
      res.json({ code: 400, msg: 'chatType required', data: null })
      return
    }
    res.json(
      wspOk(
        `请帮我总结该客户近期的收益与持仓表现（${promptParam.category || '收益中心'}：${promptParam.content || ''}）`
      )
    )
  })
  return router
}

module.exports = incomeRouter
module.exports.aiChatRouter = aiChatRouter
// 契约 v3（2026-11-30）：asset-income-center 路由复用本文件种子与区间判定，避免双份数据漂移
module.exports.contractCustomers = contractCustomers
module.exports.contractRangePredicates = contractRangePredicates
