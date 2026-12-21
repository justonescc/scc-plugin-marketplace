/**
 * 角色清单运行期加载 — `/wl-e2e:init` 生成到 <e2e_root>/<test_dir>/fixtures/roles.ts
 * （1.0.1 起。角色不再在 init 时写死进 session.ts / login.spec.ts——init 不问角色，默认单角色；
 *   加角色 = 改 config `login.accounts[]` 一项 + `.env.e2e.local` 加 E2E_<NAME>_* 值 + 重跑一次
 *   `npm run e2e -- auth`，不用重跑 init。`<...>` 占位符由 init 替换）
 *
 * 读取：e2e_root/.claude/playwright-test.config.yaml → login.accounts[]
 *   - accounts 为空 → 单角色 DEFAULT（沿用 login.username / password / storage_state，env 变量 E2E_TENANT / E2E_USERNAME / E2E_PASSWORD）
 *   - accounts 非空 → 每项一个角色；**第一项 = 默认角色**（`page` fixture 给它的窗口），原来的单账号也要写进 accounts[0]
 * 规则：name 大写字母开头、只含大写字母 / 数字 / 下划线；username / password 必须是 `${E2E_X}` 引用（明文直接抛错）；
 *   tenant 可以是 `${E2E_X}` 引用或字面量，留空 = 该角色无租户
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

export interface RoleDef {
  /** 角色键（业务 spec 里 `pages('<name>')`） */
  name: string
  desc: string
  /** 登录态文件绝对路径（config storage_state 相对 e2e_root） */
  storageState: string
  /** 凭据 env 变量名；tenant 为 null 表示该角色无租户字段 */
  env: { tenant: string | null; username: string; password: string }
  /** config 里 tenant 写成字面量时的值（此时 env.tenant 为 null） */
  tenantLiteral: string | null
}

export interface RoleList {
  roles: RoleDef[]
  defaultRole: string
  source: 'accounts' | 'single'
}

const NAME_RE = /^[A-Z][A-Z0-9_]*$/
const ENV_RE = /^\$\{([A-Z0-9_]+)\}$/

function envRef(field: string, value: unknown, role: string): string {
  const m = typeof value === 'string' ? ENV_RE.exec(value.trim()) : null
  if (!m) {
    throw new Error(`config login.${field}（角色 ${role}）必须写成 \${E2E_X} 引用，实值放 .env.e2e.local——不要把明文放进 config`)
  }
  return m[1]
}

function tenantRef(value: unknown): { env: string | null; literal: string | null } {
  if (typeof value !== 'string' || !value.trim()) return { env: null, literal: null }
  const m = ENV_RE.exec(value.trim())
  return m ? { env: m[1], literal: null } : { env: null, literal: value.trim() }
}

let cached: RoleList | null = null

/** 解析 config 得到角色清单（进程内缓存；session.ts 与 auth/login.spec.ts 共用同一份） */
export function loadRoles(): RoleList {
  if (cached) return cached
  if (!fs.existsSync(CONFIG_FILE)) {
    throw new Error(`找不到项目配置 ${CONFIG_FILE}，先跑 /wl-e2e:init`)
  }
  const cfg = yaml.parse(fs.readFileSync(CONFIG_FILE, 'utf-8')) as { login?: Record<string, any> }
  const login = cfg.login ?? {}
  const accounts = Array.isArray(login.accounts) ? login.accounts : []
  const defaultState = typeof login.storage_state === 'string' && login.storage_state ? login.storage_state : '.auth/storage_state.json'

  if (!accounts.length) {
    const tenant = tenantRef(login.tenant)
    cached = {
      source: 'single',
      defaultRole: 'DEFAULT',
      roles: [{
        name: 'DEFAULT',
        desc: '默认角色（config login.accounts 为空时的单账号）',
        storageState: path.resolve(E2E_ROOT, defaultState),
        env: {
          tenant: tenant.env,
          username: envRef('username', login.username, 'DEFAULT'),
          password: envRef('password', login.password, 'DEFAULT'),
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
    const tenant = tenantRef(a.tenant)
    return {
      name,
      desc: String(a.desc ?? ''),
      storageState: path.resolve(E2E_ROOT, String(a.storage_state)),
      env: {
        tenant: tenant.env,
        username: envRef('username', a.username, name),
        password: envRef('password', a.password, name),
      },
      tenantLiteral: tenant.literal,
    }
  })
  if (new Set(roles.map((r) => r.name)).size !== roles.length) {
    throw new Error('config login.accounts 里 name 重复')
  }
  cached = { source: 'accounts', defaultRole: roles[0].name, roles }
  return cached
}
