import './style.css'
import { Audio } from './audio'
import { Input } from './input'
import { Client } from './net/client'
import type { Game, GameEvents } from './net/game'
import { Host } from './net/host'
import type { Results } from './net/protocol'
import { cleanCode, newCode, openRoom } from './net/transport'
import { BEANS, EMOTES, Renderer, drawBean } from './render'
import { LEVELS } from './sim/levels'
import type { View } from './sim/sim'

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const stage = $('stage'), screenEl = $('screen'), hud = $('hud'), note = $('note'), emoteBox = $('emotes')

// ---------- saved settings ----------
interface Save { name: string; kind: number; volume: number; toots: boolean; music: boolean; reduced: boolean; left: boolean; best: Record<string, number> }
const KEY = 'bean-voyage'
const defaults: Save = {
  name: '', kind: 0, volume: 0.7, toots: true, music: true, left: false, best: {},
  reduced: matchMedia('(prefers-reduced-motion: reduce)').matches,
}
let save: Save = defaults
try { save = { ...defaults, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') } } catch { /* private mode or bad data */ }
const persist = () => { try { localStorage.setItem(KEY, JSON.stringify(save)) } catch { /* storage unavailable */ } }

/** Lets a player who drops out reclaim their seat; lives only as long as the tab. */
function tabId(): string {
  try {
    const id = sessionStorage.getItem('bv-id') ?? crypto.randomUUID()
    sessionStorage.setItem('bv-id', id)
    return id
  } catch { return crypto.randomUUID() }
}

const audio = new Audio()
const renderer = new Renderer($<HTMLCanvasElement>('view'))
const callOut = (e: number) => { game?.emote(e); emoteBox.hidden = true }
const input = new Input($('view'), $('megaBtn'), callOut)
const applySettings = () => {
  audio.setVolume(save.volume)
  audio.tootsOn = save.toots
  audio.musicOn = save.music
  renderer.reduced = save.reduced
  stage.classList.toggle('left', save.left)
}
applySettings()
addEventListener('pointerdown', () => audio.unlock())
addEventListener('keydown', () => audio.unlock())
document.addEventListener('contextmenu', (e) => { if (!(e.target instanceof HTMLInputElement)) e.preventDefault() })
document.addEventListener('gesturestart', (e) => e.preventDefault())

// ---------- tiny DOM helpers (text only, so nicknames can never become markup) ----------
type Kid = Node | string
function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> & { class?: string } = {}, ...kids: Kid[]): HTMLElementTagNameMap[K] {
  const n = document.createElement(tag)
  const { class: cls, ...rest } = props
  if (cls) n.className = cls
  Object.assign(n, rest)
  n.append(...kids)
  return n
}
const btn = (label: string, onclick: () => void, cls = '', disabled = false) =>
  el('button', { class: `big ${cls}`, disabled, onclick: () => { audio.tap(); onclick() } }, label)
function show(...kids: Kid[]): void {
  const y = screenEl.scrollTop
  screenEl.replaceChildren(...kids)
  screenEl.scrollTop = y
}
const time = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`

// ---------- state ----------
let game: Game | null = null
let code = ''
let ready = false
let last: View | null = null
let results: Results | null = null
let menuOpen = false
/** Bumped whenever we leave, so a slow connection cannot reopen a cancelled room. */
let attempt = 0

const solo = () => game instanceof Host && game.solo
const clearHash = () => history.replaceState(null, '', location.pathname + location.search)
const wantedLevel = (): number => Math.max(0, LEVELS.findIndex((l) => !save.best[l.id]))

function goHome(): void {
  attempt++
  game?.leave()
  game = null
  last = null
  results = null
  menuOpen = false
  hud.hidden = true
  input.enabled = false
  clearHash()
  home()
}

// ---------- screens ----------
function beanPicker(selected: number, taken: Set<number>, pick: (k: number) => void): HTMLElement {
  return el('div', { class: 'beans' }, ...BEANS.map((b, k) => {
    const cv = el('canvas', { width: 112, height: 104 })
    const c = cv.getContext('2d')!
    c.translate(56, 54)
    drawBean(c, k, 30)
    const n = el('button', { disabled: taken.has(k), onclick: () => { audio.tap(); pick(k) } }, cv, b.name)
    n.setAttribute('aria-pressed', String(k === selected))
    return n
  }))
}

function profile(): HTMLElement {
  const name = el('input', { type: 'text', value: save.name, maxLength: 12, placeholder: 'Bean', autocomplete: 'off', id: 'name' })
  name.oninput = () => { save.name = name.value; persist() }
  const card = el('div', { class: 'card' }, el('label', {}, 'Your name', name),
    beanPicker(save.kind, new Set(), (k) => { save.kind = k; persist(); card.replaceWith(profile()) }))
  return card
}

function home(message = ''): void {
  show(
    el('h1', {}, 'Bean', el('br'), 'Voyage'),
    el('p', { class: 'lede' }, 'One flying soup pot. Up to four gassy beans. Nobody can steer it alone.'),
    ...(message ? [el('div', { class: 'card' }, el('p', {}, message))] : []),
    btn('Play solo', () => levelSelect()),
    el('div', { class: 'row' }, btn('Create room', createScreen, 'alt'), btn('Join room', () => joinScreen(), 'alt')),
    el('div', { class: 'row' }, btn('How to play', howTo, 'ghost'), btn('Settings', () => settings(home), 'ghost')),
  )
}

function levelSelect(): void {
  show(
    el('h2', {}, 'Pick a climb'),
    ...LEVELS.map((l, i) => {
      const b = btn('', () => startSolo(i), 'alt level')
      b.append(l.name, el('small', {}, save.best[l.id] ? `Best ${time(save.best[l.id])}` : `${l.exit} m`))
      return b
    }),
    btn('Back', () => home(), 'ghost'),
  )
}

function howTo(): void {
  const p = (a: string, b: string) => el('p', {}, el('b', {}, a), ' ', b)
  show(
    el('h2', {}, 'How to play'),
    el('div', { class: 'card' },
      p('Hold', 'anywhere to toot. Drag towards where you want to go.'),
      p('Rest', 'on ledges. Gas refills twice as fast when the pot is sitting still on something.'),
      p('Mega:', 'hold the button for a second, then let go for one big blast.'),
      p('Solo', 'gives you two beans. One thumb moves both; two thumbs drive one each.'),
      p('Peppers', 'fill everyone’s gas and add power. Ladles save your place.'),
      p('↺', 'returns the pot to the last ladle. With friends, most of you must press it.')),
    el('div', { class: 'card fine' }, el('p', {}, 'Keyboard: arrows or WASD to fly, Shift for mega, 1–4 to call out.')),
    btn('Got it', () => home()),
  )
}

function settings(back: () => void): void {
  const check = (label: string, k: 'toots' | 'music' | 'reduced' | 'left') => {
    const i = el('input', { type: 'checkbox', checked: save[k] })
    i.onchange = () => { save[k] = i.checked; persist(); applySettings() }
    return el('label', { class: 'set' }, label, i)
  }
  const vol = el('input', { type: 'range', min: '0', max: '1', step: '0.05', value: String(save.volume) })
  vol.oninput = () => { save.volume = Number(vol.value); persist(); applySettings() }
  show(
    el('h2', {}, 'Settings'),
    el('div', { class: 'card' }, el('label', { class: 'set' }, 'Volume', vol), check('Toot sounds', 'toots'),
      check('Music', 'music'), check('Reduce motion', 'reduced'), check('Left-handed buttons', 'left')),
    btn('Done', back),
  )
}

const ipNotice = () => el('div', { class: 'card fine' },
  el('p', {}, 'Rooms connect players’ devices directly, so people in a room can technically see each other’s IP address. Play with people you trust.'))

function createScreen(): void {
  show(el('h2', {}, 'Create a room'), profile(), ipNotice(),
    btn('Open room', createRoom), btn('Back', () => home(), 'ghost'))
}

function joinScreen(prefill = ''): void {
  const field = el('input', { type: 'text', value: prefill, maxLength: 6, autocomplete: 'off', placeholder: 'ABC234', id: 'code' })
  field.autocapitalize = 'characters'
  field.oninput = () => { field.value = cleanCode(field.value) }
  const go = () => { if (field.value.length === 6) joinRoom(field.value); else field.focus() }
  field.onkeydown = (e) => { if (e.key === 'Enter') go() }
  show(el('h2', {}, 'Join a room'), el('div', { class: 'card' }, el('label', {}, 'Room code', field)),
    profile(), ipNotice(), btn('Join', go), btn('Back', goHome, 'ghost'))
}

function connecting(text: string): void {
  show(el('h2', {}, text), el('p', { class: 'lede' }, 'This can take a few seconds.'), btn('Cancel', goHome, 'ghost'))
}

let qrFor = ''
let qrImg: HTMLElement | null = null
async function qr(url: string): Promise<void> {
  const { default: make } = await import('qrcode-generator')
  const q = make(0, 'M')
  q.addData(url)
  q.make()
  qrFor = url
  qrImg = el('img', { class: 'qr', src: q.createDataURL(4, 8), alt: 'QR code for the room link' })
  if (game && !game.playing && !results) lobby()
}

function lobby(): void {
  const g = game!
  const url = `${location.origin}${location.pathname}${location.search}#${code}`
  if (qrFor !== url) { qrImg = null; qr(url).catch(() => {}) }
  const share = btn('Share link', async () => {
    try {
      if (navigator.share) await navigator.share({ title: 'Bean Voyage', text: `Hop in my soup pot! Code ${code}`, url })
      else { await navigator.clipboard.writeText(url); share.textContent = 'Link copied' }
    } catch { /* cancelled, or clipboard refused: the code is on screen */ }
  }, 'alt')
  const me = g.players.find((p) => p.slot === g.mySlot)
  const taken = new Set(g.players.filter((p) => p.slot !== g.mySlot).map((p) => p.kind))
  const waiting = g.players.filter((p) => p.online && !p.ready)
  const level = LEVELS[g.level]
  const items: Kid[] = [
    el('div', { class: 'card' }, el('div', { class: 'code' }, code), ...(qrImg && g.isHost ? [qrImg] : [])),
    share,
    el('div', { class: 'card' },
      el('ul', { class: 'players' }, ...g.players.map((p) => el('li', {},
        el('span', {}, `${p.name}${p.slot === g.mySlot ? ' (you)' : ''}`),
        el('span', {}, !p.online ? 'Reconnecting…' : p.slot === 0 ? 'Host' : p.ready ? 'Ready' : 'Not ready')))),
      beanPicker(me?.kind ?? 0, taken, (k) => { save.kind = k; persist(); g.setKind(k) })),
  ]
  if (g instanceof Host) {
    items.push(
      btn(`Level: ${level.name}`, () => g.setLevel((g.level + 1) % LEVELS.length), 'alt'),
      btn(waiting.length ? `Waiting for ${waiting[0].name}` : g.players.length > 1 ? 'Start' : 'Start alone', () => g.start(), '', waiting.length > 0))
  } else {
    items.push(
      el('p', { class: 'lede' }, g.playing ? 'They are mid-climb. You join on the next one.' : `Next: ${level.name}`),
      btn(ready ? 'Not ready' : 'Ready!', () => { ready = !ready; g.setReady(ready) }, ready ? 'alt' : ''))
  }
  items.push(btn('Leave', goHome, 'ghost'))
  show(...items)
}

