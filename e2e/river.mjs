// River Run: solo in 3D, then a shared ride between connected browsers. Run: npm run e2e:river
import { spawnSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { mkdirSync } from 'node:fs'
import { preview } from 'vite'
import { startRelay } from './relay.mjs'

const { chromium } = createRequire(import.meta.url)('playwright')
const shots = process.env.SHOTS
if (shots) mkdirSync(shots, { recursive: true })
const ok = (c, what) => { if (!c) throw new Error(`FAILED: ${what}`); console.log('ok  ', what) }
const outDir = 'node_modules/.e2e-river'
ok(spawnSync('npx', ['vite', 'build', '--outDir', outDir, '--logLevel', 'error'],
  { env: { ...process.env, VITE_RELAYS: 'ws://localhost:7451', VITE_TEST: '1' }, stdio: 'inherit' }).status === 0, 'test build')
const relay = startRelay(7451)
const server = await preview({ build: { outDir }, preview: { port: 4183 }, logLevel: 'error' })
const url = 'http://localhost:4183/'
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
const errors = []
const open = async (name, w, h, hash = '') => {
  const p = await (await browser.newContext({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true })).newPage()
  p.on('pageerror', (e) => errors.push(`${name}: ${e.message} ${e.stack?.split('\n')[1] ?? ''}`))
  p.on('requestfailed', (r) => errors.push(`${name}: ${r.url()}`))
  p.on('response', (r) => { if (r.status() >= 400) errors.push(`${name}: ${r.status()} ${r.url()}`) })
  await p.addInitScript(() => {
    window.sent = 0
    const send = RTCDataChannel.prototype.send
    RTCDataChannel.prototype.send = function (d) { window.sent += d.byteLength ?? d.size ?? d.length; return send.call(this, d) }
  })
  // This machine draws in software, so keep the picture simple; the checks are about the game.
  await p.addInitScript((q) => { try { if (!localStorage.getItem('bean-voyage')) localStorage.setItem('bean-voyage', JSON.stringify({ quality: q })) } catch { /* blank page */ } }, process.env.HIGH ? 'high' : 'low')
  // Several software-drawn 3D pages at once would starve each other, so room tests use the flat fallback.
  if (!['solo', 'host'].includes(name)) await p.addInitScript(() => {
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
const ride = (p, s, off = 0) => p.evaluate(([a, b]) => window.ride(a, b), [s, off])

try {
  const p = await open('solo', 390, 780)
  await click(p, 'Play solo'); await click(p, 'River Run')
  await shot(p, 'river-menu')
  ok(await fits(p), 'river list fits')
  await click(p, 'Broth Bend')
  await p.locator('#hud').waitFor()
  await p.waitForTimeout(1500); await shot(p, 'river-start')
  const m0 = parseInt(await p.locator('#height').textContent())
  ok(await p.locator('#megaBtn').isHidden() && await p.locator('#dial').isVisible(), 'the river has its own two controls')
  const box = async (id) => { const b = await p.locator(id).boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2] }
  const side = () => p.evaluate(() => { const i = document.querySelector('#dial i').getBoundingClientRect(), d = document.querySelector('#dial').getBoundingClientRect(); return [i.x + i.width / 2 - d.x - d.width / 2, i.y + i.height / 2 - d.y - d.height / 2] })
  const [bx, by] = await box('#tootBtn'), [dx, dy] = await box('#dial')
  ok((await side())[1] > 25, 'you start at the back of the raft')
  await p.mouse.move(bx, by); await p.mouse.down()
  await p.waitForTimeout(2200); await shot(p, 'river-toot')
  await p.mouse.up()
  ok(parseInt(await p.locator('#height').textContent()) > m0 + 3, 'tooting moves you downstream')
  await p.getByText('slide round the ring').waitFor()
  await p.mouse.move(dx - 45, dy); await p.mouse.down(); await p.waitForTimeout(250); await shot(p, 'river-run'); await p.waitForTimeout(900)
  ok((await side())[0] < -30, 'sliding round the ring runs the bean round the tube')
  await p.keyboard.down('Space'); await p.waitForTimeout(700); await shot(p, 'river-left'); await p.keyboard.up('Space')
  await p.mouse.up()
  const cdp = await p.context().newCDPSession(p)
  const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], id) => ({ x, y, id })) })
  const tooting = () => p.locator('#tootBtn').evaluate((e) => e.classList.contains('on'))
  await p.waitForTimeout(1500)
  await touch('touchStart', [[dx, dy + 45]]); await touch('touchStart', [[dx, dy + 45], [bx, by]])
  await p.waitForTimeout(700)
  ok(await tooting() && (await side())[1] > 25, 'two thumbs run and toot at once')
  await touch('touchMove', [[dx + 45, dy], [bx, by]]); await p.waitForTimeout(700)
  ok(await tooting() && (await side())[0] > 30, 'the ring still follows while tooting')
  await touch('touchEnd', []); await p.waitForTimeout(300)
  ok(!await tooting(), 'letting go stops the toot')
  for (const [s, off] of [[80, 0], [180, 0.3]]) { await ride(p, s, off); await p.waitForTimeout(900); await shot(p, `river-1-${s}`) }
  await ride(p, 251)
  await p.getByText('Broth Bend: done!').waitFor({ timeout: 9000 })
  ok(await p.getByText('Doughnut').count() > 0, 'finishing unlocks the doughnut hat')
  await click(p, 'Next: Pumpkin Rapids'); await p.locator('#hud').waitFor()
  await ride(p, 42, -0.5); await p.waitForTimeout(250); await shot(p, 'river-pop1')
  ok(await p.getByText('POP!').isVisible(), 'forks burst the doughnut')
  await p.waitForTimeout(400); await shot(p, 'river-pop2'); await p.getByText('POP!').waitFor({ state: 'hidden', timeout: 6000 }); await p.waitForTimeout(300); await shot(p, 'river-pop3')
  ok(parseInt(await p.locator('#height').textContent()) < 15, 'a burst puts you back at the last ladle')
  for (const s of [40, 84, 108, 148]) { await ride(p, s); await p.waitForTimeout(700); await shot(p, `river-2-${s}`) }
  await p.keyboard.down('ArrowRight'); await p.waitForTimeout(700)
  await ride(p, 152, -0.8)
  await p.keyboard.down('Space'); await p.waitForTimeout(700); await shot(p, 'river-over'); await p.waitForTimeout(1800)
  await p.keyboard.up('Space'); await p.keyboard.up('ArrowRight')
  ok(parseInt(await p.locator('#height').textContent()) < 60 + 80, 'going over an open edge puts you back')
  await click(p, 'Menu'); await click(p, 'Leave')
  await click(p, 'Play solo'); await click(p, 'Climb'); await click(p, 'Under the Sink')
  await p.locator('#hud').waitFor(); await p.waitForTimeout(700); await shot(p, 'climb-after')
  ok(true, 'climbs still open after a river')
  await p.context().close()

  const host = await open('host', 390, 780)
  await click(host, 'Create room'); await click(host, 'Open room')
  const code = await host.locator('.code').textContent()
  const guests = await Promise.all([[320, 568], [390, 700]].map(([w, h], i) => open(`guest${i + 1}`, w, h, `#${code}`)))
  for (const g of guests) { await click(g, 'Join'); await g.getByRole('button', { name: 'Ready!' }).waitFor({ timeout: 14000 }) }
  await host.getByRole('button', { name: 'River Run', exact: true }).click()
  await guests[0].getByText('Next: Broth Bend').waitFor()
  await shot(host, 'river-lobby')
  ok(await host.locator('.tile').count() === 8 && await host.locator('.tile.locked').count() === 7 && await guests[0].locator('.tile.locked').count() === 7, 'a room starts with only level 1 open, and everyone can see that')
  ok(await host.locator('.tile').nth(1).isDisabled() && await guests[0].locator('.tile').first().isDisabled(), 'locked levels cannot be picked, and guests cannot pick')
  ok(await guests[0].evaluate(() => document.querySelector('#screen').scrollWidth <= 320), 'the map fits 320 px')
  await guests[0].locator('.map').scrollIntoViewIfNeeded(); await shot(guests[0], 'room-map-guest')
  await Promise.all(guests.map((g) => click(g, 'Ready!')))
  await host.getByRole('button', { name: 'Start', exact: true }).click()
  const all = [host, ...guests]
  await Promise.all(all.map((q) => q.locator('#hud').waitFor()))
  await Promise.all(all.map(async (q) => { const v = q.viewportSize(); await q.mouse.move(v.width * 0.8, v.height * 0.8); await q.mouse.down() }))
  await host.waitForTimeout(2500)
  await shot(host, 'river-three'); await shot(guests[0], 'river-flat')
  const at = await Promise.all(all.map(async (q) => parseInt(await q.locator('#height').textContent())))
  ok(Math.min(...at) > 5 && Math.max(...at) - Math.min(...at) < 6, `everyone sees the same ride: ${at.join(', ')} m`)
  await host.evaluate(() => window.ride(90, -0.5))
  await guests[0].getByText('POP!').waitFor({ timeout: 3000 }); await shot(guests[0], 'river-flat-pop')
  await guests[0].getByText('POP!').waitFor({ state: 'hidden', timeout: 4000 })
  ok(parseInt(await guests[0].locator('#height').textContent()) < 84, 'friends see the burst and go back together')
  await guests[0].waitForTimeout(500)
  await host.evaluate(() => window.ride(251, 0))
  await Promise.all(all.map((q) => q.getByText('Level 2 unlocked!').waitFor({ timeout: 9000 })))
  ok(true, 'finishing level 1 shows everyone that level 2 is unlocked')
  await host.waitForTimeout(1600); await shot(host, 'room-unlock'); await shot(guests[0], 'room-unlock-guest')
  await click(host, 'Back to lobby')
  await guests[0].getByText('Next: Pumpkin Rapids').waitFor()
  ok(await host.locator('.tile.locked').count() === 6 && await guests[1].locator('.tile.locked').count() === 6, 'the lobby map opens up for everyone')
  await host.locator('.map').scrollIntoViewIfNeeded(); await shot(host, 'room-map')
  await Promise.all(guests.map((g) => click(g, 'Ready!')))
  await host.getByRole('button', { name: 'Start', exact: true }).click()
  await Promise.all(all.map((q) => q.locator('#hud').waitFor()))
  await Promise.all(all.map(async (q) => { const v = q.viewportSize(); await q.mouse.move(v.width * 0.8, v.height * 0.8); await q.mouse.up(); await q.mouse.down() }))
  await host.waitForTimeout(800)
  await host.context().close()
  await guests[0].getByText('hosting now').waitFor({ timeout: 14000 })
  const before = parseInt(await guests[0].locator('#height').textContent())
  await guests[0].waitForTimeout(2000)
  ok(parseInt(await guests[0].locator('#height').textContent()) > before, 'the ride carries on when the host leaves')
  ok(errors.length === 0, `no page errors or failed requests ${errors.join('; ')}`)
} catch (e) { console.error(e.message, errors); process.exitCode = 1 } finally {
  await browser.close(); relay.close(); await server.close(); process.exit()
}
