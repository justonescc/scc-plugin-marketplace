/**
 * 首次登录落盘 spec（按角色 × 目标库，运行期取清单）— `/wl-e2e:init` 生成到 <e2e_root>/<test_dir>/auth/login.spec.ts
 * （`<...>` 占位符由 init 替换为 config 值；不含任何明文凭据——角色清单与凭据变量名运行期从 config 经 fixtures/roles.ts 读取，
 *   实值从 .env.e2e.local 读。本模板对 `login.flow` 不敏感：成功判定调 fixture 导出的 `isLoginComplete`，由 init 选的 fixture
 *   模板决定（local → 离开 /login；sso → 回到被测 origin 且离开回调页），init 不要改写判定表达式）
 *
 * 职责：对 config `login.accounts[]` 里的每个角色（为空时是单角色 DEFAULT）从干净会话出发跑一次真实登录，成功后把 storageState
 *   落盘到该角色自己的文件（1.1.0 起按目标库分目录：`.auth/<DB>/<ROLE>.json`）；之后业务 spec 由 fixtures/session.ts 按角色自动注入登录态，
 *   不再各自登录。同时也是 E2E 冒烟：能跑通说明 被测环境 / 各角色凭据 / 浏览器 / Node 全部就位。
 *   1.1.0：凭据按库分套——`E2E_DB_DATABASE=preprod npm run e2e -- auth` 用预发布库那组账号登录、落 `.auth/preprod/`，DB 直查也连预发布库。
 *
 * 用法（在 e2e_root 下，Node ≥18）：npm run e2e -- auth --reporter=line          # 默认库（config db_verify.default）
 *      切库：E2E_DB_DATABASE=preprod npm run e2e -- auth --reporter=line          # 预发布库那组账号 + 登录态 + DB
 * 加角色 / 令牌过期 → 改好 config 与 .env.e2e.local 后重跑本 spec（可加 -g "角色 B" 或 -g "库 preprod" 只跑一部分）。
 */
import { expect, test } from '@playwright/test'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { isLoginComplete, login, TOKEN_KEYS } from '<fixtures.auth.import>'
import { loadRoles } from '<fixtures.import>/roles'

/** 角色清单（运行期从 config 读取；第一项为默认角色）与本次目标库 */
const { roles, db: ACTIVE_DB } = loadRoles()

// 本 spec 自身必须从干净会话开始：显式空 storageState，覆盖任何全局注入
test.use({ storageState: { cookies: [], origins: [] } })

for (const role of roles) {
  const label = role.desc ? `${role.name}（${role.desc}）` : role.name
  test(`角色 ${label}（库 ${ACTIVE_DB}）：登录并落盘 ${path.basename(path.dirname(role.storageState))}/${path.basename(role.storageState)}`, async ({ page }) => {
    const required = (key: string): string => {
      const v = process.env[key]
      if (!v) throw new Error(`角色 ${role.name} 缺少 ${key}（检查 e2e_root 下 .env.e2e.local 的「${ACTIVE_DB}」那组）`)
      return v
    }
    const tenant = role.env.tenant ? process.env[role.env.tenant] || '' : role.tenantLiteral ?? ''

    await login(page, {
      tenant,
      username: required(role.env.username),
      password: required(role.env.password),
      storagePath: role.storageState,
    })

    // 成功判定 1：由 fixture 的 isLoginComplete 定义（config: login.flow）
    await expect(page).toHaveURL(isLoginComplete)

    // 成功判定 2：落盘文件含 token key（config: login.token_keys；空数组则只做判定 1）
    const state = JSON.parse(readFileSync(role.storageState, 'utf-8')) as {
      origins: { origin: string; localStorage: { name: string; value: string }[] }[]
    }
    const names = state.origins.flatMap((o) => o.localStorage.map((kv) => kv.name))
    for (const key of TOKEN_KEYS) {
      expect(names, `角色 ${role.name} 的 storageState 应包含 localStorage.${key}`).toContain(key)
    }
  })
}
