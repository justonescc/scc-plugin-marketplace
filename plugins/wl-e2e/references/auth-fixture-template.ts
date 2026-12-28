/**
 * 登录 fixture 模板 · 本地直交流 — `/wl-e2e:init` 在 config `login.flow: local` 时按本模板生成到 `<e2e_root>/<test_dir>/fixtures/auth.ts`
 * （本文件是模板：`<...>` 占位符由 init 替换为 config 实际值，凭据一律运行期读取，不入库。
 *   被测前端跳外部门户登录的 SSO 项目（`login.flow: sso`）用 auth-fixture-sso-template.ts，不要用本文件——
 *   本模板的成功判定是「URL 离开 /login」，SSO 链路不经过 /login 会立即误判）
 *
 * 设计要点（ERP 试点 + monorepo 试点实测）：
 *   1. 凭据从 process.env / <e2e_root>/.env.e2e.local 读取 —— 模板与生成的 spec 里都不出现明文；
 *      判空用 `||` 不用 `??`：init 生成的骨架是 `KEY=`（空字符串），`??` 拦不住
 *   2. 所有路径按本文件位置解析（`__dirname`），不依赖 playwright 的启动 cwd
 *   3. hash 路由 goto 不重载文档、存量过期令牌会把 /login 异步弹回主页 → 统一「清 localStorage + reload」
 *   4. 登录成功后落盘 storageState（storageState 方案），playwright.config 检测到文件后自动注入
 *   5. 登录失败先到先得：离开 /login 即成功；错误提示先出现则带着文案失败，不干等 30s 超时
 *   6. 项目有额外登录步骤（滑块/验证码/租户下拉）→ 在 extraLoginSteps() 里实现
 *
 * 用法（业务 spec 内）：
 *   import { login, STORAGE_STATE_PATH } from '../fixtures/auth'
 *   await login(page)                        // 完整登录 + 落盘登录态
 *   await login(page, { saveState: false })  // 只登录不落盘
 */

import { readFileSync } from 'node:fs'
import fs from 'node:fs/promises'
import path from 'node:path'
import type { Page } from '@playwright/test'

/* ---------- 路径基准：e2e_root（按本文件位置向上，不受启动 cwd 影响） ---------- */

/** 从 fixtures/ 目录到 e2e_root 的相对路径（init 按 test_dir 深度填：test_dir="." → '..'；tests/e2e → '../..'） */
const E2E_ROOT = path.resolve(__dirname, '<e2e_root.from_fixtures>')

/** 登录态存储文件 STORAGE_STATE_PATH 在 loadLocalEnv() 之后定义（1.1.0 路径含 <DB>，按 E2E_DB_DATABASE 替换），见下方「目标库」段 */

/** 本地凭据文件（config 中 ${E2E_*} 的实值所在；e2e_root/.env.e2e.local，已 gitignore） */
const LOCAL_ENV_FILE = path.join(E2E_ROOT, '.env.e2e.local')

/* ---------- 运行期凭据（禁止在此出现明文） ---------- */

// 轻量 .env.e2e.local 读取（无 dotenv 依赖；进程环境变量优先）
function loadLocalEnv(file = LOCAL_ENV_FILE): void {
  try {
    const text = readFileSync(file, 'utf-8')
    for (const line of text.split('\n')) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/)
      if (m && !(m[1] in process.env)) process.env[m[1]] = m[2]
    }
  } catch {
    /* 文件不存在则只用进程环境变量 */
  }
}
loadLocalEnv()

export interface LoginOptions {
  tenant?: string
  username?: string
  password?: string
  /** 登录成功后是否保存 storageState */
  saveState?: boolean
  /** 登录态落盘路径；默认 config 的 login.storage_state。多角色项目由 login spec 为每个角色指定自己的文件（如 .auth/A.json） */
  storagePath?: string
  /** 额外登录步骤最大尝试次数（滑块/验证码识别失败自动重试） */
  maxRetries?: number
}

/* ---------- 从 config 映射的常量（init 替换） ---------- */

/** 登录页地址（唯一来源：e2e_root/.env.e2e.local 的 E2E_LOGIN_URL；config login.url 仅作文档记录，不参与运行）。
 *  地址不设硬编码兜底：init 扫描出的地址可能不准（如把 OSS 桶直连当 Web 入口），强制走 env 由用户核对。 */
export const LOGIN_URL = process.env.E2E_LOGIN_URL || ''

/** 表单字段定位（config: login.fields.*） */
const TENANT_INPUT = '<login.fields.tenant>'
const USERNAME_INPUT = '<login.fields.username>'
const PASSWORD_INPUT = '<login.fields.password>'

/** 登录按钮（config: login.submit_button）— el-button 渲染为 <button type="button">，不是 type=submit，按 class/文案定位 */
const SUBMIT_BUTTON = '<login.submit_button>'

/** 登录失败时页面的错误提示节点：element-ui / element-plus 用下面这个；
 *  ant-design-vue → '.ant-message-error, .ant-notification-notice-error'；naive-ui → '.n-message--error-type'。
 *  按项目 ui_lib 调整；没有错误提示组件的项目留空字符串即退化为纯等 URL 离开 /login。 */
const ERROR_TOAST_SELECTOR = '.el-message--error, .el-notification'

/** 登录成功后 localStorage 应出现的 token key（config: login.token_keys；空数组 = 不断言） */
export const TOKEN_KEYS: string[] = <login.token_keys>

