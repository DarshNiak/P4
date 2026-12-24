// Two real browsers, real WebRTC, local relay. Run: npm run e2e
import { spawnSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { mkdirSync } from 'node:fs'
import { preview } from 'vite'
import { startRelay } from './relay.mjs'

const { chromium } = createRequire(import.meta.url)('playwright')
const shots = process.env.SHOTS
if (shots) mkdirSync(shots, { recursive: true })
const ok = (c, what) => { if (!c) throw new Error(`FAILED: ${what}`); console.log('ok  ', what) }

const built = spawnSync('npx', ['vite', 'build', '--outDir', 'node_modules/.e2e', '--logLevel', 'error'],
  { env: { ...process.env, VITE_RELAYS: 'ws://localhost:7447' }, stdio: 'inherit' })
ok(built.status === 0, 'test build')
const relay = startRelay(7447)
const server = await preview({ build: { outDir: 'node_modules/.e2e' }, preview: { port: 4179 }, logLevel: 'error' })
const url = 'http://localhost:4179/'
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
const errors = []
const open = async (name, w, h, hash = '') => {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true })
  const p = await ctx.newPage()
  p.on('pageerror', (e) => errors.push(`${name}: ${e.message}`))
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
const shot = (p, n) => shots && p.screenshot({ path: `${shots}/${n}.png` })
const click = (p, name) => p.getByRole('button', { name, exact: false }).first().click()
const height = async (p) => parseInt(await p.locator('#height').textContent())
const fits = (p) => p.evaluate(() => {
  const s = document.getElementById('screen')
  return s.scrollWidth <= s.clientWidth && [...s.querySelectorAll('button,input')].every((b) => b.scrollWidth <= b.clientWidth + 1)
})

try {
  // Solo, at the smallest supported size.
  const s = await open('solo', 320, 568)
  await shot(s, 'home-320')
  ok(await s.evaluate(() => !!document.getElementById('view').getContext('webgl2')), 'solo is drawn in 3D')
  ok(await fits(s), 'home fits 320 px')
  await click(s, 'Hats')
  ok(await fits(s) && await s.evaluate(() => [...document.querySelectorAll('.card')].every((c) => c.scrollWidth <= c.clientWidth)), 'hats fit 320 px')
  await shot(s, 'hats-320')
  await click(s, 'Done')
  await click(s, 'Play solo')
  await s.context().setOffline(true)
  await click(s, 'Under the Sink')
  await s.waitForTimeout(600)
  await s.mouse.move(160, 400); await s.mouse.down(); await s.waitForTimeout(1300)
  await shot(s, 'solo-320')
  const up = await height(s)
  await s.mouse.up()
  ok(up >= 2, `holding lifts the pot offline (${up} m)`)
  await s.locator('#menuBtn').click()
  const c1 = await s.locator('#clock').textContent(); await s.waitForTimeout(1200)
  ok(c1 === await s.locator('#clock').textContent(), 'solo menu stops the clock')
  await s.context().close()

  // Host and guest.
  const host = await open('host', 390, 844)
  await click(host, 'Create room'); await host.fill('#name', 'Hosty'); await click(host, 'Open room')
  const code = await host.locator('.code').textContent()
  ok(/^[A-Z2-9]{6}$/.test(code), `room opened (${code})`)
  const guest = await open('guest', 430, 932, `#${code}`)
  await guest.fill('#name', '<b>Guest'); await click(guest, 'Join')
  await guest.locator('.players li').nth(1).waitFor({ timeout: 14000 })
  ok((await host.locator('.players').textContent()).includes('<b>Guest'), 'guest listed, name shown as plain text')
  await host.waitForSelector('.qr')
  await shot(host, 'lobby')
  await click(guest, 'Ready!')
  await host.getByRole('button', { name: 'Start', exact: true }).click()
  await guest.locator('#hud').waitFor()
  await guest.waitForTimeout(700)
  await host.mouse.move(200, 600); await guest.mouse.move(200, 600)
  await Promise.all([host.mouse.down(), guest.mouse.down()])
  await host.waitForTimeout(1300)
  await shot(host, 'online-host'); await shot(guest, 'online-guest')
  const [a, b] = [await height(host), await height(guest)]
  await Promise.all([host.mouse.up(), guest.mouse.up()])
  ok(a >= 2 && Math.abs(a - b) <= 2, `both see the same climb (${a} m, ${b} m)`)
  await guest.locator('#voteBtn').click()
  await host.waitForFunction(() => document.getElementById('note').textContent.includes('1 of 2'))
  ok(true, 'respawn vote reaches the host')

  // Guest reloads and takes the old seat back.
  await guest.reload(); await click(guest, 'Join')
  await guest.locator('#hud').waitFor({ timeout: 14000 })
  await guest.waitForTimeout(500)
  ok(!(await guest.locator('#note').textContent()).includes('Watching'), 'guest rejoins the same seat')
  const secs = async (p) => { const [m, s] = (await p.locator('#clock').textContent()).split(':'); return m * 60 + +s }
  const t0 = await secs(guest)
  await host.close({ runBeforeUnload: false })
  await guest.getByText('hosting now').waitFor({ timeout: 14000 })
  await guest.waitForTimeout(1500)
  await shot(guest, 'takeover')
  ok(await secs(guest) > t0, 'guest takes over and the climb carries on')
  const back = await open('back', 390, 844, `#${code}`)
  await click(back, 'Join')
  await back.getByText('You join on the next').first().waitFor({ timeout: 14000 })
  ok(true, 'a friend can join the new host with the same code')
  await back.context().close()

  await guest.goto('about:blank'); await guest.goto(`${url}#ZZZZZZ`)
  await click(guest, 'Join')
  await guest.getByText('No room answered').waitFor({ timeout: 17000 })
  ok(true, 'wrong code explains itself within 15 s')
  ok(errors.length === 0, `no page errors ${errors.join('; ')}`)
} catch (e) { console.error(e.message, errors); process.exitCode = 1 } finally {
  await browser.close(); relay.close(); await server.close(); process.exit()
}
