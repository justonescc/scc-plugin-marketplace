/**
 * DB 只读查询助手模板 — `/wl-e2e:init` 生成到 <e2e_root>/<test_dir>/fixtures/db.ts
 * （1.0.0 起默认生成：config db_verify.enabled 默认 true。模板中 `<...>` 占位符由 init 按 config 替换）
 *
 * 连接信息全部来自 <e2e_root>/.env.e2e.local（init 从后端 yaml 预填，文件已 gitignore；不要复制到任何入库文件）：
 *   E2E_DB_URL_TEST      测试库   jdbc:mysql://host:port/db?...（jdbc 参数只有 useSSL / sslMode 会被识别，其余忽略）
 *   E2E_DB_URL_PREPROD   预发布库（同主机同凭据、只换库名；没有则与测试库相同）
 *   E2E_DB_USER / E2E_DB_PASS
 *   E2E_DB_DATABASE      test | preprod；留空 = config db_verify.default
 *
 * 规则：
 *   - 凭据不进日志 / 错误信息（连接错误只含 host）；表名 / 列名走标识符白名单；条件值全参数化
 *   - 多租户表强制 tenant_id 过滤 + deleted = 0（逻辑删除）。跨租户表（进 ignore-tables、由业务代码写归属的表）
 *     查询时传**归属租户**的 tenantId；确实要跨租户读时 opts.skipTenant=true 并在 where 里自行带归属条件，禁止裸查
 *   - 状态列实存枚举名（如 'AWARDED'），不是数字码；DATE / DATETIME 以字符串返回（dateStrings）
 *   - 只读：本助手不提供 write 方法；DB 断言 = API 断言的 OR 分支（任一通过即过），不是替代
 */

import fs from 'node:fs'
import path from 'node:path'
import mysql, { type Pool, type RowDataPacket } from 'mysql2/promise'

/** 从 fixtures/ 目录到 e2e_root 的相对路径（init 按 test_dir 深度填） */
const E2E_ROOT = path.resolve(__dirname, '<e2e_root.from_fixtures>')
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

/* ---------- 目标库选择 ---------- */

export type DbName = 'test' | 'preprod'

/** config: db_verify.default，init 替换 */
const DEFAULT_DATABASE: DbName = '<db_verify.default>'

export function activeDbName(): DbName {
  const v = (process.env.E2E_DB_DATABASE || DEFAULT_DATABASE).trim().toLowerCase()
  if (v !== 'test' && v !== 'preprod') throw new Error(`E2E_DB_DATABASE 只能是 test 或 preprod，当前「${v}」`)
  return v
}

const URL_KEY: Record<DbName, string> = { test: 'E2E_DB_URL_TEST', preprod: 'E2E_DB_URL_PREPROD' }

export interface DbTarget {
  host: string
  port: number
  database: string
  user: string
  password: string
  ssl: boolean
  name: DbName
}

function parseJdbc(jdbc: string): Pick<DbTarget, 'host' | 'port' | 'database' | 'ssl'> {
  const m = /^jdbc:mysql:\/\/([^/:?]+)(?::(\d+))?\/([^?]+)(?:\?(.*))?$/.exec(jdbc.trim())
  if (!m) throw new Error('DB URL 格式不正确（期望 jdbc:mysql://host:port/db?...）')
  const params = new URLSearchParams(m[4] || '')
  const mode = (params.get('useSSL') || params.get('sslMode') || '').toLowerCase()
  const ssl = ['true', 'required', 'verify_ca', 'verify_identity', 'preferred'].includes(mode)
  return { host: m[1], port: Number(m[2] || 3306), database: m[3], ssl }
}

/** 当前目标库（只含 host / 库名等，供错误信息与报告使用，不含密码） */
export function dbTarget(): DbTarget {
  const name = activeDbName()
  const key = URL_KEY[name]
  const url = process.env[key]
  const user = process.env.E2E_DB_USER
  if (!url || !user) throw new Error(`缺少 ${key} / E2E_DB_USER（检查 ${LOCAL_ENV_FILE}）`)
  return { ...parseJdbc(url), user, password: process.env.E2E_DB_PASS || '', name }
}

/* ---------- 连接池 ---------- */

let pool: Pool | null = null