const AWARDS: [string, (s: Results['stats'][number]) => number][] = [
  ['Hot air champion', (s) => s.tootTime],
  ['Quiet but deadly', (s) => -s.tootTime],
  ['Mega mouthful', (s) => s.megas],
]

function resultScreen(): void {
  const g = game!, r = results!, l = LEVELS[g.level]
  const line = (a: string, b: string) => el('li', {}, el('span', {}, a), el('span', {}, b))
  const who = (s: Results['stats'][number]) => solo() ? BEANS[s.kind & 3].name : g.players.find((p) => p.slot === s.slot)?.name ?? BEANS[s.kind & 3].name
  const awards = AWARDS.flatMap(([title, f]) => {
    const top = [...r.stats].sort((a, b) => f(b) - f(a))[0]
    return top && f(top) !== 0 ? [line(title, who(top))] : []
  })
  const items: Kid[] = [
    el('h2', {}, `Out of the ${l.name.replace(/^(The|Under the) /, '')}!`),
    el('div', { class: 'card' }, el('ul', { class: 'results' }, line('Time', time(r.time)), line('Best', time(save.best[l.id] ?? r.time)),
      line('Big falls', String(r.falls)), line('Peppers', `${r.peppers} of ${l.peppers.length}`), ...awards)),
  ]
  if (g instanceof Host) {
    if (g.level + 1 < LEVELS.length) items.push(btn(`Next: ${LEVELS[g.level + 1].name}`, () => { g.level++; g.start() }))
    items.push(btn('Climb again', () => g.start(), 'alt'))
    if (!g.solo) items.push(btn('Back to lobby', () => { results = null; last = null; g.toLobby() }, 'alt'))
  } else items.push(el('p', { class: 'lede' }, 'The host picks what is next.'))
  items.push(btn(solo() ? 'Home' : 'Leave', goHome, 'ghost'))
  show(...items)
}

