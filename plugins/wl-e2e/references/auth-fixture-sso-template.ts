/**
 * 登录 fixture 模板 · SSO 流 — `/wl-e2e:init` 在 config `login.flow: sso` 时按本模板生成到 `<e2e_root>/<test_dir>/fixtures/auth.ts`
 * （本文件是模板：`<...>` 占位符由 init 替换为 config 实际值，凭据一律运行期读取，不入库。
 *   `login.flow: local`（本地账号密码直登）用 auth-fixture-template.ts，不要用本文件）
 *
 * 适用链路（init Step 1 B9 探测，monorepo 试点实测：Vue 2 service-web + Vue 3 统一登录门户）：
 *   1. 打开被测前端入口（.env.e2e.local 的 E2E_LOGIN_URL）→ 路由守卫发现未登录 → location.href 跳门户（SSOLogin() 一类函数，
 *      目标 = 门户 <login.sso.portal_host> + /sso?redirectUri=<被测 origin><login.sso.callback_path>&clientId=...）
 *   2. 门户渲染自己的登录表单（UI 库可能与被测前端不同，见 <login.sso.portal_ui_lib>）：
 *      账号 + 密码 + ★必做步骤 <login.sso.pre_submit>（如勾《用户协议》，不做则登录按钮 :disabled）→ 点登录
 *   3. 门户校验通过 → 携 code 回调被测前端 <login.sso.callback_path>（如选公司页）→ 执行 <login.sso.callback_action>
 *      （如点第一张公司卡片）→ 进入系统（token 由被测前端的回调页用 code 换取后存 localStorage）
 *
 * 与 local 模板的本质差异（每条都对应链路上一个节点，不要改回「离开 /login 即成功」）：
 *   - goto 入口后必须先等 URL 到门户域再操作（goto 返回时可能还在被测前端，表单尚未渲染）
 *   - 清 localStorage / reload 作用在门户域（存量门户令牌会让 /sso 自动回调跳过表单）
 *   - 点登录前要做 pre_submit（勾协议等），否则按钮 disabled
 *   - ★ 全程 URL 不经过 /login：初始 URL 就不含 /login，「离开 /login」会在 goto 后立即误判成功。
 *     成功判定 = URL 回到被测前端 origin（离开门户）；回调页操作后再断言离开 callback_path
 *   - 被测前端的 localStorage / token 在回调后才写入，storageState 必须在回调页操作完成后落盘
 *
 * 设计要点（与 local 模板一致）：
 *   1. 凭据从 process.env / <e2e_root>/.env.e2e.local 读取 —— 模板与生成的 spec 里都不出现明文；
 *      判空用 `||` 不用 `??`：init 生成的骨架是 `KEY=`（空字符串），`??` 拦不住
 *   2. 所有路径按本文件位置解析（`__dirname`），不依赖 playwright 的启动 cwd
 *   3. 登录失败先到先得：成功信号先出现即成功；错误提示先出现则带着文案失败，不干等 30s 超时
 *   4. 门户额外步骤（滑块/验证码）→ 在 extraLoginSteps() 里实现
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

/** 被测前端入口（唯一来源：e2e_root/.env.e2e.local 的 E2E_LOGIN_URL；config login.url 仅作文档记录）——守卫自动跳门户，不要直接写门户 URL（带 clientSecret 不能入库）。
 *  地址不设硬编码兜底：init 扫描值可能不准，强制走 env 由用户核对。 */
export const LOGIN_URL = process.env.E2E_LOGIN_URL || ''

/** 被测前端 origin：登录成功后 URL 回到这里（被测前端的 localStorage / token 也在这里）。
 *  空地址时给占位 origin，让模块可加载；login() 里会先校验 E2E_LOGIN_URL 非空再 goto。 */
export const APP_ORIGIN = LOGIN_URL ? new URL(LOGIN_URL).origin : 'http://localhost.invalid'

/** 门户域（config: login.sso.portal_host）：fixture goto 入口后 waitForURL 到此域再操作 */
const SSO_PORTAL_HOST = '<login.sso.portal_host>'