function connectionOptions() {
  const t = dbTarget()
  return {
    host: t.host,
    port: t.port,
    database: t.database,
    user: t.user,
    password: t.password,
    connectionLimit: 4,
    connectTimeout: 10_000,
    dateStrings: true as const,
    ...(t.ssl ? { ssl: { rejectUnauthorized: false } } : {}),
  }
}

export function getPool(): Pool {
  if (!pool) pool = mysql.createPool(connectionOptions())
  return pool
}

export async function closeDb(): Promise<void> {
  if (pool) {
    await pool.end().catch(() => {})
    pool = null
  }
}

/** 连通性探测：返回值只含 host / 库名 / ok，错误信息已抹掉口令 */
export async function dbHealthy(): Promise<{ ok: boolean; host: string; database: string; name: DbName; error?: string }> {
  const t = dbTarget()
  try {
    const conn = await mysql.createConnection(connectionOptions())
    await conn.query('SELECT 1')
    await conn.end()
    return { ok: true, host: t.host, database: t.database, name: t.name }
  } catch (e) {
    const msg = String((e as Error).message).replace(/password[^;,\s]*/gi, 'password=***')
    return { ok: false, host: t.host, database: t.database, name: t.name, error: msg }
  }
}

/* ---------- 只读查询 ---------- */

const IDENT = /^[A-Za-z_][A-Za-z0-9_]*$/
function assertIdent(kind: string, v: string): void {
  if (!IDENT.test(v)) throw new Error(`${kind} 不合法：${v}`)
}

export interface QueryOpts {
  /** 归属租户 id（多租户表必传；跨租户表传归属租户） */
  tenantId?: number | string
  /** 跳过 tenant_id 过滤——只允许在 where 里已自行带归属条件时使用 */
  skipTenant?: boolean
  /** 跳过 deleted = 0（查逻辑删除记录时） */
  skipDeleted?: boolean
  limit?: number
  orderBy?: string
}

/** 只读单表查询：表名 / 列名白名单，条件参数化，默认追加 tenant_id 与 deleted 过滤 */
export async function queryRows(
  table: string,
  where: Record<string, unknown>,
  columns: string[],
  opts: QueryOpts = {},
): Promise<RowDataPacket[]> {
  assertIdent('表名', table)
  const cols = columns.length ? columns : ['*']
  cols.forEach((c) => assertIdent('列名', c))
  const conds: string[] = []
  const params: unknown[] = []
  for (const [k, v] of Object.entries(where)) {
    assertIdent('条件列', k)
    if (v === null || v === undefined) conds.push(`${k} IS NULL`)
    else if (Array.isArray(v)) {
      if (!v.length) continue
      conds.push(`${k} IN (${v.map(() => '?').join(',')})`)
      params.push(...v)
    } else {
      conds.push(`${k} = ?`)
      params.push(v)
    }
  }
  if (!opts.skipTenant) {
    if (opts.tenantId === undefined || opts.tenantId === null || opts.tenantId === '') {
      throw new Error(`查询 ${table} 必须传 opts.tenantId（多租户强制过滤；跨租户表传归属租户，或 skipTenant 后在 where 里自行带条件）`)
    }
    conds.push('tenant_id = ?')
    params.push(opts.tenantId)
  }
  if (!opts.skipDeleted) conds.push('deleted = 0')
  let sql = `SELECT ${cols.map((c) => (c === '*' ? '*' : `\`${c}\``)).join(', ')} FROM \`${table}\``
  if (conds.length) sql += ` WHERE ${conds.join(' AND ')}`
  if (opts.orderBy) {
    assertIdent('排序列', opts.orderBy)
    sql += ` ORDER BY \`${opts.orderBy}\``
  }
  sql += ` LIMIT ${Number(opts.limit ?? 200)}`
  const [rows] = await getPool().query<RowDataPacket[]>(sql, params)
  return rows
}

/** 命中 0 行返回 null；命中多行抛错（条件不足） */
export async function queryRow(
  table: string,
  where: Record<string, unknown>,
  columns: string[],
  opts: QueryOpts = {},
): Promise<RowDataPacket | null> {
  const rows = await queryRows(table, where, columns, { ...opts, limit: opts.limit ?? 2 })
  if (!rows.length) return null
  if (rows.length > 1) throw new Error(`queryRow 命中 ${rows.length} 行（条件不足）：${table} ${JSON.stringify(where)}`)
  return rows[0]
}
