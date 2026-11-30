/**
 * 功能说明：契约 v3 双端点全量接口测试
 *   - GET /api/asset/incomeCenter/getCustWithIncome：信封形态、枚举校验 400、onlyTotal、
 *     incomeStatus/incomeRateRange/custGrades 过滤、orderType/orderRule/orderRangeTypeCd 排序、
 *     分页、dataHiding 脱敏、encCustId 标准 Base64 形态、补齐字段（age/canContact/hasBill/attentionStatus）
 *   - GET /api/asset/incomeCenter/getUserPermission：默认三级、?level= 切换、非法回落三级
 * 运行命令：npm run test:server （或 node --test server/__tests__/asset-income-center.test.js）
 * 前置条件：npm install 已完成；随机端口独立 app，无落盘
 */
const test = require('node:test')
const assert = require('node:assert/strict')
const express = require('express')
const assetIncomeCenterRouter = require('../routes/asset-income-center.js')

async function startApi() {
  const app = express()
  app.use('/api/asset/incomeCenter', assetIncomeCenterRouter())
  return await new Promise((resolve) => {
    const server = app.listen(0, () => {
      resolve({ server, base: `http://localhost:${server.address().port}` })
    })
  })
}

// 全参请求基线（orderRangeTypeCd/orderProductType 与筛选同值=跟随态）
const fullQuery = (over = {}) =>
  new URLSearchParams({
    rangeTypeCd: '7',
    productType: '6',
    incomeStatus: '',
    incomeRateRange: '',
    custGrades: '6',
    onlyTotal: '0',
    dataHiding: '1',
    orderRangeTypeCd: '7',
    orderProductType: '6',
    orderType: '2',
    orderRule: '2',
    currentPage: '1',
    pageSize: '20',
    ...over,
  }).toString()

const getList = async (api, over) => {
  const res = await fetch(`${api.base}/api/asset/incomeCenter/getCustWithIncome?${fullQuery(over)}`)
  return { status: res.status, json: await res.json() }
}

test('getCustWithIncome：信封形态——data.custList/data.records + page 平级信封', async (t) => {
  const api = await startApi()
  t.after(() => api.server.close())
  const { status, json } = await getList(api)
  assert.equal(status, 200)
  assert.equal(json.code, 200)
  assert.equal(typeof json.data.records, 'number')
  assert.ok(Array.isArray(json.data.custList))
  assert.equal(json.data.custList.length, 20)
  assert.deepEqual(
    Object.keys(json.page).sort(),
    ['currentPage', 'pageSize', 'records', 'totalPage'].sort()
  )
  assert.equal(json.page.records, json.data.records)
})

test('getCustWithIncome：custList 行字段齐全（契约13 + 补齐4）', async (t) => {
  const api = await startApi()
  t.after(() => api.server.close())
  const { json } = await getList(api)
  const row = json.data.custList[0]
  for (const key of [
    'custId', 'encCustId', 'custName', 'gender', 'gradeName', 'custBelong',
    'totalWealth', 'wealthScore', 'scoreInterval',
    'rangeAccIncome', 'rangeAccIncomeRate', 'rangeAccIncomeYearRate',
    'age', 'canContact', 'hasBill', 'attentionStatus',
  ]) {
    assert.ok(key in row, `缺字段 ${key}`)
  }
  assert.equal(typeof row.custId, 'number')
  assert.equal(typeof row.totalWealth, 'string')
})

test('getCustWithIncome：encCustId 标准 Base64 带 padding（无 URL-safe 字符）', async (t) => {
  const api = await startApi()
  t.after(() => api.server.close())
  const { json } = await getList(api)
  for (const row of json.data.custList) {
    assert.match(row.encCustId, /^[A-Za-z0-9+/]+={0,2}$/)
  }
})

test('getCustWithIncome：枚举非法即 400', async (t) => {
  const api = await startApi()
  t.after(() => api.server.close())
  for (const over of [
    { rangeTypeCd: '0' }, { rangeTypeCd: '10' }, { productType: '3' },
    { incomeStatus: '3' }, { custGrades: '7' }, { orderType: '5' },
    { orderRule: '0' }, { incomeRateRange: '11' }, { dataHiding: '2' },
  ]) {
    const { json } = await getList(api, over)
    assert.equal(json.code, 400, `${JSON.stringify(over)} 应 400`)
  }
})