/** 回调页路径（config: login.sso.callback_path，如 /selectCard；空 = 门户直接回调进系统，无需操作） */
const CALLBACK_PATH = '<login.sso.callback_path>'

/** 回调页要点击的元素（config: login.sso.callback_action，如 .company；空 = 无） */
const CALLBACK_ACTION = '<login.sso.callback_action>'

/** 表单字段定位（config: login.fields.*）——门户表单的定位器，不是被测前端本地 login.vue 的 */
const TENANT_INPUT = '<login.fields.tenant>'
const USERNAME_INPUT = '<login.fields.username>'
const PASSWORD_INPUT = '<login.fields.password>'

/** 登录按钮（config: login.submit_button）— el-button 渲染为 <button type="button">，不是 type=submit，按 class/文案定位 */
const SUBMIT_BUTTON = '<login.submit_button>'

/** 点登录前的必做步骤（config: login.sso.pre_submit）：每项一个定位器。元素内含 checkbox → 按「确保勾选」处理
 *  （已勾不再点，避免取消）；否则直接 click。典型：['.el-checkbox']（勾《用户协议》，不做则登录按钮 :disabled） */
const PRE_SUBMIT: string[] = <login.sso.pre_submit>

/** 门户登录失败时的错误提示节点（config: login.sso.error_toast；按门户 UI 库 <login.sso.portal_ui_lib> 定）：
 *  element-ui / element-plus → '.el-message--error, .el-notification'；ant-design-vue → '.ant-message-error, .ant-notification-notice-error'；
 *  naive-ui → '.n-message--error-type'。没有错误提示组件的门户留空字符串即退化为纯等 URL。 */
const ERROR_TOAST_SELECTOR = '<login.sso.error_toast>'

/** 登录成功后 localStorage 应出现的 token key（config: login.token_keys；空数组 = 不断言） */
export const TOKEN_KEYS: string[] = <login.token_keys>

/* ---------- 目标库（1.1.0）：不传参时默认用哪组凭据、登录态落哪个目录；login.spec 按角色显式传参时不走这里 ---------- */

/** 当前目标库（config: db_verify.default；运行期 E2E_DB_DATABASE 覆盖）→ 小写拼路径、大写拼 env 变量名 */
const DB = (process.env.E2E_DB_DATABASE || '<db_verify.default>').trim().toLowerCase()
const DB_ENV = DB.toUpperCase()

/** 登录态存储文件（config: login.storage_state，相对 e2e_root；`<DB>` 已替换为当前库；确保所在目录已 gitignore） */
export const STORAGE_STATE_PATH = path.resolve(E2E_ROOT, '<login.storage_state>'.replace(/<DB>/g, DB))

/* ---------- 成功判定（login spec 与本 fixture 共用，避免两边判定不一致） ---------- */

/** 登录完成 = URL 回到被测前端 origin（离开门户），且回调页（若有）已操作完、URL 离开 callback_path。
 *  不看 /login：SSO 链路全程不经过它。 */
