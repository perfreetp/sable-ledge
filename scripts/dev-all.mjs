// 同时启动 Node 模拟接口(3301) 与 Vite 前端(5180), 跨平台。
import { spawn } from 'node:child_process'

const isWin = process.platform === 'win32'
const run = (cmd, args, name) => {
  const child = spawn(cmd, args, {
    stdio: 'inherit',
    shell: isWin,
    env: process.env,
  })
  child.on('exit', (code) => {
    console.log(`[dev-all] ${name} exited with code ${code}`)
    shutdown(code ?? 0)
  })
  return child
}

const server = run('node', ['server/src/index.js'], 'api-server')
const vite = run('npm', ['run', 'dev'], 'vite')

let shutting = false
function shutdown(code) {
  if (shutting) return
  shutting = true
  try { server.kill() } catch {}
  try { vite.kill() } catch {}
  process.exit(code)
}
process.on('SIGINT', () => shutdown(0))
process.on('SIGTERM', () => shutdown(0))
