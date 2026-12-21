/**
 * DB 连通冒烟 spec 模板 — `/wl-e2e:init` 生成到 <e2e_root>/<test_dir>/auth/db.spec.ts
 * （1.0.0 起默认生成：config db_verify.enabled 默认 true。`<...>` 占位符由 init 替换；本文件不含连接串）
 *
 * 职责：不开浏览器，读 .env.e2e.local 的连接信息对当前目标库（E2E_DB_DATABASE，默认 config db_verify.default）
 * 做一次 SELECT 1；输出只含 host / 库名。能跑通说明 DB 直查分支（联动用例双验证）可用。
 *
 * 用法（在 e2e_root 下）：npm exec -- playwright test auth -g DB --reporter=line
 * 切库：E2E_DB_DATABASE=preprod npm exec -- playwright test auth -g DB --reporter=line
 */
import { expect, test } from '@playwright/test'
import { closeDb, dbHealthy } from '<fixtures.import>/db'

test('DB 连通（只读探测，不开浏览器）', async () => {
  const r = await dbHealthy()
  if (!r.ok) {
    throw new Error(`DB 不可达：${r.host}/${r.database}（${r.name}）→ ${r.error}。检查 .env.e2e.local 的 E2E_DB_URL_TEST / E2E_DB_USER / E2E_DB_PASS，或本机是否在数据库白名单内`)
  }
  expect(r.ok).toBe(true)
  console.log(`[db] ok ${r.host}/${r.database} (${r.name})`)
  await closeDb()
})