function pauseMenu(): void {
  const g = game!
  menuOpen = true
  input.reset()
  // Solo stops the clock; friends keep flying while you look at the menu.
  if (g instanceof Host && g.solo) g.setPaused(true)
  show(el('h2', {}, 'Taking a breather'), btn('Keep climbing', closeMenu), btn('Settings', () => settings(pauseMenu), 'alt'), btn('Leave', goHome, 'ghost'))
}
function closeMenu(): void {
  menuOpen = false
  show()
  if (game instanceof Host) game.setPaused(false)
}

// ---------- game events ----------
const events: GameEvents = {
  lobby() { if (game && !game.playing && !results && !menuOpen) lobby() },
  start(level) {
    results = null
    last = null
    menuOpen = false
    renderer.begin(LEVELS[level])
    hud.hidden = false
    input.reset()
    input.enabled = true
    $('emoteBtn').hidden = solo()
    emoteBox.hidden = true
    show()
  },
  pause(on) { if (on) input.reset() },
  end(r) {
    results = r
    menuOpen = false
    input.enabled = false
    hud.hidden = true
    audio.toots(null)
    audio.win()
    const id = LEVELS[game!.level].id
    if (!save.best[id] || r.time < save.best[id]) { save.best[id] = r.time; persist() }
    resultScreen()
  },
  emote(slot, e) { renderer.emote(slot, e); audio.tap() },
  lost(why) {
    goHome()
    home({
      'host-left': 'The host left, so that pot has landed. Ask a friend to open a new room.',
      timeout: 'No room answered. Check the code and that the host still has the game open. If both are right, a network may be blocking direct connections: try another Wi-Fi network, or let someone else host.',
      blocked: 'Your networks will not allow a direct connection. Try another Wi-Fi network, or let someone else host.',
      full: 'That pot already has four beans.',
      version: 'You and the host have different versions. Refresh the page on both devices.',
    }[why])
  },
}

