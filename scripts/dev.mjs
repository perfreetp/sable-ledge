/**
 * 一键本地开发：同时启动 SQLite 模拟接口服务（8797）与 Vite 前端（5173）。
 * 零第三方依赖，使用 Node 内置 child_process。
 * 用法：在仓库根目录执行 `npm run dev`（或 `node scripts/dev.mjs`）。
 */
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const isWin = process.platform === 'win32'

const children = []

function run(name, cmd, args, color) {
  const child = spawn(cmd, args, {
    cwd: root,
    shell: isWin,
    env: process.env,
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  const prefix = `\x1b[${color}m[${name}]\x1b[0m `
  const tag = (chunk) => chunk.toString().trimEnd().split('\n').map((l) => `${prefix}${l}`).join('\n')
  child.stdout.on('data', (d) => process.stdout.write(`${tag(d)}\n`))
  child.stderr.on('data', (d) => process.stderr.write(`${tag(d)}\n`))
  child.on('exit', (code) => {
    console.log(`${prefix}进程退出（code=${code}），正在关闭其他服务...`)
    shutdown(code ?? 0)
  })
  children.push(child)
  return child
}

function shutdown(code = 0) {
  for (const c of children) {
    try {
      if (isWin) {
        // /T 连同子进程（npm -> vite/node）一起结束
        spawn('taskkill', ['/pid', String(c.pid), '/T', '/F'], { stdio: 'ignore', shell: true })
      } else {
        c.kill('SIGTERM')
      }
    } catch {}
  }
  setTimeout(() => process.exit(code), 400)
}

process.on('SIGINT', () => shutdown(0))
process.on('SIGTERM', () => shutdown(0))

console.log('=== 电竞公会赛季活动运营平台 · 本地开发 ===')
console.log('API 服务 : http://127.0.0.1:8797 （SQLite: server/esports.db，首次自动播种）')
console.log('前端页面 : http://127.0.0.1:5173 （/api 自动代理到 8797）')
console.log('如端口被占用，可分别用 PORT=xxxx node server/server.js 与 API_PORT=xxxx npm run dev --prefix web 覆盖\n')

run('api', isWin ? 'node' : 'node', ['server/server.js'], '36')
// Windows 下通过 shell 调用 npm.cmd
run('web', isWin ? 'npm.cmd' : 'npm', ['run', 'dev', '--prefix', 'web'], '35')
