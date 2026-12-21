/**
 * 角色清单运行期加载 — `/wl-e2e:init` 生成到 <e2e_root>/<test_dir>/fixtures/roles.ts
 * （1.0.1 起。角色不再在 init 时写死进 session.ts / login.spec.ts——init 不问角色，默认单角色；
 *   加角色 = 改 config `login.accounts[]` 一项 + `.env.e2e.local` 加 E2E_<DB>_<NAME>_* 值 + 重跑一次
 *   `npm run e2e -- auth`，不用重跑 init。`<...>` 占位符由 init 替换）
 *
 * 1.1.0 起凭据按目标库分套：config 里 `login.tenant / username / password / storage_state` 与 `accounts[].*` 的值
 *   可含 `<DB>` 占位符，本文件运行期按当前目标库替换——`E2E_DB_DATABASE`（留空 = config `db_verify.default`）
 *   → `test` | `preprod`。`${…}` 引用内替换为大写（`${E2E_<DB>_USERNAME}` → `E2E_TEST_USERNAME`），
 *   路径里替换为小写（`.auth/<DB>/storage_state.json` → `.auth/test/storage_state.json`）。
 *   被测后端某一时刻只连一个库，登录账号 / 登录态 / DB 直查三者由此对准同一个库；切库 = 切一整组。
 *   老 config 不含 `<DB>` 时行为与 1.0.x 完全一致。
 *
 * 读取：e2e_root/.claude/playwright-test.config.yaml → login.accounts[]
 *   - accounts 为空 → 单角色 DEFAULT（沿用 login.username / password / storage_state）
 *   - accounts 非空 → 每项一个角色；**第一项 = 默认角色**（`page` fixture 给它的窗口），原来的单账号也要写进 accounts[0]
 * 规则：name 大写字母开头、只含大写字母 / 数字 / 下划线；username / password 必须是 `${E2E_X}` 引用（明文直接抛错）；
 *   tenant 可以是 `${E2E_X}` 引用或字面量，留空 = 该角色无租户（单租户项目 init 留空）
 */

import fs from 'node:fs'
import path from 'node:path'
import yaml from 'yaml'

/** 从 fixtures/ 目录到 e2e_root 的相对路径（init 按 test_dir 深度填：test_dir="." → '..'；tests/e2e → '../..'） */
const E2E_ROOT = path.resolve(__dirname, '<e2e_root.from_fixtures>')
const CONFIG_FILE = path.join(E2E_ROOT, '.claude', 'playwright-test.config.yaml')
const LOCAL_ENV_FILE = path.join(E2E_ROOT, '.env.e2e.local')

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

export type DbName = 'test' | 'preprod'

export interface RoleDef {
  /** 角色键（业务 spec 里 `pages('<name>')`） */
  name: string
  desc: string
  /** 登录态文件绝对路径（config storage_state 相对 e2e_root，`<DB>` 已替换） */
  storageState: string
  /** 凭据 env 变量名（`<DB>` 已替换为大写）；tenant 为 null 表示该角色无租户字段 */
  env: { tenant: string | null; username: string; password: string }
  /** config 里 tenant 写成字面量时的值（此时 env.tenant 为 null） */
  tenantLiteral: string | null
}

export interface RoleList {
  roles: RoleDef[]
  defaultRole: string
  source: 'accounts' | 'single'
  /** 本次运行的目标库 */
  db: DbName
}

const NAME_RE = /^[A-Z][A-Z0-9_]*$/
const ENV_RE = /^\$\{([A-Z0-9_]+)\}$/

/* ---------- 目标库（1.1.0） ---------- */

let dbCached: DbName | null = null

/** 当前目标库：`E2E_DB_DATABASE`（test | preprod）优先，留空取 config `db_verify.default`（再兜底 test）。与 fixtures/db.ts 的 activeDbName 同口径 */
function activeDb(cfg: Record<string, any>): DbName {
  if (dbCached) return dbCached
  const fallback = typeof cfg.db_verify?.default === 'string' && cfg.db_verify.default ? cfg.db_verify.default : 'test'
  const v = (process.env.E2E_DB_DATABASE || fallback).trim().toLowerCase()
  if (v !== 'test' && v !== 'preprod') throw new Error(`E2E_DB_DATABASE 只能是 test 或 preprod，当前「${v}」`)
  dbCached = v as DbName
  return dbCached
}

