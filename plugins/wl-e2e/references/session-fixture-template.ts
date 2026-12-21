/**
 * 共享浏览器会话 fixture 模板 — `/wl-e2e:init` 生成到 <e2e_root>/<test_dir>/fixtures/session.ts
 * （1.0.0 起。模板中 `<...>` 占位符由 init 按 config 替换；本文件不含凭据——登录态由 auth/login.spec.ts 落盘，这里只读文件）
 *
 * 设计（用户裁决 2026-12-21）：
 *   1. 整次运行只开一个浏览器进程：Playwright 的 `browser` fixture 是 worker 级，workers=1 → 一个进程跑完所有用例
 *   2. 一角色一窗口：每个角色（config login.accounts[].name）在同一个 browser 里各开一个 context + page，首次用到时创建、
 *      之后全程复用；用例之间不关闭、不新开。`E2E_SHARE_BROWSER=0` 可退回「每用例新开」模式排查问题
 *   3. 业务 spec 一律从本文件导入 test / expect，**不要**从 @playwright/test 导入——否则拿到的是内置的「每用例新 context」page
 *   4. 默认 `page` = DEFAULT_ROLE 的窗口；其他角色用 `await pages('<ROLE>')`；多角色联动用例严格按用例步骤顺序依次操作各角色窗口，
 *      禁止把不同角色的步骤 Promise.all 并行（角色之间有先后依赖，顺序错了结果就错）
 *   5. 每条用例开头调 `openModule(page, 路由)`：先 about:blank 再进目标路由——storageState 会在每次文档加载时重新注入
 *      localStorage，这样拿到干净的 SPA store，不受上一条用例残留的弹窗 / 页签影响；用例结尾不 close、不清数据（数据保留，
 *      只有删除类用例本身会删自己造的数据）
 *
 * 用法（业务 spec 内）：
 *   import { test, expect, openModule } from '../fixtures/session'
 *   test('xxx', async ({ page, pages }) => {
 *     await openModule(page, '/#/tender-center/project')     // 默认角色
 *     const pageB = await pages('B')                         // 其他角色的窗口（首次调用时打开，之后复用）
 *     await openModule(pageB, '/#/tender-bid/bidding')
 *   })
 *   接口直调（cookie 会话）：`const api = await apiAs('B')`；token 在 localStorage/header 的项目按 fetchWithAuth 类助手从页面取 token。
 */

import { request, test as base, expect as baseExpect, type Browser, type BrowserContext, type Page } from '@playwright/test'
import fs from 'node:fs'
import path from 'node:path'
import { loadRoles } from './roles'

/* ---------- 路径基准：e2e_root（按本文件位置向上，不受启动 cwd 影响） ---------- */

/** 从 fixtures/ 目录到 e2e_root 的相对路径（init 按 test_dir 深度填：test_dir="." → '..'；tests/e2e → '../..'） */
const E2E_ROOT = path.resolve(__dirname, '<e2e_root.from_fixtures>')
const LOCAL_ENV_FILE = path.join(E2E_ROOT, '.env.e2e.local')

// 轻量 .env.e2e.local 读取（无 dotenv 依赖；进程环境变量优先）
function loadLocalEnv(file = LOCAL_ENV_FILE): void {
  try {
    const text = fs.readFileSync(file, 'utf-8')
    for (const line of text.split('\n')) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/)
      if (m && !(m[1] in process.env)) process.env[m[1]] = m[2]
    }
  } catch {
    /* 文件不存在则只用进程环境变量 */
  }
}
loadLocalEnv()

/** 被测前端入口 origin（唯一来源：e2e_root/.env.e2e.local 的 E2E_BASE_URL；config login.url 仅作文档记录）。
 *  地址不设硬编码兜底：init 扫描值可能不准，强制走 env 由用户核对。 */
const BASE_URL = process.env.E2E_BASE_URL || ''
if (!BASE_URL) throw new Error('缺少 E2E_BASE_URL：请在 e2e_root/.env.e2e.local 配置被测前端入口 origin（init 扫描值仅供参考，请核对）')
const VIEWPORT = { width: 1440, height: 900 }

/* ---------- 角色清单（运行期从 config 读取，1.0.1：加角色不用重跑 init；1.1.0：登录态路径按目标库分 .auth/<db>/，roles.ts 已替换 <DB>） ---------- */

const { roles: ROLE_DEFS, defaultRole, db: ACTIVE_DB } = loadRoles()
/** 键 = 角色 name；值 = 该角色登录态文件绝对路径（已含当前库目录）。accounts 为空时只有 DEFAULT 一个角色 */
export const ROLES: Record<string, string> = Object.fromEntries(ROLE_DEFS.map((r) => [r.name, r.storageState]))
export type Role = string