test('getCustWithIncome：onlyTotal=1 → custList 空、records 保留', async (t) => {
  const api = await startApi()
  t.after(() => api.server.close())
  const { json } = await getList(api, { onlyTotal: '1' })
  assert.deepEqual(json.data.custList, [])
  assert.ok(json.data.records > 0)
  assert.equal(json.page.records, json.data.records)
})

test('getCustWithIncome：incomeStatus=1 全部盈利', async (t) => {
  const api = await startApi()
  t.after(() => api.server.close())
  const { json } = await getList(api, { incomeStatus: '1' })
  assert.ok(json.data.custList.every((r) => r.rangeAccIncomeRate > 0))
})

test('getCustWithIncome：incomeRateRange=5 → 收益率 ≥40', async (t) => {
  const api = await startApi()
  t.after(() => api.server.close())
  const { json } = await getList(api, { incomeRateRange: '5' })
  assert.ok(json.data.custList.length > 0)
  assert.ok(json.data.custList.every((r) => r.rangeAccIncomeRate >= 40))
})

test('getCustWithIncome：custGrades=5 → 全部私行客户', async (t) => {
  const api = await startApi()
  t.after(() => api.server.close())
  const { json } = await getList(api, { custGrades: '5' })
  assert.ok(json.data.custList.every((r) => r.gradeName === '私行客户'))
})

test('getCustWithIncome：orderType=4 倒序 → 总资产降序；升序反之', async (t) => {
  const api = await startApi()
  t.after(() => api.server.close())
  const desc = (await getList(api, { orderType: '4', orderRule: '2' })).json.data.custList
  const asc = (await getList(api, { orderType: '4', orderRule: '1' })).json.data.custList
  const num = (r) => Number(String(r.totalWealth).replace(/,/g, ''))
  assert.ok(num(desc[0]) >= num(desc[desc.length - 1]))
  assert.ok(num(asc[0]) <= num(asc[asc.length - 1]))
})

test('getCustWithIncome：orderRangeTypeCd 独立生效（分家口径）——排序参照周期改变顺序', async (t) => {
  const api = await startApi()
  t.after(() => api.server.close())
  // 取 shift 不同的两档（(7*7)%5=4 vs (3*7)%5=1），避免演示系数撞车假阴性
  const a = (await getList(api, { orderRangeTypeCd: '7', orderType: '2' })).json.data.custList
  const b = (await getList(api, { orderRangeTypeCd: '3', orderType: '2' })).json.data.custList
  const rates = (l) => l.map((r) => r.rangeAccIncomeRate).join(',')
  assert.notEqual(rates(a), rates(b), '不同排序参照周期应产出不同顺序')
})

test('getCustWithIncome：分页 currentPage=2/pageSize=10 → 第二页切片', async (t) => {
  const api = await startApi()
  t.after(() => api.server.close())
  const all = (await getList(api, { pageSize: '50' })).json.data.custList
  const p2 = (await getList(api, { currentPage: '2', pageSize: '10' })).json
  assert.equal(p2.data.custList.length, 10)
  assert.deepEqual(p2.data.custList[0].custId, all[10].custId)
})

test('getCustWithIncome：dataHiding=0 → 明文姓名', async (t) => {
  const api = await startApi()
  t.after(() => api.server.close())
  const { json } = await getList(api, { dataHiding: '0' })
  assert.ok(json.data.custList.some((r) => !r.custName.includes('*')))
})

test('getUserPermission：默认三级 / ?level=4 切换 / 非法回落三级', async (t) => {
  const api = await startApi()
  t.after(() => api.server.close())
  const d = await (await fetch(`${api.base}/api/asset/incomeCenter/getUserPermission`)).json()
  assert.deepEqual(d.data, { permissionLevel: 3, permissionDesc: '三级' })
  const l4 = await (await fetch(`${api.base}/api/asset/incomeCenter/getUserPermission?level=4`)).json()
  assert.equal(l4.data.permissionLevel, 4)
  const bad = await (await fetch(`${api.base}/api/asset/incomeCenter/getUserPermission?level=7`)).json()
  assert.equal(bad.data.permissionLevel, 3)
})
