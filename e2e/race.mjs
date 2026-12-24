// Pot Race: a full best-of-three between connected browsers. Run: npm run e2e:race
import { spawnSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { mkdirSync } from 'node:fs'
import { preview } from 'vite'
import { startRelay } from './relay.mjs'

const { chromium } = createRequire(import.meta.url)('playwright')
const shots = process.env.SHOTS
if (shots) mkdirSync(shots, { recursive: true })
const ok = (c, what) => { if (!c) throw new Error(`FAILED: ${what}`); console.log('ok  ', what) }
const outDir = 'node_modules/.e2e-race'
ok(spawnSync('npx', ['vite', 'build', '--outDir', outDir, '--logLevel', 'error'],
  { env: { ...process.env, VITE_RELAYS: 'ws://localhost:7449', VITE_TEST: '1' }, stdio: 'inherit' }).status === 0, 'test build')
const relay = startRelay(7449)
const server = await preview({ build: { outDir }, preview: { port: 4181 }, logLevel: 'error' })
const url = 'http://localhost:4181/'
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
  if (!['host'].includes(name)) await p.addInitScript(() => {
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

try {
  const host = await open('host', 390, 844)
  await click(host, 'Create room'); await click(host, 'Open room')
  const code = await host.locator('.code').textContent()
  await click(host, 'Pot Race')
  await host.getByRole('button', { name: 'Each team needs a player' }).waitFor()
  ok(await host.getByRole('button', { name: 'Each team needs a player' }).isDisabled(), 'no race without a rival')
  const guests = await Promise.all([[320, 568], [430, 932], [390, 700]].map(([w, h], i) => open(`guest${i + 1}`, w, h, `#${code}`)))
  for (const g of guests) { await click(g, 'Join'); await g.locator('.teams').waitFor({ timeout: 14000 }) }
  ok(await host.locator('.team.t0 li').count() === 2 && await host.locator('.team.t1 li').count() === 2, 'four players fall into two even teams')
  const g = guests[0]
  ok(await fits(g), 'race lobby fits 320 x 568')
  await g.locator('.team').getByRole('button', { name: 'Join' }).click()
  await host.locator('.team.t0 li').nth(2).waitFor()
  await g.locator('.team').getByRole('button', { name: 'Join' }).click()
  await host.locator('.team.t1 li').nth(1).waitFor()
  ok(true, 'a guest can swap sides and back')
  await shot(host, 'race-lobby'); await shot(g, 'race-lobby-320')
  await Promise.all(guests.map((p) => click(p, 'Ready!')))
  await click(host, 'Start race')
  const all = [host, ...guests]
  await Promise.all(all.map((p) => p.locator('#hud').waitFor()))
  await g.locator('#count').getByText(/[123]/).waitFor()
  await shot(host, 'race-count')
  ok(true, 'countdown shows')
  await host.locator('#race').getByText('level').waitFor()
  await host.locator('#count:empty').waitFor({ state: 'attached', timeout: 15000 })
  await Promise.all(all.map(async (p) => { const v = p.viewportSize(); await p.mouse.move(v.width / 2, v.height * 0.6); await p.mouse.down() }))
  const s0 = await Promise.all(all.map((p) => p.evaluate(() => window.sent)))
  await host.waitForTimeout(1200)
  await shot(host, 'race-3d'); await shot(g, 'race-flat')
  await host.waitForTimeout(1800)
  const s1 = await Promise.all(all.map((p) => p.evaluate(() => window.sent)))
  ok((s1[0] - s0[0]) / 9000 < 15, `host sends about ${((s1[0] - s0[0]) / 9000).toFixed(1)} KB/s to each player`)
  await Promise.all(all.map((p) => p.mouse.up()))
  await host.waitForTimeout(1500)
  await host.evaluate(() => window.warp(8, 5))
  await host.waitForTimeout(150)
  await shot(host, 'ghost-3d'); await shot(g, 'ghost-flat')
  await host.evaluate(() => window.warp(5, 25))
  await host.locator('#race').getByText('m up').waitFor({ timeout: 9000 })
  await g.locator('#race').getByText('m down').waitFor({ timeout: 9000 })
  ok(true, 'each side sees the gap from its own point of view')
  const win = () => host.evaluate(() => window.warp(5, 200))
  await win()
  await Promise.all(all.map((p) => p.getByText('Blueberry wins the round!').waitFor({ timeout: 9000 })))
  ok(true, 'everyone sees who took the round')
  ok(await fits(g), 'round result fits 320 x 568')
  await click(host, 'Next round')
  await Promise.all(all.map((p) => p.locator('#hud').waitFor()))
  await g.locator('#race').getByText('Blueberry 1 – 0 Raspberry').waitFor()
  await host.locator('#count:empty').waitFor({ state: 'attached', timeout: 15000 })
  await win()
  await Promise.all(all.map((p) => p.getByText('Blueberry wins the match!').waitFor({ timeout: 9000 })))
  await shot(host, 'race-won'); await shot(g, 'race-lost')
  ok(await host.getByText('New hat!').count() === 1 && await g.getByText('New hat!').count() === 0, 'winners get the hat')
  ok(await fits(g), 'match result fits 320 x 568')
  await guests[2].context().close()
  await host.waitForTimeout(1500)
  ok(await g.getByText('wins the match!').isVisible(), 'someone leaving does not hide the result')
  await click(host, 'Rematch')
  await g.locator('#race').getByText('Blueberry 0 – 0 Raspberry').waitFor()
  ok(true, 'rematch starts from nil-nil')
  await host.locator('#count:empty').waitFor({ state: 'attached', timeout: 15000 })
  await win()
  await g.getByRole('heading', { name: 'wins the round!' }).waitFor({ timeout: 9000 })
  await click(host, 'Back to lobby')
  await g.getByRole('button', { name: 'Ready!' }).waitFor()
  ok(true, 'guests follow the host back to the lobby')
  await host.getByRole('button', { name: 'Climb', exact: true }).click()
  await host.getByRole('button', { name: /^Level:/ }).waitFor()
  ok(errors.length === 0, `no page errors or failed requests ${errors.join('; ')}`)
} catch (e) { console.error(e.message, errors); process.exitCode = 1 } finally {
  await browser.close(); relay.close(); await server.close(); process.exit()
}
