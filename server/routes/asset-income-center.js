const { Router } = require('express')
const {
  contractCustomers,
  contractRangePredicates,
} = require('./income.js')

/**
 * 收益中心契约 v3（2026-11-30，《收益中心-数据列表接口/查询权限等级》）
 * GET /getCustWithIncome：12 契约入参 + 沿用分页（currentPage/pageSize）；
 *   语义分界——rangeTypeCd 决定数据统计区间，orderRangeTypeCd/orderProductType 仅决定排序参照；
 *   返回 { code, msg, data: { records, custList }, page }（分页信封沿用现有命名，前端以 page.records 为真源）。
 * GET /getUserPermission：permissionLevel 1/2/3/4/99；?level= 联调切换（4=隐藏全部客户演示）。
 * 种子复用 routes/income.js contractCustomers（36 条），补齐字段 age/canContact/hasBill/attentionStatus
 * （D3 接口补齐口径，缺失清单已转后端）；encCustId 标准 Base64 带 padding（需求示例 URL 形态）。
 */

// v3 时间枚举：1当天 2本月 3本年 4近一月 5近三月 6近半年 7近一年 8上一年 9历史以来
const PERIODS = { 1: '当天', 2: '本月', 3: '本年', 4: '近一月', 5: '近三月', 6: '近半年', 7: '近一年', 8: '上一年', 9: '历史以来' }
const LINES = { 6: 'all', 1: 'public', 2: 'private', 4: 'financial' }
const GRADES = { 1: '普通客户', 2: '潜力客户', 3: '优质客户', 4: '财富客户', 5: '私行客户' }
// v3 排序：orderType 1区间收益 2区间收益率 3区间年化 4总资产 → 排序取数键
const ORDER_FIELD = { 1: 'profit', 2: 'rate', 3: 'year', 4: 'wealth' }
const PERM_DESC = { 1: '一级', 2: '二级', 3: '三级', 4: '四级', 99: '其他' }

// encCustId：标准 Base64（可含 = padding，无 URL-safe 变体字符）
const encStd = (id) => Buffer.from(`sm4_${id}`).toString('base64')

// 周期感知指标：lines[lineKey]=[区间收益,收益率%,年化%]，shift 随区间码联动（同条件同结果、换区间数值变）。
// 均匀 shift 是平移不变的（不改顺序）——分家演示（orderRangeTypeCd 改变排序）需要 per-客户
// 确定性抖动：id 尾四位与区间码联合派生，同条件同结果、换区间顺序可变（jitter 幅度 ≤0.66 不越档）
const metricsOf = (c, lineKey, cd) => {
  const shift = (Number(cd) * 7) % 5
  const jitter = (((Number(String(c.id).slice(-4)) || 0) + shift * 13) % 7) * 0.11
  const keys = lineKey === 'all' ? Object.keys(c.lines) : [lineKey]
  const vals = keys.map((k) => c.lines[k]).filter(Boolean)
  if (!vals.length) {
    return { profit: null, rate: null, year: null }
  }
  return {
    profit: vals.reduce((s, v) => s + (v[0] || 0), 0) + shift * 137 + jitter * 1000,
    rate: Number(
      (vals.reduce((s, v) => s + (v[1] || 0), 0) / vals.length + shift * 0.3 + jitter).toFixed(2)
    ),
    year: vals.some((v) => v[2] === null)
      ? null
      : Number(
          (vals.reduce((s, v) => s + (v[2] || 0), 0) / vals.length + shift * 0.1 + jitter).toFixed(2)
        ),
  }
}