/* ---------- 目标库（1.1.0）：不传参时默认用哪组凭据、登录态落哪个目录；login.spec 按角色显式传参时不走这里 ---------- */

/** 当前目标库（config: db_verify.default；运行期 E2E_DB_DATABASE 覆盖）→ 小写拼路径、大写拼 env 变量名 */
const DB = (process.env.E2E_DB_DATABASE || '<db_verify.default>').trim().toLowerCase()
const DB_ENV = DB.toUpperCase()

/** 登录态存储文件（config: login.storage_state，相对 e2e_root；`<DB>` 已替换为当前库；确保所在目录已 gitignore） */
export const STORAGE_STATE_PATH = path.resolve(E2E_ROOT, '<login.storage_state>'.replace(/<DB>/g, DB))

/* ---------- 成功判定（login spec 与本 fixture 共用，避免两边判定不一致） ---------- */

/** 登录完成 = URL 离开 /login —— hash（/#/login）与 history（/login?redirect=...）路由都适用。
 *  仅适用于本地直登；SSO 项目见 auth-fixture-sso-template.ts 的 isLoginComplete（判定回到被测 origin 且离开回调页） */
export function isLoginComplete(url: URL): boolean {
  return !url.href.includes('/login')
}

/* ---------- 登录主流程 ---------- */

export async function login(page: Page, opts: LoginOptions = {}): Promise<void> {
  const {
    tenant = process.env[`E2E_${DB_ENV}_TENANT`] || '',
    username = process.env[`E2E_${DB_ENV}_USERNAME`] || (() => { throw new Error(`缺少 E2E_${DB_ENV}_USERNAME（检查 e2e_root 下 .env.e2e.local 的「${DB}」那组）`) })(),
    password = process.env[`E2E_${DB_ENV}_PASSWORD`] || (() => { throw new Error(`缺少 E2E_${DB_ENV}_PASSWORD（检查 e2e_root 下 .env.e2e.local 的「${DB}」那组）`) })(),
    saveState = true,
    storagePath = STORAGE_STATE_PATH,
    maxRetries = 5
  } = opts

  if (!LOGIN_URL) throw new Error('缺少 E2E_LOGIN_URL：请在 e2e_root/.env.e2e.local 配置被测登录页完整地址（init 扫描值仅供参考，请核对）')

  // 存量令牌（过期 / refresh-token 已轮换）会让路由守卫把 /login 异步弹回主页，登录表单永不出现。
  // 且守卫跳转是异步的，goto 返回时 url 可能仍停在 /login —— 统一：清 localStorage + reload 强制重读。
  await page.goto(LOGIN_URL)
  await page.evaluate(() => localStorage.clear())
  await page.reload()

  // 用户名输入框必定存在，先等它；租户字段按项目有无条件填写（多租户项目 tenantEnable 开启时才渲染）
  await page.locator(USERNAME_INPUT).waitFor({ state: 'visible', timeout: 15_000 })
  if (TENANT_INPUT) {
    const tenantInput = page.locator(TENANT_INPUT)
    if ((await tenantInput.count()) > 0) {
      if (!tenant) throw new Error(`登录页要求租户/企业名称但缺少 E2E_${DB_ENV}_TENANT`)
      await tenantInput.fill(tenant)
    }
  }
  await page.locator(USERNAME_INPUT).fill(username)
  await page.locator(PASSWORD_INPUT).fill(password)

  // 项目额外登录步骤（config: login.extra）——滑块验证码、短信验证码等。
  // 验证码决策树（跨项目通用）：① 先探测后端校验开关；② 后端不校验时用 page.route 放行校验接口，
  // 返回该接口真实响应包装（注意可能是裸业务响应，不是统一 CommonResult）；③ 后端开启校验则做真实识别
  // （底图与拼块小图模板匹配定位缺口 x，按人手节奏拖动）。定位器加 :visible 避开隐藏 tab 的表单副本。
  // 若额外步骤在点击「登录」之后触发（弹窗式），把 submit 放到 extraLoginSteps 之前处理。
  await extraLoginSteps(page, maxRetries)

  await page.locator(SUBMIT_BUTTON).first().click()

  // 先到先得：URL 离开 /login 即成功（hash 路由适用）；错误提示先出现则带着文案失败，避免干等超时
  const leftLogin = page.waitForURL(isLoginComplete, { timeout: 30_000 }).then(() => 'url' as const)
  const errorToast = ERROR_TOAST_SELECTOR
    ? page.locator(ERROR_TOAST_SELECTOR).first().waitFor({ state: 'visible', timeout: 30_000 }).then(() => 'error' as const)
    : new Promise<'error'>(() => { /* 无错误提示节点：永不胜出，只等 URL */ })
  const winner = await Promise.race([leftLogin, errorToast])
  if (winner === 'error') {
    const text = await page.locator(ERROR_TOAST_SELECTOR).first().innerText()
    throw new Error(`登录失败：页面提示「${text}」（检查 E2E_${DB_ENV}_TENANT / E2E_${DB_ENV}_USERNAME / E2E_${DB_ENV}_PASSWORD，即 .env.e2e.local 的「${DB}」那组）`)
  }

  if (saveState) {
    await fs.mkdir(path.dirname(storagePath), { recursive: true })
    await page.context().storageState({ path: storagePath })
  }
}

/** 额外登录步骤（无则空实现；init 检测到项目有滑块/验证码时在此生成骨架） */
async function extraLoginSteps(_page: Page, _maxRetries: number): Promise<void> {
  /* 空实现：账号密码直登 */
}