/** `<DB>` 占位符替换：`${…}` 引用内 → 大写（env 变量名），其余 → 小写（路径） */
function expandDb(value: string, db: DbName): string {
  return value
    .replace(/\$\{([^}]*)\}/g, (_m, inner: string) => '${' + inner.replace(/<DB>/g, db.toUpperCase()) + '}')
    .replace(/<DB>/g, db)
}

/** 业务 spec 可用它判断当前跑的是哪个库（如按库分叉断言数据） */
export function currentDb(): DbName {
  return loadRoles().db
}

/* ---------- config 解析 ---------- */

function envRef(field: string, value: unknown, role: string, db: DbName): string {
  const m = typeof value === 'string' ? ENV_RE.exec(expandDb(value.trim(), db)) : null
  if (!m) {
    throw new Error(`config login.${field}（角色 ${role}）必须写成 \${E2E_X} 引用（可含 <DB>），实值放 .env.e2e.local——不要把明文放进 config`)
  }
  return m[1]
}

function tenantRef(value: unknown, db: DbName): { env: string | null; literal: string | null } {
  if (typeof value !== 'string' || !value.trim()) return { env: null, literal: null }
  const expanded = expandDb(value.trim(), db)
  const m = ENV_RE.exec(expanded)
  return m ? { env: m[1], literal: null } : { env: null, literal: expanded }
}

let cached: RoleList | null = null

/** 解析 config 得到角色清单（进程内缓存；session.ts 与 auth/login.spec.ts 共用同一份） */
export function loadRoles(): RoleList {
  if (cached) return cached
  if (!fs.existsSync(CONFIG_FILE)) {
    throw new Error(`找不到项目配置 ${CONFIG_FILE}，先跑 /wl-e2e:init`)
  }
  const cfg = yaml.parse(fs.readFileSync(CONFIG_FILE, 'utf-8')) as Record<string, any>
  const login = cfg.login ?? {}
  const accounts = Array.isArray(login.accounts) ? login.accounts : []
  const db = activeDb(cfg)
  const defaultState = typeof login.storage_state === 'string' && login.storage_state
    ? expandDb(login.storage_state, db)
    : `.auth/${db}/storage_state.json`

  if (!accounts.length) {
    const tenant = tenantRef(login.tenant, db)
    cached = {
      source: 'single',
      defaultRole: 'DEFAULT',
      db,
      roles: [{
        name: 'DEFAULT',
        desc: '默认角色（config login.accounts 为空时的单账号）',
        storageState: path.resolve(E2E_ROOT, defaultState),
        env: {
          tenant: tenant.env,
          username: envRef('username', login.username, 'DEFAULT', db),
          password: envRef('password', login.password, 'DEFAULT', db),
        },
        tenantLiteral: tenant.literal,
      }],
    }
    return cached
  }

  const roles: RoleDef[] = accounts.map((a, i) => {
    const name = String(a?.name ?? '').trim()
    if (!NAME_RE.test(name)) {
      throw new Error(`config login.accounts[${i}].name「${name}」不合法：须大写字母开头，只含大写字母 / 数字 / 下划线`)
    }
    if (!a?.storage_state) throw new Error(`config login.accounts[${i}]（${name}）缺少 storage_state`)
    const tenant = tenantRef(a.tenant, db)
    return {
      name,
      desc: String(a.desc ?? ''),
      storageState: path.resolve(E2E_ROOT, expandDb(String(a.storage_state), db)),
      env: {
        tenant: tenant.env,
        username: envRef('username', a.username, name, db),
        password: envRef('password', a.password, name, db),
      },
      tenantLiteral: tenant.literal,
    }
  })
  if (new Set(roles.map((r) => r.name)).size !== roles.length) {
    throw new Error('config login.accounts 里 name 重复')
  }
  cached = { source: 'accounts', defaultRole: roles[0].name, db, roles }
  return cached
}
