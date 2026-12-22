// Playwright 配置模板 — `/wl-e2e:init` 按项目 config 生成到 <e2e_root>/playwright.config.ts
// （本文件是模板：`<...>` 占位符由 init 替换。playwright.config.ts 必须放在 e2e_root，
//   因为 Playwright 只在 cwd 找 config、npm 只从 cwd 找 @playwright/test——所有命令 `cd <e2e_root>` 后执行）
//
// 特性：
//   1. 路径基准全部按本文件位置（__dirname = e2e_root），不依赖启动 cwd
//   2. 模块即 project：<test_dir> 下每个含 spec 的一级目录自动成为一个 project，运行产物（trace / 截图 /
//      error-context.md）落在各自 <test_dir>/<模块>/test-results/，与该模块的 docs/（test.plan.md、linkage.map.md）、reports/ 住在一起；
//      模块内的 docs/ / reports/ 子目录不会被识别为新 project（moduleProjects 只扫一级目录、hasSpec 只找 .spec.ts）；
//      直接放在 <test_dir> 根级的 spec（老布局 `<category>.spec.ts`）归入兜底 project `root`
//   3. 登录态不在这里全局注入（1.0.0 起）：业务 spec 从 fixtures/session.ts 导入 test，由它按角色注入各自的 storageState
//      （整次运行一个浏览器进程、一角色一窗口、用例间复用；登录 spec auth/login.spec.ts 自己从干净会话登录并落盘）
//   4. 浏览器复用：E2E_CHROMIUM_EXECUTABLE 指向本地已有 chromium 可避免重复下载；
//      无头模式默认用 chromium_headless_shell，本地只有完整 chromium 时用 channel=chromium（新无头）复用
//   5. 轻量读取 e2e_root/.env.e2e.local（E2E_BASE_URL / E2E_HEADLESS / E2E_CHROMIUM_EXECUTABLE），不引入 dotenv

import { defineConfig } from '@playwright/test'
import fs from 'node:fs'
import path from 'node:path'

const E2E_ROOT = __dirname
/** E2E 根（config: frontend.test_dir，相对 e2e_root；"." 表示模块目录直接在 e2e_root 下） */
const TEST_DIR = path.join(E2E_ROOT, '<test_dir>')

function loadLocalEnv(file = path.join(E2E_ROOT, '.env.e2e.local')): void {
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

const HEADLESS = process.env.E2E_HEADLESS === '1'
const CHROMIUM_EXECUTABLE = process.env.E2E_CHROMIUM_EXECUTABLE || undefined

/** 只匹配直接放在 <test_dir> 根级的 spec（老布局 `<category>.spec.ts`），不递归进模块目录。
 *  Playwright 对 testMatch 的 RegExp 按**绝对路径**匹配（glob `*` 又会跨目录），所以用 TEST_DIR 动态构造。 */
const ROOT_LEVEL_SPEC = new RegExp('^' + TEST_DIR.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '/[^/]+\\.spec\\.ts$')

/** 目录内（递归，跳过产物与依赖目录）是否有 spec */
function hasSpec(dir: string): boolean {
  const stack = [dir]
  while (stack.length) {
    const cur = stack.pop() as string
    for (const ent of fs.readdirSync(cur, { withFileTypes: true })) {
      if (ent.isDirectory()) {
        if (ent.name !== 'test-results' && ent.name !== 'node_modules' && !ent.name.startsWith('.')) {
          stack.push(path.join(cur, ent.name))
        }
      } else if (/\.spec\.ts$/.test(ent.name)) {
        return true
      }
    }
  }
  return false
}

/** <test_dir> 下每个含 spec 的一级目录 = 一个模块 = 一个 project；新建模块目录放入 spec 后下次运行自动识别 */
function moduleProjects(): { name: string; testDir: string; outputDir: string }[] {
  if (!fs.existsSync(TEST_DIR)) return []
  return fs.readdirSync(TEST_DIR, { withFileTypes: true })
    .filter((d) => d.isDirectory() && !d.name.startsWith('.') && d.name !== 'node_modules' && d.name !== 'test-results')
    .map((d) => path.join(TEST_DIR, d.name))
    .filter(hasSpec)
    .map((dir) => ({ name: path.basename(dir), testDir: dir, outputDir: path.join(dir, 'test-results') }))
}

export default defineConfig({
  testDir: '<test_dir>', // 兜底；实际由下方各 project 指定
  timeout: 60_000,
  expect: { timeout: 10_000 },
  // E2E 共享同一浏览器进程（workers=1），角色窗口由 fixtures/session.ts 管理；串行执行也保证多角色联动用例按步骤顺序走
  fullyParallel: false,
  workers: 1,
  retries: 0,
  // HTML 报告按"本次运行"生成（跑了哪些模块就是哪些模块的报告）
  reporter: [['list'], ['html', { open: 'never', outputFolder: path.join(E2E_ROOT, 'playwright-report') }]],
  use: {
    browserName: 'chromium',
    baseURL: process.env.E2E_BASE_URL,   // 唯一来源：e2e_root/.env.e2e.local；不设硬编码兜底（init 扫描值可能不准）
    headless: HEADLESS,
    viewport: { width: 1440, height: 900 },
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
    // 无头 + 未显式指定可执行文件 → channel=chromium 走完整 chromium 的新无头模式（跳过 headless shell 下载）
    ...(HEADLESS && !CHROMIUM_EXECUTABLE ? { channel: 'chromium' } : {}),
    launchOptions: {
      // 浏览器复用：pinned chromium 缺失时指向本地已有 chromium，避免重复下载
      executablePath: CHROMIUM_EXECUTABLE,
    },
  },
  projects: [
    ...moduleProjects(),
    // 兜底：直接放在 <test_dir> 根级的 spec（老布局），只匹配一层、不递归，避免与模块 project 重复收集
    { name: 'root', testDir: '<test_dir>', testMatch: ROOT_LEVEL_SPEC, outputDir: path.join(TEST_DIR, 'test-results') },
  ],
})