const toRow = (c, m, dataHiding) => ({
  custId: Number(c.id),
  encCustId: encStd(c.id),
  custName: dataHiding === 1 ? c.nameMasked : c.name,
  gender: c.gender,
  gradeName: c.grade,
  custBelong: c.mgr ? `${c.mgr[0]} ${c.mgr[1]}` : '',
  totalWealth: c.total.toLocaleString('zh-CN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }),
  wealthScore: c.wealthScore,
  scoreInterval: c.scoreInterval,
  rangeAccIncome: m.profit,
  rangeAccIncomeRate: m.rate,
  rangeAccIncomeYearRate: m.year,
  // 补齐字段（D3）：前端卡片消费链必需，缺失清单已转后端
  age: c.age,
  canContact: c.canContact,
  hasBill: c.hasBill,
  attentionStatus: c.attentionStatus,
})

const parseEnum = (q, key, table, { allowEmpty = true } = {}) => {
  const raw = q[key]
  if (raw === undefined || raw === '') {
    if (allowEmpty) {
      return null
    }
    return { err: `${key} 必填` }
  }
  const num = Number(raw)
  if (!table[num]) {
    return { err: `${key} 非法：${raw}` }
  }
  return num
}

const assetIncomeCenterRouter = () => {
  const router = Router()

  router.get('/getCustWithIncome', (req, res) => {
    const q = req.query
    const bad = (msg) => res.json({ code: 400, msg, data: null })

    const rangeTypeCd = parseEnum(q, 'rangeTypeCd', PERIODS)
    if (rangeTypeCd?.err) return bad(rangeTypeCd.err)
    const orderRangeTypeCd = parseEnum(q, 'orderRangeTypeCd', PERIODS)
    if (orderRangeTypeCd?.err) return bad(orderRangeTypeCd.err)
    const productType = parseEnum(q, 'productType', LINES)
    if (productType?.err) return bad(productType.err)
    const orderProductType = parseEnum(q, 'orderProductType', LINES)
    if (orderProductType?.err) return bad(orderProductType.err)
    const custGrades = parseEnum(q, 'custGrades', { ...GRADES, 6: '全部' })
    if (custGrades?.err) return bad(custGrades.err)
    const incomeStatus = parseEnum(q, 'incomeStatus', { 1: '盈利', 2: '亏损' })
    if (incomeStatus?.err) return bad(incomeStatus.err)
    const orderType = parseEnum(q, 'orderType', ORDER_FIELD, { allowEmpty: false })
    if (orderType?.err) return bad(orderType.err)
    const orderRule = parseEnum(q, 'orderRule', { 1: '升序', 2: '降序' }, { allowEmpty: false })
    if (orderRule?.err) return bad(orderRule.err)
    const dataHiding = parseEnum(q, 'dataHiding', { 1: '脱敏', 0: '不脱敏' }, { allowEmpty: false })
    if (dataHiding?.err) return bad(dataHiding.err)
    const onlyTotal = q.onlyTotal === '1'
    const rangeCodes = String(q.incomeRateRange || '')
      .split(',').filter(Boolean).map(Number)
    if (rangeCodes.some((c) => !contractRangePredicates[c])) {
      return bad('incomeRateRange 含非法档位码，须为 1-10')
    }

    // ---- 过滤（数据口径 = rangeTypeCd/productType）----
    const dataCd = rangeTypeCd ?? 7
    const dataLine = LINES[productType ?? 6]
    let rows = contractCustomers.map((c) => ({ c, m: metricsOf(c, dataLine, dataCd) }))
    if (dataLine !== 'all') {
      rows = rows.filter((r) => r.m.rate !== null)
    }
    if (incomeStatus !== null || rangeCodes.length) {
      rows = rows.filter((r) => {
        if (r.m.rate === null) return false
        let keep = true
        if (incomeStatus === 1) keep = r.m.rate > 0
        if (incomeStatus === 2) keep = r.m.rate < 0
        if (rangeCodes.length) {
          keep = keep && rangeCodes.some((cd) => contractRangePredicates[cd](r.m.rate))
        }
        return keep
      })
    }
    if (custGrades !== null && custGrades !== 6) {
      rows = rows.filter((r) => r.c.grade === GRADES[custGrades])
    }

    // ---- 排序（排序参照口径 = orderRangeTypeCd/orderProductType；null 沉底）----
    const sortCd = orderRangeTypeCd ?? dataCd
    const sortLine = LINES[orderProductType ?? productType ?? 6]
    const field = ORDER_FIELD[orderType]
    rows = rows.map((r) => {
      const sm = metricsOf(r.c, sortLine, sortCd)
      return { ...r, sortVal: field === 'wealth' ? r.c.total : sm[field] }
    })
    rows.sort((a, b) => {
      const av = a.sortVal === null || a.sortVal === undefined ? -Infinity : Number(a.sortVal)
      const bv = b.sortVal === null || b.sortVal === undefined ? -Infinity : Number(b.sortVal)
      return orderRule === 1 ? av - bv : bv - av
    })

    const records = rows.length
    const pageSize = Math.min(200, Math.max(1, Number(q.pageSize) || 20))
    const currentPage = Math.max(1, Number(q.currentPage) || 1)
    const totalPage = Math.max(1, Math.ceil(records / pageSize))
    const custList = onlyTotal
      ? []
      : rows
          .slice((currentPage - 1) * pageSize, currentPage * pageSize)
          .map((r) => toRow(r.c, r.m, dataHiding))
    res.json({
      code: 200,
      msg: '操作成功！',
      data: { records, custList },
      page: { currentPage, pageSize, records, totalPage },
    })
  })

  router.get('/getUserPermission', (req, res) => {
    // 联调演示：?level= 优先，其次 PERM_LEVEL 环境变量（PERM_LEVEL=4 起服可验"隐藏全部客户"），缺省三级
    const raw =
      req.query.level !== undefined
        ? Number(req.query.level)
        : Number(process.env.PERM_LEVEL) || 3
    const level = PERM_DESC[raw] ? raw : 3
    res.json({ code: 200, msg: '操作成功！', data: { permissionLevel: level, permissionDesc: PERM_DESC[level] } })
  })

  return router
}

module.exports = assetIncomeCenterRouter