export function isLoginComplete(url: URL): boolean {
  if (url.origin !== APP_ORIGIN) return false
  return CALLBACK_PATH ? !url.pathname.startsWith(CALLBACK_PATH) : true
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

  if (!LOGIN_URL) throw new Error('缺少 E2E_LOGIN_URL：请在 e2e_root/.env.e2e.local 配置被测前端入口（init 扫描值仅供参考，请核对）')

  // 1. 打开被测前端入口：守卫发现未登录 → location.href 跳门户。等到 URL 落在门户域再操作
  //    （goto 返回时可能还在被测前端，表单尚未渲染）
  await page.goto(LOGIN_URL)
  await page.waitForURL((u) => u.href.includes(SSO_PORTAL_HOST), { timeout: 30_000 })
  await page.waitForLoadState('domcontentloaded')

  // 存量门户令牌（过期 / 已轮换）会让 /sso 自动回调跳过表单，登录表单永不出现。
  // 统一：清门户 localStorage + reload 强制重读（门户多为 hash 路由，reload 保留 #/sso?redirect=... 参数）
  await page.evaluate(() => localStorage.clear())
  await page.reload()

  // 2. 用户名输入框必定存在，先等它；租户字段按门户有无条件填写（多数 SSO 门户无租户输入框，租户由门户 env 决定，TENANT_INPUT 为空直接跳过）
  await page.locator(USERNAME_INPUT).waitFor({ state: 'visible', timeout: 15_000 })
  if (TENANT_INPUT) {
    const tenantInput = page.locator(TENANT_INPUT)
    if ((await tenantInput.count()) > 0) {
      if (!tenant) throw new Error(`门户登录页要求租户/企业名称但缺少 E2E_${DB_ENV}_TENANT`)
      await tenantInput.fill(tenant)
    }
  }
  await page.locator(USERNAME_INPUT).fill(username)
  await page.locator(PASSWORD_INPUT).fill(password)

  // 3. 必做步骤（勾协议等）+ 门户额外步骤（滑块/验证码）
  await ensurePreSubmit(page)
  await extraLoginSteps(page, maxRetries)

  // 4. 点登录
  await page.locator(SUBMIT_BUTTON).first().click()

  // 5. 先到先得：URL 回到被测前端 origin（即离开门户）即过了门户校验；错误提示先出现则带着文案失败，避免干等超时
  const backToApp = page.waitForURL((u) => u.origin === APP_ORIGIN, { timeout: 30_000 }).then(() => 'url' as const)
  const errorToast = ERROR_TOAST_SELECTOR
    ? page.locator(ERROR_TOAST_SELECTOR).first().waitFor({ state: 'visible', timeout: 30_000 }).then(() => 'error' as const)
    : new Promise<'error'>(() => { /* 无错误提示节点：永不胜出，只等 URL */ })
  const winner = await Promise.race([backToApp, errorToast])
  if (winner === 'error') {
    const text = await page.locator(ERROR_TOAST_SELECTOR).first().innerText()
    throw new Error(`登录失败：门户提示「${text}」（检查 E2E_${DB_ENV}_TENANT / E2E_${DB_ENV}_USERNAME / E2E_${DB_ENV}_PASSWORD，即 .env.e2e.local 的「${DB}」那组）`)
  }

  // 6. 回调页（若有）：执行 callback_action 后等 URL 离开 callback_path
  await handleCallbackPage(page)

  // 7. 被测前端的 token 在回调完成后才写入 storageState，必须在 handleCallbackPage 之后落盘
  if (saveState) {
    await fs.mkdir(path.dirname(storagePath), { recursive: true })
    await page.context().storageState({ path: storagePath })
  }
}

/** 点登录前的必做步骤（config: login.sso.pre_submit）：含 checkbox 的元素确保勾选，其余直接 click */
async function ensurePreSubmit(page: Page): Promise<void> {
  for (const selector of PRE_SUBMIT) {
    const target = page.locator(selector).first()
    if ((await target.count()) === 0) continue
    const checkbox = target.locator('input[type="checkbox"]')
    if ((await checkbox.count()) > 0) {
      // 组件库的原生 checkbox 视觉隐藏，用 click 整个 label 的方式勾选；已勾选再点会取消，先判断状态
      if (!(await checkbox.isChecked())) await target.click()
    } else {
      await target.click()
    }
  }
}

/** 门户额外登录步骤（无则空实现；init 检测到门户有滑块/验证码时在此生成骨架） */
async function extraLoginSteps(_page: Page, _maxRetries: number): Promise<void> {
  /* 空实现：账号密码直登 */
}

/** 回调页处理（config: login.sso.callback_path / callback_action）：门户校验通过后回调到被测前端的页面，
 *  典型是选公司页——点第一张卡片；账号只属一家公司时门户可能已自动跳过，按 URL 判断 */
async function handleCallbackPage(page: Page): Promise<void> {
  if (!CALLBACK_PATH) return
  const onCallbackPage = () => new URL(page.url()).pathname.startsWith(CALLBACK_PATH)
  if (!onCallbackPage()) return

  if (CALLBACK_ACTION) {
    await page.locator(CALLBACK_ACTION).first().click()
  }
  await page.waitForURL((u) => !u.pathname.startsWith(CALLBACK_PATH), { timeout: 30_000 })
}