function startSolo(level: number): void {
  const h = new Host(null, events, save.name, save.kind)
  h.level = level
  game = h
  h.start()
}

async function createRoom(): Promise<void> {
  const mine = ++attempt
  connecting('Opening your room…')
  code = newCode()
  try {
    const net = await openRoom(code)
    if (mine !== attempt) return net.leave()
    history.replaceState(null, '', `#${code}`)
    // The constructor reports the first lobby before `game` exists, so draw it here.
    const h = new Host(net, events, save.name, save.kind)
    game = h
    h.setLevel(wantedLevel())
  } catch {
    if (mine === attempt) { goHome(); home('Could not open a room. Check your connection and try again.') }
  }
}

async function joinRoom(c: string): Promise<void> {
  const mine = ++attempt
  code = c
  ready = false
  connecting(`Looking for ${c}…`)
  try {
    const net = await openRoom(c)
    if (mine !== attempt) return net.leave()
    history.replaceState(null, '', `#${c}`)
    game = new Client(net, events, { pid: tabId(), name: save.name, kind: save.kind })
  } catch {
    if (mine === attempt) { goHome(); home('Could not connect. Check your connection and try again.') }
  }
}

// ---------- HUD ----------
$('menuBtn').onclick = () => { audio.tap(); if (menuOpen) closeMenu(); else pauseMenu() }
$('voteBtn').onclick = () => { audio.tap(); game?.vote() }
$('emoteBtn').onclick = () => { emoteBox.hidden = !emoteBox.hidden }
EMOTES.forEach((t, e) => emoteBox.append(el('button', { onclick: () => callOut(e) }, t)))
const heightEl = $('height'), clockEl = $('clock'), netEl = $('net'), pin = $('progress').firstElementChild as HTMLElement
const setText = (n: HTMLElement, t: string) => { if (n.textContent !== t) n.textContent = t }

