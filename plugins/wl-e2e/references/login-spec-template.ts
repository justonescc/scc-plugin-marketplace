/**
 * 首次登录落盘 spec 模板 — `/wl-e2e:init` 按项目 config 生成到 <e2e_root>/<test_dir>/auth/login.spec.ts
 * （本文件是模板：`<...>` 占位符由 init 替换为 config 值；不含任何明文凭据。
 *   本模板对 `login.flow` 不敏感：成功判定调 fixture 导出的 `isLoginComplete`，由 init 选的 fixture 模板决定
 *   （local → 离开 /login；sso → 回到被测 origin 且离开回调页）。init 不要在这里改写判定表达式）
 *
 * 职责：从干净会话出发跑一次真实登录，成功后把 storageState 落盘到 <login.storage_state>；
 * 之后业务 spec 由 playwright.config.ts 自动注入登录态，不再各自登录。
 * 同时也是 E2E 冒烟：能跑通说明 被测环境 / 凭据 / 浏览器 / Node 全部就位。
 *
 * 用法（在 e2e_root 下，Node ≥18）：npm run e2e -- auth --reporter=line
 * 令牌过期（refresh-token 轮换）→ 删掉 <login.storage_state> 重跑本 spec。
 */
import { expect, test } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { isLoginComplete, login, STORAGE_STATE_PATH, TOKEN_KEYS } from '<fixtures.auth.import>'

// 本 spec 自身必须从干净会话开始：显式空 storageState，覆盖 playwright.config.ts 的全局注入
test.use({ storageState: { cookies: [], origins: [] } })

test('账号密码登录并落盘 storageState', async ({ page }) => {
  await login(page)

  // 成功判定 1：由 fixture 的 isLoginComplete 定义（config: login.flow）——
  //   local：URL 离开 /login（hash / history 路由都适用）；sso：URL 回到被测前端 origin 且已离开回调页
  await expect(page).toHaveURL(isLoginComplete)

  // 成功判定 2：落盘文件含 token key（config: login.token_keys；空数组则只做判定 1）
  const state = JSON.parse(readFileSync(STORAGE_STATE_PATH, 'utf-8')) as {
    origins: { origin: string; localStorage: { name: string; value: string }[] }[]
  }
  const names = state.origins.flatMap((o) => o.localStorage.map((kv) => kv.name))
  for (const key of TOKEN_KEYS) {
    expect(names, `storageState 应包含 localStorage.${key}`).toContain(key)
  }
})