/** 本次运行的目标库（`E2E_DB_DATABASE`，留空 = config db_verify.default）：登录态与 DB 直查都对准它 */
export const DB = ACTIVE_DB

/** 默认角色（config login.accounts[0].name；为空时为 DEFAULT）：`page` fixture 给的就是它的窗口 */
export const DEFAULT_ROLE: Role = defaultRole

/** false → 退回 Playwright 默认「每用例新 context」（排查共享模式问题时用；env E2E_SHARE_BROWSER=0） */
export const SHARE_BROWSER = process.env.E2E_SHARE_BROWSER !== '0'

export function roleStoragePath(role: Role): string {
  const abs = ROLES[role]
  if (!abs) throw new Error(`未知角色「${role}」，可用：${Object.keys(ROLES).join(' / ')}（加角色：改 config login.accounts 后重跑 npm run e2e -- auth）`)
  return abs
}

/* ---------- 会话管理：一角色一窗口，worker 级缓存 ---------- */

type Session = { context: BrowserContext; page: Page }
const sessions = new Map<Role, Session>()

async function newSession(browser: Browser, role: Role, reuse: boolean): Promise<Session> {
  if (reuse) {
    const cached = sessions.get(role)
    if (cached && !cached.page.isClosed()) return cached
  }
  const state = roleStoragePath(role)
  if (!fs.existsSync(state)) {
    throw new Error(`角色 ${role} 的登录态不存在：${state}。先在 e2e_root 下跑 npm run e2e -- auth`)
  }
  const context = await browser.newContext({ storageState: state, baseURL: BASE_URL, viewport: VIEWPORT })
  const page = await context.newPage()
  const session = { context, page }
  if (reuse) sessions.set(role, session)
  return session
}

async function disposeAll(): Promise<void> {
  for (const s of sessions.values()) await s.context.close().catch(() => {})
  sessions.clear()
}

/** 在窗口上打开模块路由：先离开应用（about:blank）再进目标路由，让 storageState 重新注入、SPA store 重建；顺带清掉上一条用例的 mock 路由 */
export async function openModule(page: Page, route: string): Promise<void> {
  await page.unrouteAll({ behavior: 'ignoreErrors' }).catch(() => {})
  await page.goto('about:blank')
  await page.goto(new URL(route, BASE_URL).href)
  await page.waitForLoadState('domcontentloaded')
}

/** 按角色建一个接口直调上下文（带该角色的 cookie；token 在 localStorage/header 的项目请走页面内 fetch 助手） */
export async function apiAs(role: Role) {
  return request.newContext({ storageState: roleStoragePath(role), baseURL: BASE_URL })
}

/* ---------- fixtures ---------- */

type PagesFn = (role: Role) => Promise<Page>

/** 共享模式：worker 级——整个 worker（workers=1 即整次运行）共用一个 browser，角色窗口缓存复用，worker 结束统一关闭 */
async function useSharedPages({ browser }: { browser: Browser }, use: (fn: PagesFn) => Promise<void>) {
  await use(async (role) => (await newSession(browser, role, true)).page)
  await disposeAll()
}

/** 非共享模式：test 级——每条用例新建角色窗口，用例结束关闭（Playwright 默认行为） */
async function usePerTestPages({ browser }: { browser: Browser }, use: (fn: PagesFn) => Promise<void>) {
  const opened: BrowserContext[] = []
  await use(async (role) => {
    const s = await newSession(browser, role, false)
    opened.push(s.context)
    return s.page
  })
  for (const c of opened) await c.close().catch(() => {})
}

/** 默认角色的窗口；用例结束只清 mock 路由，不关页面 */
async function useDefaultPage({ pages }: { pages: PagesFn }, use: (p: Page) => Promise<void>) {
  const page = await pages(DEFAULT_ROLE)
  await use(page)
  await page.unrouteAll({ behavior: 'ignoreErrors' }).catch(() => {})
}

// 两条类型约束（Playwright 1.60 实测）：① worker 级 fixture 要放在 extend 的第二个类型参数 W 里，`{ scope: 'worker' }` 才被接受；
// ② `[fn, { scope }]` 元组必须内联在 base.extend 里（单独赋给常量会丢失上下文类型，tsc 报联合数组不可赋给 TestFixture）
export const test = SHARE_BROWSER
  ? base.extend<{}, { pages: PagesFn }>({ pages: [useSharedPages, { scope: 'worker' }], page: useDefaultPage })
  : base.extend<{ pages: PagesFn }>({ pages: usePerTestPages, page: useDefaultPage })
export const expect = baseExpect