function drawHud(g: Game, v: View): void {
  const l = LEVELS[g.level]
  setText(heightEl, `${Math.max(0, Math.round(v.y - 1))} m`)
  setText(clockEl, time(v.t))
  setText(netEl, g.isHost ? (solo() ? '' : 'Host') : g.ping ? `${g.ping} ms` : '')
  pin.style.bottom = `${Math.min(100, Math.max(0, (v.y / l.exit) * 100))}%`
  let msg = ''
  if (g.paused && !menuOpen) msg = g.isHost ? '' : 'Paused: the host stepped away'
  else if (!v.beans.some((b) => b.slot === g.mySlot)) msg = 'Watching. You join on the next climb.'
  else if (v.votes) msg = `Back to the ladle? ${v.votes} of ${Math.floor(v.voters / 2) + 1} votes`
  else if (v.t < 7) msg = l.hint
  setText(note, msg)
}

/** Sounds and shakes come from comparing frames, so host and guests share one path. */
function react(prev: View, v: View): void {
  if (v.peppers !== prev.peppers) { audio.pepper(); renderer.bump(0.2) }
  if (v.checkpoint > prev.checkpoint) audio.ladle()
  if (v.hits > prev.hits) { audio.hot(); renderer.bump(0.8); navigator.vibrate?.(60) }
  v.beans.forEach((b, i) => {
    const p = prev.beans[i]
    if (p && p.slot === b.slot && b.burst > p.burst) { audio.mega(); renderer.burst(v, i, b.dir, 26); renderer.bump(0.5); navigator.vibrate?.(35) }
  })
}

let then = performance.now()
let speed = { x: 0, y: 0 }
let demo = 0
function frame(now: number): void {
  requestAnimationFrame(frame)
  const dt = Math.min(0.25, (now - then) / 1000)
  then = now
  const g = game
  const v = g ? g.frame(dt, input.read(solo())) : null
  // The frame above may have ended the round or the game.
  if (g && v && game === g && (g.playing || results)) {
    const running = g.playing && !g.paused
    if (last && running && dt > 0) {
      react(last, v)
      const s = { x: (v.x - last.x) / dt, y: (v.y - last.y) / dt }
      const jolt = Math.hypot(s.x - speed.x, s.y - speed.y)
      if (jolt > 4.5 && jolt < 40) { audio.clang(Math.min(1, jolt / 12)); renderer.bump(jolt / 40) }
      speed = s
    }
    renderer.draw(LEVELS[g.level], v, dt, solo() ? 0 : g.mySlot, new Map(solo() ? [] : g.players.map((p) => [p.slot, p.name])))
    audio.toots(running ? v : null)
    audio.music(running ? v.y / LEVELS[g.level].exit : null)
    if (g.playing) drawHud(g, v)
    last = v
  } else {
    demo += save.reduced ? 0 : dt
    audio.toots(null)
    renderer.draw(LEVELS[0], {
      t: demo, x: 5 + Math.sin(demo * 0.6) * 2.2, y: 26 + Math.sin(demo * 1.1) * 0.4, a: Math.sin(demo * 0.6) * 0.2,
      beans: [0, 1, 2, 3].map((i) => ({ slot: i, kind: i, gas: 100, dir: Math.PI / 2, toot: !save.reduced && Math.sin(demo * 2 + i * 1.7) > 0.2, charge: 0, burst: 0 })),
      peppers: 0, checkpoint: -1, falls: 0, boost: 0, votes: 0, voters: 0, hits: 0, done: false,
    }, dt, -1, new Map(), true)
  }
}

document.addEventListener('visibilitychange', () => {
  input.reset()
  if (game instanceof Host && !menuOpen) game.setPaused(document.hidden)
  if (document.hidden) audio.toots(null)
})
addEventListener('pagehide', () => { game?.leave() })

// ---------- go ----------
const linked = cleanCode(location.hash.slice(1))
if (linked.length === 6) joinScreen(linked)
else home()
requestAnimationFrame(frame)
