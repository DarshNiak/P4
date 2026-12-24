// Launch checklist: four connected browsers finish a climb. Run: npm run e2e:launch
import { spawnSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { mkdirSync } from 'node:fs'
import { preview } from 'vite'
import { startRelay } from './relay.mjs'

const { chromium } = createRequire(import.meta.url)('playwright')
const shots = process.env.SHOTS
if (shots) mkdirSync(shots, { recursive: true })
const ok = (c, what) => { if (!c) throw new Error(`FAILED: ${what}`); console.log('ok  ', what) }
const outDir = 'node_modules/.e2e-launch'
ok(spawnSync('npx', ['vite', 'build', '--outDir', outDir, '--logLevel', 'error'],
  { env: { ...process.env, VITE_RELAYS: 'ws://localhost:7448', VITE_TEST: '1' }, stdio: 'inherit' }).status === 0, 'test build')
const relay = startRelay(7448)
const server = await preview({ build: { outDir }, preview: { port: 4180 }, logLevel: 'error' })
const url = 'http://localhost:4180/'
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
const errors = []
const open = async (name, w, h, hash = '') => {
  const p = await (await browser.newContext({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true })).newPage()
  p.on('pageerror', (e) => errors.push(`${name}: ${e.message}`))
  p.on('requestfailed', (r) => errors.push(`${name}: ${r.url()}`))
  p.on('response', (r) => { if (r.status() >= 400) errors.push(`${name}: ${r.status()} ${r.url()}`) })
  await p.addInitScript(() => {
    window.sent = 0
    const send = RTCDataChannel.prototype.send
    RTCDataChannel.prototype.send = function (d) { window.sent += d.byteLength ?? d.size ?? d.length; return send.call(this, d) }
  })
  // This machine draws in software, so keep the picture simple; the checks are about the game.
  await p.addInitScript(() => { try { if (!localStorage.getItem('bean-voyage')) localStorage.setItem('bean-voyage', JSON.stringify({ quality: 'low' })) } catch { /* blank page */ } })
  // Several software-drawn 3D pages at once would starve each other, so room tests use the flat fallback.
  if (!['solo', 'sizes'].includes(name)) await p.addInitScript(() => {
    const get = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function (k, ...a) { return k.startsWith('webgl') ? null : get.call(this, k, ...a) }
  })
  await p.goto(url + hash)
  await p.waitForSelector('#screen > *')
  return p
}
const click = (p, name) => p.getByRole('button', { name }).first().click()
const fits = (p) => p.evaluate(() => {
  const wide = [...document.querySelectorAll('#screen, #screen .card, #screen button')].filter((e) => e.scrollWidth > e.clientWidth + 1)
  const last = document.querySelector('#screen > :last-child')
  last.scrollIntoView()
  const r = last.getBoundingClientRect()
  return wide.length === 0 && r.bottom <= innerHeight + 1 && r.top >= 0
})

try {
  for (const [w, h] of [[320, 568], [430, 932]]) {
    const p = await open('sizes', w, h)
    ok(await p.evaluate(() => !!document.getElementById('view').getContext('webgl2')), 'drawn in 3D')
    ok(await fits(p), `home fits ${w} x ${h}`)
    for (const [go, back] of [['Help', 'Got it'], ['Hats', 'Done'], ['Settings', 'Done'], ['Play solo', 'Back'], ['Create room', 'Back'], ['Join room', 'Back']]) {
      await click(p, go)
      ok(await fits(p), `${go} fits ${w} x ${h}`)
      await click(p, back)
    }
    if (w === 320) {
      // Script time per frame with the processor slowed fourfold, about a mid-range phone.
      const cdp = await p.context().newCDPSession(p)
      await cdp.send('Performance.enable')
      await click(p, 'Play solo'); await click(p, 'Chimney')
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 })
      const read = async () => Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((m) => [m.name, m.value]))
      await p.evaluate(() => { window.frames = 0; const f = () => { window.frames++; requestAnimationFrame(f) }; f() })
      await p.mouse.move(160, 380); await p.mouse.down()
      const a = await read(), fa = await p.evaluate(() => window.frames)
      await p.waitForTimeout(3000)
      const b = await read(), fb = await p.evaluate(() => window.frames)
      const ms = ((b.ScriptDuration - a.ScriptDuration) * 1000) / Math.max(1, fb - fa)
      ok(ms < 16, `script takes ${ms.toFixed(1)} ms a frame at 4x slowdown`)
    }
    await p.context().close()
  }

  const host = await open('host', 390, 844)
  await click(host, 'Create room'); await click(host, 'Open room')
  const code = await host.locator('.code').textContent()
  const guests = await Promise.all([[320, 568], [430, 932], [1280, 800]].map(([w, h], i) => open(`guest${i + 1}`, w, h, `#${code}`)))
  await Promise.all(guests.map((g) => click(g, 'Join')))
  await host.locator('.players li').nth(3).waitFor({ timeout: 14000 })
  ok(true, 'three guests join from the link with one tap each')
  ok(await fits(guests[0]), 'full lobby fits 320 x 568')
  const fifth = await open('fifth', 390, 844, `#${code}`)
  await click(fifth, 'Join'); await fifth.getByText('already has four').waitFor({ timeout: 14000 })
  ok(true, 'a fifth player is told the pot is full')
  await fifth.context().close()

  await Promise.all(guests.map((g) => click(g, 'Ready!')))
  await host.getByRole('button', { name: 'Start', exact: true }).click()
  const all = [host, ...guests]
  await Promise.all(all.map((p) => p.locator('#hud').waitFor()))
  const s0 = await Promise.all(all.map((p) => p.evaluate(() => window.sent)))
  await Promise.all(all.map(async (p) => { const v = p.viewportSize(); await p.mouse.move(v.width / 2, v.height * 0.6); await p.mouse.down() }))
  await host.waitForTimeout(3000)
  const s1 = await Promise.all(all.map((p) => p.evaluate(() => window.sent)))
  const kb = s1.map((v, i) => (v - s0[i]) / 3000)
  ok(kb[0] / 3 < 15 && Math.max(...kb.slice(1)) < 15, `traffic per link: host ${(kb[0] / 3).toFixed(1)} KB/s, guests up to ${Math.max(...kb.slice(1)).toFixed(1)} KB/s`)
  if (shots) await guests[1].screenshot({ path: `${shots}/four.png` })
  for (const [x, y] of [[8, 11], [2, 18.5], [5, 52], [7, 61]]) { await host.evaluate(([a, b]) => window.warp(a, b), [x, y]); await host.waitForTimeout(250) }
  await Promise.all(all.map((p) => p.locator('.results').waitFor({ timeout: 9000 })))
  const sheets = await Promise.all(all.map((p) => p.locator('.results').textContent()))
  ok(new Set(sheets).size === 1 && /Peppers2 of 5.*(Pinto|Lima|Kidney|Fava)/.test(sheets[0]), `all four show the same results: ${sheets[0]}`)
  ok(await fits(guests[0]), 'results fit 320 x 568')
  await click(host, 'Next: Cutlery Drawer')
  await Promise.all(all.map((p) => p.locator('#hud').waitFor()))
  ok(true, 'everyone moves on to the next level')
  ok(errors.length === 0, `no page errors or failed requests ${errors.join('; ')}`)
} catch (e) { console.error(e.message, errors); process.exitCode = 1 } finally {
  await browser.close(); relay.close(); await server.close(); process.exit()
}
