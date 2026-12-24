// First-time player: the practice flight, sound settings, starting over and calling a climb off. Run: npm run e2e:first
import { spawnSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { mkdirSync } from 'node:fs'
import { preview } from 'vite'
import { startRelay } from './relay.mjs'

const { chromium } = createRequire(import.meta.url)('playwright')
const shots = process.env.SHOTS
if (shots) mkdirSync(shots, { recursive: true })
const ok = (c, what) => { if (!c) throw new Error(`FAILED: ${what}`); console.log('ok  ', what) }
const outDir = 'node_modules/.e2e-first'
ok(spawnSync('npx', ['vite', 'build', '--outDir', outDir, '--logLevel', 'error'],
  { env: { ...process.env, VITE_RELAYS: 'ws://localhost:7450', VITE_TEST: '1' }, stdio: 'inherit' }).status === 0, 'test build')
const relay = startRelay(7450)
const server = await preview({ build: { outDir }, preview: { port: 4182 }, logLevel: 'error' })
const url = 'http://localhost:4182/'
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

const shot = (p, n) => shots && p.screenshot({ path: `${shots}/${n}.png` })
const warp = (p, x, y) => p.evaluate(([a, b]) => window.warp(a, b), [x, y])

try {
  const p = await open('solo', 390, 780)
  const step = (n) => p.locator('#note').getByText(`${n}/7`).waitFor({ timeout: 12000 })
  await shot(p, 'first-home')
  await click(p, 'Learn to fly')
  await step(1)
  await p.waitForTimeout(700); await shot(p, 'learn-1')
  await p.mouse.move(195, 480); await p.mouse.down()
  await step(2)
  ok(await p.locator('#finger').isHidden(), 'the ghost thumb steps aside')
  await p.waitForTimeout(500); await p.mouse.up()
  await step(3)
  await p.evaluate(() => { const a = document.querySelector('#finger i').getAnimations()[0]; a.pause(); a.currentTime = 1300 })
  ok(await p.locator('#finger i').evaluate((e) => getComputedStyle(e).opacity) === '1', 'the ghost thumb acts out the drag')
  await shot(p, 'learn-3')
  await warp(p, 2.4, 8.6); await step(4)
  await warp(p, 7.6, 10.4); await step(5)
  await warp(p, 7.6, 15.6); await step(6)
  await p.waitForTimeout(300); await shot(p, 'learn-6')
  const m = await p.locator('#megaBtn').boundingBox()
  await p.mouse.move(m.x + 40, m.y + 30); await p.mouse.down(); await p.waitForTimeout(1300); await p.mouse.up()
  await step(7)
  await warp(p, 5, 24)
  await p.getByText('You can fly!').waitFor(); await shot(p, 'learned')
  ok(true, 'every lesson completes in order')
  await click(p, 'First climb')
  await p.locator('#hud').waitFor()
  await p.waitForTimeout(2500)
  await click(p, 'Menu'); await click(p, 'Start over')
  await p.locator('#clock').getByText(/0:0[01]/).waitFor({ timeout: 3000 })
  ok(true, 'start over resets the climb')
  await click(p, 'Menu'); await click(p, 'Settings')
  for (const label of ['Volume', 'Toots', 'Music']) await p.getByLabel(label, { exact: true }).fill('0.5')
  ok(await p.evaluate(() => { const s = JSON.parse(localStorage.getItem('bean-voyage')); return s.volume === 0.5 && s.toots === 0.5 && s.music === 0.5 }), 'sound levels are remembered')
  await shot(p, 'settings')
  await click(p, 'Done'); await click(p, 'Leave')
  ok(await p.getByRole('button', { name: 'Learn to fly' }).count() === 0, 'practice moves into Help once done')
  await p.context().close()

  // Saves from before the sliders used on and off.
  const old = await open('old', 390, 780)
  await old.evaluate(() => localStorage.setItem('bean-voyage', JSON.stringify({ toots: false, music: true, best: { sink: 50 } })))
  await old.reload(); await old.waitForSelector('#screen > *')
  await click(old, 'Settings')
  ok(await old.getByLabel('Toots').inputValue() === '0' && await old.getByLabel('Music').inputValue() === '1', 'old sound settings carry over')
  await old.context().close()

  const host = await open('host', 390, 664)
  await click(host, 'Create room'); await click(host, 'Open room')
  const code = await host.locator('.code').textContent()
  const g = await open('guest', 390, 664, `#${code}`)
  await click(g, 'Join')
  const ready = g.getByRole('button', { name: 'Ready!' })
  await ready.waitFor({ timeout: 14000 })
  const inView = (l) => l.evaluate((e) => { const r = e.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight })
  await click(host, 'Pot Race')
  ok(await inView(ready) && await inView(host.locator('.go')), 'Start and Ready are in reach without scrolling')
  await shot(host, 'lobby-short')
  await ready.click()
  await click(host, 'Start race')
  await g.locator('#count:empty').waitFor({ state: 'attached', timeout: 15000 })
  await click(g, 'Menu')
  await click(host, 'Menu'); await click(host, 'Back to lobby')
  await host.locator('.code').waitFor()
  await click(g, 'Keep climbing')
  await ready.waitFor()
  ok(await g.locator('#hud').isHidden(), 'a climb can be called off, even with a guest in the menu')
  await ready.click()
  await g.getByRole('button', { name: 'Not ready' }).waitFor()
  await click(host, 'Start race')
  await g.locator('#hud').waitFor()
  await click(host, 'Menu'); await click(host, 'Back to lobby')
  await ready.waitFor()
  ok(true, 'and started again')
  ok(errors.length === 0, `no page errors or failed requests ${errors.join('; ')}`)
} catch (e) { console.error(e.message, errors); process.exitCode = 1 } finally {
  await browser.close(); relay.close(); await server.close(); process.exit()
}
