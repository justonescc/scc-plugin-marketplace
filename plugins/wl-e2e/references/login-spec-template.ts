/**
 * 首次登录落盘 spec 模板（多角色）— `/wl-e2e:init` 按项目 config 生成到 <e2e_root>/<test_dir>/auth/login.spec.ts
 * （1.0.0 起。模板中 `<...>` 占位符由 init 替换为 config 值；不含任何明文凭据——每个角色的凭据从 .env.e2e.local 运行期读取。
 *   本模板对 `login.flow` 不敏感：成功判定调 fixture 导出的 `isLoginComplete`，由 init 选的 fixture 模板决定
 *   （local → 离开 /login；sso → 回到被测 origin 且离开回调页）。init 不要在这里改写判定表达式）
 *
 * 职责：按 config login.accounts[] 逐角色从干净会话出发跑一次真实登录，成功后把 storageState 落盘到该角色自己的文件
 * （.auth/<ROLE>.json）；之后业务 spec 由 fixtures/session.ts 按角色自动注入登录态，不再各自登录。
 * 单账号项目（accounts 为空）init 生成一个默认角色，沿用 login.username / password / storage_state。
 * 同时也是 E2E 冒烟：能跑通说明 被测环境 / 各角色凭据 / 浏览器 / Node 全部就位。
 *
 * 用法（在 e2e_root 下，Node ≥18）：npm run e2e -- auth --reporter=line
 * 令牌过期（refresh-token 轮换）→ 删掉 .auth/*.json 重跑本 spec。
 */
import { expect, test } from '@playwright/test'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { isLoginComplete, login, TOKEN_KEYS } from '<fixtures.auth.import>'

/** 从 auth/ 目录到 e2e_root 的相对路径（init 按 test_dir 深度填：test_dir="." → '..'；tests/e2e → '../..'） */
const E2E_ROOT = path.resolve(__dirname, '<e2e_root.from_auth>')

/** 角色清单（config: login.accounts[]，init 替换）：name / 凭据 env 变量名 / 登录态文件（相对 e2e_root） */
const ACCOUNTS = [
  { name: 'A', env: { tenant: 'E2E_A_TENANT', username: 'E2E_A_USERNAME', password: 'E2E_A_PASSWORD' }, storageState: '.auth/A.json' },
  { name: 'B', env: { tenant: 'E2E_B_TENANT', username: 'E2E_B_USERNAME', password: 'E2E_B_PASSWORD' }, storageState: '.auth/B.json' },
] as const

// 本 spec 自身必须从干净会话开始：显式空 storageState，覆盖任何全局注入
test.use({ storageState: { cookies: [], origins: [] } })

for (const acc of ACCOUNTS) {
  test(`角色 ${acc.name}：账号密码登录并落盘 ${acc.storageState}`, async ({ page }) => {
    const required = (key: string): string => {
      const v = process.env[key]
      if (!v) throw new Error(`角色 ${acc.name} 缺少 ${key}（检查 ${E2E_ROOT} 下 .env.e2e.local）`)
      return v
    }
    const storagePath = path.resolve(E2E_ROOT, acc.storageState)
    const tenant = acc.env.tenant ? process.env[acc.env.tenant] || '' : ''

    await login(page, {
      tenant,
      username: required(acc.env.username),
      password: required(acc.env.password),
      storagePath,
    })

    // 成功判定 1：由 fixture 的 isLoginComplete 定义（config: login.flow）
    await expect(page).toHaveURL(isLoginComplete)

    // 成功判定 2：落盘文件含 token key（config: login.token_keys；空数组则只做判定 1）
    const state = JSON.parse(readFileSync(storagePath, 'utf-8')) as {
      origins: { origin: string; localStorage: { name: string; value: string }[] }[]
    }
    const names = state.origins.flatMap((o) => o.localStorage.map((kv) => kv.name))
    for (const key of TOKEN_KEYS) {
      expect(names, `角色 ${acc.name} 的 storageState 应包含 localStorage.${key}`).toContain(key)
    }
  })
}
