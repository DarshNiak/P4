import './style.css'
import { Audio } from './audio'
import { Input } from './input'
import { Client } from './net/client'
import type { Game, GameEvents } from './net/game'
import { Host } from './net/host'
import { type Mode, type Results, TEAMS } from './net/protocol'
import { type Transport, cleanCode, newCode, openRoom } from './net/transport'
import { RIVER_LOOKS } from './looks'
import { HATS, earned } from './hats'
import { BEANS, EMOTES, type GameRenderer, type Quality, Renderer, THEMES, drawBean, drawHat } from './render'
import { CFG } from './sim/config'
import { Practice, STEPS } from './practice'
import { RIVERS, along, heading } from './sim/course'
import { LEVELS, type Level, PRACTICE, RIVER_BASE, getLevel, isDaily, today } from './sim/levels'
import type { View } from './sim/sim'

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const stage = $('stage'), screenEl = $('screen'), hud = $('hud'), note = $('note'), emoteBox = $('emotes')

// ---------- saved settings ----------
interface Save { name: string; kind: number; hat: number; hats: number[]; volume: number; toots: number; music: number; learned: boolean; reduced: boolean; left: boolean; quality: Quality; best: Record<string, number> }
const KEY = 'bean-voyage'
const defaults: Save = {
  name: '', kind: 0, hat: 0, hats: [], volume: 0.7, toots: 1, music: 1, learned: false, left: false, quality: 'auto', best: {},
  reduced: matchMedia('(prefers-reduced-motion: reduce)').matches,
}
let save: Save = defaults
try { save = { ...defaults, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') } } catch { /* private mode or bad data */ }
// These were on/off switches before they were sliders.
save.toots = Number(save.toots)
save.music = Number(save.music)
// Yesterday's pots are gone, so their times can go too.
for (const id of Object.keys(save.best)) if (id.startsWith('daily-') && id !== `daily-${today()}`) delete save.best[id]
if (!save.hats.includes(save.hat)) save.hat = 0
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
// Three dimensions where the device can, flat drawings where it cannot.
let portraits: typeof import('./three/renderer') | null = null
async function makeRenderer(): Promise<GameRenderer> {
  try {
    const three = await import('./three/renderer')
    const r = new three.Renderer3D($<HTMLCanvasElement>('view'))
    portraits = three
    return r
  } catch (e) {
    console.warn('3D is not available, using flat graphics.', e)
    const old = $<HTMLCanvasElement>('view'), fresh = old.cloneNode() as HTMLCanvasElement
    old.replaceWith(fresh)
    return new Renderer(fresh)
  }
}
const renderer = await makeRenderer()
renderer.onPop = (n) => audio.bubble(n)
const callOut = (e: number) => { game?.emote(e); emoteBox.hidden = true }
const input = new Input($('view'), $('megaBtn'), callOut)
let quality: Quality = 'auto'
const applySettings = () => {
  audio.setLevels(save.volume, save.toots, save.music)
  renderer.reduced = save.reduced
  if (quality !== save.quality) renderer.setQuality(quality = save.quality)
  stage.classList.toggle('left', save.left)
  input.lefty = save.left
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
  screenEl.className = ''
  screenEl.replaceChildren(...kids)
  screenEl.scrollTop = y
}
const time = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`

// ---------- state ----------
let game: Game | null = null
let code = ''
let practice: Practice | null = null
let last: View | null = null
let results: Results | null = null
let menuOpen = false
let net: Transport | null = null
let newHats: number[] = []
let flash = { text: '', until: 0 }
/** Bumped whenever we leave, so a slow connection cannot reopen a cancelled room. */
let attempt = 0

const solo = () => game instanceof Host && game.solo
/** Players who skipped the name box go by their bean's name, so awards still make sense. */
const nameOf = (p: { name: string; kind: number }) => p.name === 'Bean' ? BEANS[p.kind & 3].name : p.name
const teamOf = (g: Game, slot = g.mySlot) => g.players.find((p) => p.slot === slot)?.team ?? 0
const levelOf = (g: Game) => getLevel(g.level)!
const clearHash = () => history.replaceState(null, '', location.pathname + location.search)

function goHome(): void {
  attempt++
  game?.leave()
  game = null
  net = null
  last = null
  results = null
  keepAwake(false)
  menuOpen = false
  hud.hidden = true
  input.enabled = false
  clearHash()
  home()
}

// ---------- screens ----------
function beanPicker(selected: number, taken: Set<number>, hat: number, pick: (k: number) => void): HTMLElement {
  return el('div', { class: 'beans' }, ...BEANS.map((b, k) => {
    const cv = el('canvas', { width: 112, height: 104 })
    if (portraits) portraits.beanPortrait(cv, k, k === selected ? hat : 0)
    else {
      const c = cv.getContext('2d')!
      c.translate(56, 62)
      drawBean(c, k, 27)
      if (k === selected) drawHat(c, hat, k, 27)
    }
    const n = el('button', { disabled: taken.has(k), onclick: () => { audio.tap(); pick(k) } }, cv, b.name)
    n.setAttribute('aria-pressed', String(k === selected))
    return n
  }))
}

function hatPicker(pick: (h: number) => void): HTMLElement {
  return el('div', { class: 'hats' }, ...HATS.map((h, i) => {
    const has = i === 0 || save.hats.includes(i)
    const cv = el('canvas', { width: 80, height: 72 })
    const c = cv.getContext('2d')!
    if (has && portraits) portraits.hatPortrait(cv, i)
    else if (has) { c.translate(40, 88); drawHat(c, i, 0, 44) }
    else {
      c.translate(40, 88); c.fillStyle = '#a98f6a'; c.font = '800 34px sans-serif'; c.textAlign = 'center'; c.fillText('?', 0, -38) }
    const b = el('button', { disabled: !has, title: has ? h.name : h.how, onclick: () => { audio.tap(); pick(i) } }, cv)
    b.setAttribute('aria-label', has ? h.name : `Locked. ${h.how}`)
    b.setAttribute('aria-pressed', String(save.hat === i))
    return b
  }))
}

function wardrobe(): void {
  show(
    el('h2', {}, 'Hats'),
    el('div', { class: 'card' }, beanPicker(save.kind, new Set(), save.hat, (k) => { save.kind = k; persist(); wardrobe() }),
      hatPicker((h) => { save.hat = h; persist(); wardrobe() })),
    el('div', { class: 'card' }, el('ul', { class: 'results' }, ...HATS.slice(1).map((h, i) =>
      el('li', {}, el('span', {}, h.how), el('span', {}, save.hats.includes(i + 1) ? h.name : 'Locked'))))),
    btn('Done', () => home()),
  )
}

function profile(): HTMLElement {
  const name = el('input', { type: 'text', value: save.name, maxLength: 12, placeholder: 'Bean', autocomplete: 'off', id: 'name' })
  name.oninput = () => { save.name = name.value; persist() }
  const card = el('div', { class: 'card' }, el('label', {}, 'Your name', name),
    beanPicker(save.kind, new Set(), save.hat, (k) => { save.kind = k; persist(); card.replaceWith(profile()) }))
  return card
}

/** Someone who has never finished anything gets the practice flight offered first. */
const newcomer = () => !save.learned && !Object.keys(save.best).length && !save.hats.length

function home(message = ''): void {
  show()
  screenEl.className = 'home'
  screenEl.append(
    el('h1', {}, 'Bean', el('br'), 'Voyage'),
    el('p', { class: 'lede' }, 'One flying soup pot. Up to four gassy beans. Nobody can steer it alone.'),
    ...(message ? [el('div', { class: 'card' }, el('p', {}, message))] : []),
    ...(newcomer() ? [btn('Learn to fly', () => startSolo(PRACTICE)), btn('Play solo', levelSelect, 'alt')] : [btn('Play solo', levelSelect)]),
    btn(save.best[`daily-${today()}`] ? `Daily Pot: ${time(save.best[`daily-${today()}`])}` : 'Daily Pot', () => startSolo(today()), 'gold'),
    el('div', { class: 'row' }, btn('Create room', createScreen, 'alt'), btn('Join room', () => joinScreen(), 'alt')),
    el('div', { class: 'row three' }, btn('Help', howTo, 'ghost'), btn('Hats', wardrobe, 'ghost'), btn('Settings', () => settings(home), 'ghost')),
  )
}

/** A thumbnail of a level's colours: sky, land and soup. */
function swatch(l: Level, text: string): HTMLElement {
  const n = el('i', { class: 'swatch' }, text)
  const R = l.river && RIVER_LOOKS[l.river.scene], T = THEMES[l.theme]
  n.style.background = R ? `linear-gradient(170deg, ${R.sky} 32%, ${R.crust} 33% 44%, ${R.soup} 45%)` : `linear-gradient(170deg, ${T.shape} 55%, ${T.solid} 56%)`
  return n
}
const place = (l: Level) => l.river ? RIVER_LOOKS[l.river.scene].place : l.hint

/** The room's levels. Everybody sees the same map; only the host can choose from it. */
function levelMap(g: Game): HTMLElement {
  const river = g.mode === 'river', list = river ? RIVERS : LEVELS, base = river ? RIVER_BASE : 0, open = river ? g.open.river : g.open.climb
  const tile = (n: number, kid: Kid, label: string, locked: boolean) => {
    const b = el('button', { class: `tile${locked ? ' locked' : ''}`, disabled: locked || !(g instanceof Host), onclick: () => { audio.tap(); if (g instanceof Host) g.setLevel(n) } }, kid)
    b.setAttribute('aria-label', label)
    b.setAttribute('aria-pressed', String(n === g.level))
    return b
  }
  const now = levelOf(g)
  return el('div', { class: 'card' },
    el('div', { class: 'map' }, ...list.map((l, i) => tile(base + i, swatch(l, i < open ? String(i + 1) : '🔒'), `Level ${i + 1}: ${l.name}${i < open ? '' : ', locked'}`, i >= open)),
      ...(river ? [] : [tile(today(), el('i', { class: 'swatch day' }, 'Daily'), 'Daily Pot', false)])),
    el('p', {}, el('b', {}, isDaily(g.level) ? 'Daily Pot' : `Level ${g.level - base + 1}: ${now.name}`), el('br'), place(now)),
    el('p', { class: 'fine' }, open < list.length ? `Finish level ${open} together to unlock level ${open + 1}.` : 'Every level is unlocked!'))
}

/** Shown to the whole room when a finish opens something new. */
function unlockCard(n: number): HTMLElement {
  const l = getLevel(n)!, i = l.river ? n - RIVER_BASE : n
  return el('div', { class: `card unlock${save.reduced ? ' calm' : ''}`, role: 'status' },
    el('div', { class: 'scene' }, swatch(l, String(i + 1)), el('span', { class: 'lock' }, '🔒'), el('span', { class: 'lock off' }, '🔓')),
    el('div', {}, el('b', {}, `Level ${i + 1} unlocked!`), el('p', { class: 'name' }, l.name), el('p', {}, place(l))))
}

let picked: 'climb' | 'river' = 'climb'
function tabs(now: string, options: [string, string][], pick: (id: string) => void): HTMLElement {
  return el('div', { class: `row tabs n${options.length}` }, ...options.map(([id, label]) => {
    const b = btn(label, () => pick(id), id === now ? 'gold' : 'alt')
    b.setAttribute('aria-pressed', String(id === now))
    return b
  }))
}
function levelSelect(): void {
  const river = picked === 'river'
  show(
    el('h2', {}, 'Play solo'),
    tabs(picked, [['climb', 'Climb'], ['river', 'River Run']], (id) => { picked = id as typeof picked; levelSelect() }),
    el('p', { class: 'lede' }, river ? 'Ride the soup rapids in a doughnut.' : 'Fly the pot to the top.'),
    ...(river ? RIVERS : LEVELS).map((l, i) => {
      const b = btn('', () => startSolo(river ? RIVER_BASE + i : i), 'alt level')
      b.append(swatch(l, String(i + 1)), el('span', {}, l.name), el('small', {}, save.best[l.id] ? `Best ${time(save.best[l.id])}` : `${l.exit} m`))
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
      p('River Run', 'has its own controls. Slide round the ring to run round the tube, and hold TOOT to shoot away from your back. Stand left to go right. Forks burst the doughnut and edges with no crust tip you off. Either way, it is back to the last ladle!'),
      p('Pot Race:', 'in a room, split into two teams and race to the top. The see-through pot is the other team. Best of three wins.'),
      p('↺', 'returns the pot to the last ladle. With friends, most of you must press it.')),
    el('div', { class: 'card fine' }, el('p', {}, 'Keyboard: arrows or WASD to fly, Shift for mega, 1–4 to call out. On the river, arrows run round the tube and Space toots.')),
    btn('Practice flight', () => startSolo(PRACTICE), 'alt'),
    btn('Got it', () => home()),
  )
}

function settings(back: () => void): void {
  const check = (label: string, k: 'reduced' | 'left') => {
    const i = el('input', { type: 'checkbox', checked: save[k] })
    i.onchange = () => { save[k] = i.checked; persist(); applySettings() }
    return el('label', { class: 'set' }, label, i)
  }
  const gfx = el('select', {}, ...(['auto', 'high', 'medium', 'low'] as const).map((q) => el('option', { value: q, selected: save.quality === q }, q[0].toUpperCase() + q.slice(1))))
  gfx.onchange = () => { save.quality = gfx.value as Quality; persist(); applySettings() }
  // Letting go of a slider plays a sample, so nobody has to guess.
  const slider = (label: string, k: 'volume' | 'toots' | 'music', sample: () => void) => {
    const i = el('input', { type: 'range', min: '0', max: '1', step: '0.05', value: String(save[k]) })
    i.oninput = () => { save[k] = Number(i.value); persist(); applySettings() }
    i.onchange = sample
    return el('label', { class: 'set' }, label, i)
  }
  show(
    el('h2', {}, 'Settings'),
    el('div', { class: 'card' }, slider('Volume', 'volume', () => audio.pepper()),
      slider('Toots', 'toots', () => audio.mega()), slider('Music', 'music', () => audio.chord()), check('Reduce motion', 'reduced'), check('Left-handed buttons', 'left')),
    el('div', { class: 'card' }, el('label', { class: 'set' }, 'Graphics', gfx)),
    el('div', { class: 'card fine' }, el('p', {}, 'Bean Voyage is an original game. It uses open-source libraries: ',
      el('a', { href: './licenses.txt', target: '_blank', rel: 'noopener' }, 'licences'), '.')),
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
  const level = levelOf(g)
  const racing = g.mode === 'race'
  const row = (p: Game['players'][number]) => el('li', {},
    el('span', {}, `${nameOf(p)}${p.slot === g.mySlot ? ' (you)' : ''}`),
    el('span', {}, !p.online ? 'Reconnecting…' : p.host ? 'Host' : p.ready ? 'Ready' : 'Not ready'))
  const list = racing
    ? el('div', { class: 'teams' }, ...TEAMS.map((name, t) => el('div', { class: `team t${t}` }, el('b', {}, name),
      el('ul', { class: 'players' }, ...g.players.filter((p) => p.team === t).map(row)),
      ...(me && me.team !== t ? [btn('Join', () => g.setTeam(t), 'small')] : []))))
    : el('ul', { class: 'players' }, ...g.players.map(row))
  const items: Kid[] = [
    el('div', { class: 'card' }, el('div', { class: 'code' }, code), ...(qrImg && g.isHost ? [qrImg] : [])),
    share,
    el('div', { class: 'card' },
      list,
      beanPicker(me?.kind ?? 0, taken, save.hat, (k) => { save.kind = k; persist(); g.setLook(k, save.hat) }),
      ...(save.hats.length ? [hatPicker((h) => { save.hat = h; persist(); g.setLook(me?.kind ?? save.kind, h) })] : [])),
  ]
  if (g instanceof Host) {
    items.push(
      tabs(g.mode, [['climb', 'Climb'], ['river', 'River Run'], ['race', 'Pot Race']], (id) => g.setMode(id as Mode)),
      racing ? el('p', { class: 'lede' }, 'Best of three. A new course every round.')
        : levelMap(g),
      racing && !waiting.length ? btn(g.canStart ? 'Start race' : 'Each team needs a player', () => g.start(), 'go', !g.canStart)
        : btn(waiting.length ? `Waiting for ${nameOf(waiting[0])}` : g.players.length > 1 ? 'Start' : 'Start alone', () => g.start(), 'go', waiting.length > 0))
  } else {
    if (!racing) items.push(levelMap(g))
    items.push(
      el('p', { class: 'lede' }, g.playing ? 'They have already set off. You join on the next one.' : racing ? 'Next: Pot Race, best of three' : `Next: ${level.name}`),
      btn(me?.ready ? 'Not ready' : 'Ready!', () => g.setReady(!me?.ready), me?.ready ? 'alt go' : 'go'))
  }
  items.push(btn('Leave', goHome, 'ghost'))
  show(...items)
}

const AWARDS: [string, (s: Results['stats'][number]) => number][] = [
  ['Hot air champion', (s) => s.tootTime],
  ['Quiet but deadly', (s) => -s.tootTime],
  ['Mega mouthful', (s) => s.megas],
]

function raceScreen(): void {
  const g = game!, r = results!, x = r.race!
  const mine = teamOf(g), won = x.winner === mine
  const cv = el('canvas', { width: 200, height: 180, class: 'trophy' })
  if (x.over && portraits) portraits.trophy(cv)
  else if (x.over) { const c = cv.getContext('2d')!; c.translate(100, 248); drawHat(c, 7, 0, 110) }
  const items: Kid[] = [
    el('h2', {}, x.forfeit ? 'The other pot went home!' : x.over ? `${TEAMS[x.winner]} wins the match!` : `${TEAMS[x.winner]} wins the round!`),
    ...(x.over && !x.forfeit ? [el('div', { class: 'card prize' }, cv, el('p', {}, won ? 'The Golden Gherkin is yours. Hold it high.' : 'So close. The Golden Gherkin smelled funny anyway.'),
      ...(newHats.length ? [el('p', {}, el('b', {}, 'New hat! '), 'Golden Gherkin')] : []))] : []),
    el('div', { class: 'card' }, el('div', { class: 'score' }, ...TEAMS.flatMap((name, t) => [
      el('div', { class: `t${t}` }, el('b', {}, String(x.score[t])), name)])),
    el('ul', { class: 'results' }, el('li', {}, el('span', {}, 'Winning time'), el('span', {}, time(r.time))))),
  ]
  if (g instanceof Host) {
    if (!x.forfeit) items.push(btn(x.over ? 'Rematch' : 'Next round', () => { if (g.canStart) g.start(); else backToLobby(g) }))
    items.push(btn('Back to lobby', () => backToLobby(g), 'alt'))
  } else items.push(el('p', { class: 'lede' }, x.over ? 'The host can start a rematch.' : 'Next round is up to the host.'))
  items.push(btn('Leave', goHome, 'ghost'))
  show(...items)
}
function backToLobby(g: Host): void { results = null; menuOpen = false; g.toLobby() }

function resultScreen(): void {
  if (results!.race) return raceScreen()
  const g = game!, r = results!, l = levelOf(g)
  const line = (a: string, b: string) => el('li', {}, el('span', {}, a), el('span', {}, b))
  const who = (s: Results['stats'][number]) => solo() ? BEANS[s.kind & 3].name : nameOf(g.players.find((p) => p.slot === s.slot) ?? { name: 'Bean', kind: s.kind })
  const awards = AWARDS.flatMap(([title, f]) => {
    const top = [...r.stats].sort((a, b) => f(b) - f(a))[0]
    return top && f(top) !== 0 ? [line(title, who(top))] : []
  })
  const items: Kid[] = [
    el('h2', {}, isDaily(g.level) ? 'Daily Pot done!' : `${l.name}: done!`),
    ...(r.unlocked !== undefined ? [unlockCard(r.unlocked)] : []),
    ...(newHats.length ? [el('div', { class: 'card' }, el('p', {}, el('b', {}, 'New hat! '), newHats.map((h) => HATS[h].name).join(', ')))] : []),
    el('div', { class: 'card' }, el('ul', { class: 'results' }, line('Time', time(r.time)), line('Best', time(save.best[l.id] ?? r.time)),
      line('Big falls', String(r.falls)), line('Peppers', `${r.peppers} of ${l.peppers.length}`), ...awards)),
  ]
  if (g instanceof Host) {
    const next = isDaily(g.level) ? null : getLevel(g.level + 1)
    if (next) items.push(btn(`Next: ${next.name}`, () => { g.setLevel(g.level + 1); g.start() }))
    items.push(btn(l.river ? 'Ride again' : 'Climb again', () => g.start(), 'alt'))
    if (!g.solo) items.push(btn('Back to lobby', () => backToLobby(g), 'alt'))
  } else items.push(el('p', { class: 'lede' }, 'The host picks what is next.'))
  items.push(btn(solo() ? 'Home' : 'Leave', goHome, 'ghost'))
  show(...items)
}

function learned(): void {
  show(
    el('h2', {}, 'You can fly!'),
    el('div', { class: 'card' }, el('p', {}, el('b', {}, 'One more trick: '), 'two thumbs steer one bean each, left and right. Handy for tight corners.'),
      el('p', {}, 'With friends, everybody steers one bean. Good luck with that.')),
    btn(`First climb: ${LEVELS[0].name}`, () => { goHome(); startSolo(0) }),
    btn('Play with friends', () => { goHome(); createScreen() }, 'alt'),
    btn('Home', goHome, 'ghost'),
  )
}

function pauseMenu(): void {
  const g = game!
  menuOpen = true
  input.reset()
  // Solo stops the clock; friends keep flying while you look at the menu.
  if (g instanceof Host && g.solo) g.setPaused(true)
  show(el('h2', {}, 'Taking a breather'), btn('Keep going', closeMenu), 
    ...(g instanceof Host ? [g.solo ? btn('Start over', () => g.start(), 'alt') : btn('Back to lobby', () => backToLobby(g), 'alt')] : []),
    btn('Settings', () => settings(pauseMenu), 'alt'), btn('Leave', goHome, 'ghost'))
}
function closeMenu(): void {
  menuOpen = false
  show()
  if (game instanceof Host) game.setPaused(false)
  if (game && !game.playing && !results) lobby()
}

// ---------- game events ----------
const events: GameEvents = {
  lobby() {
    if (!game || game.playing) return
    // Going back to the lobby clears everyone's Ready; any other update leaves the results up.
    const g = game
    if (results && (g.isHost || g.players.find((p) => p.slot === g.mySlot)?.ready)) return
    results = last = null
    // The host may have called the climb off while we were still flying.
    if (!hud.hidden) { hud.hidden = true; input.enabled = false; audio.toots(null); keepAwake(false) }
    if (!menuOpen) lobby()
  },
  start(level) {
    practice = level === PRACTICE ? new Practice() : null
    fingerEl.hidden = true
    $('megaBtn').classList.remove('nudge')
    const riding = !!getLevel(level)!.river
    input.river = riding ? { dial: $('dial') } : null
    $('dial').hidden = $('tootBtn').hidden = !riding
    $('megaBtn').hidden = riding
    stage.classList.toggle('riding', riding)
    lesson = riding && !RIVERS.some((l) => save.best[l.id]) ? { step: 0, from: NaN, since: 0 } : null
    results = null
    last = null
    menuOpen = false
    renderer.begin(getLevel(level)!)
    keepAwake(true)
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
    if (!r.race || r.race.winner === teamOf(game!)) audio.win(); else audio.aww()
    keepAwake(false)
    if (practice) { save.learned = true; persist(); return learned() }
    const l = levelOf(game!), id = l.id
    if (!r.race && (!save.best[id] || r.time < save.best[id])) save.best[id] = r.time
    newHats = earned(l, r, teamOf(game!)).filter((h) => !save.hats.includes(h))
    save.hats.push(...newHats)
    persist()
    resultScreen()
    if (r.unlocked !== undefined) setTimeout(() => { audio.ladle(); navigator.vibrate?.(30) }, 900)
  },
  emote(slot, e) { renderer.emote(slot, e); audio.tap() },
  handover() { flash = { text: 'The host left. Finding a new one…', until: performance.now() + 8000 } },
  promote(h) {
    const g = new Host(net, events, save.name, save.kind, save.hat, h)
    game = g
    flash = { text: 'The host left. You’re hosting now!', until: performance.now() + 5000 }
    if (h.view) g.resume(h.view)
    else if (results) resultScreen()
    else g.toLobby()
  },
  lost(why) {
    goHome()
    home({
      'host-left': 'Everyone else left, so that pot has landed.',
      replaced: 'You were away for a while, so a friend took over hosting. Join again with the same code.',
      timeout: 'No room answered. Check the code and that the host still has the game open. If both are right, a network may be blocking direct connections: try another Wi-Fi network, or let someone else host.',
      blocked: 'Your networks will not allow a direct connection. Try another Wi-Fi network, or let someone else host.',
      full: 'That pot already has four beans.',
      version: 'You and the host have different versions. Refresh the page on both devices.',
    }[why])
  },
}

function startSolo(level: number): void {
  const h = new Host(null, events, save.name, save.kind, save.hat)
  h.level = level
  game = h
  h.start()
}

async function createRoom(): Promise<void> {
  const mine = ++attempt
  connecting('Opening your room…')
  code = newCode()
  try {
    const room = await openRoom(code)
    if (mine !== attempt) return room.leave()
    net = room
    history.replaceState(null, '', `#${code}`)
    // The constructor reports the first lobby before `game` exists, so draw it here.
    const h = new Host(room, events, save.name, save.kind, save.hat)
    game = h
    lobby()
  } catch {
    if (mine === attempt) { goHome(); home('Could not open a room. Check your connection and try again.') }
  }
}

async function joinRoom(c: string): Promise<void> {
  const mine = ++attempt
  code = c
  connecting(`Looking for ${c}…`)
  try {
    const room = await openRoom(c)
    if (mine !== attempt) return room.leave()
    net = room
    history.replaceState(null, '', `#${c}`)
    game = new Client(room, events, { pid: tabId(), name: save.name, kind: save.kind, hat: save.hat })
  } catch {
    if (mine === attempt) { goHome(); home('Could not connect. Check your connection and try again.') }
  }
}

// A phone that dims mid-climb would freeze everybody, so ask it to stay awake.
let lock: WakeLockSentinel | null = null
let wantAwake = false
function keepAwake(on: boolean): void {
  wantAwake = on
  if (!on) { lock?.release().catch(() => {}); lock = null; return }
  navigator.wakeLock?.request('screen').then((l) => { if (wantAwake) lock = l; else l.release() }).catch(() => {})
}

// ---------- HUD ----------
$('menuBtn').onclick = () => { audio.tap(); if (menuOpen) closeMenu(); else pauseMenu() }
$('voteBtn').onclick = () => { audio.tap(); game?.vote() }
$('emoteBtn').onclick = () => { emoteBox.hidden = !emoteBox.hidden }
EMOTES.forEach((t, e) => emoteBox.append(el('button', { onclick: () => callOut(e) }, t)))
const fingerEl = $('finger')
const raceEl = $('race'), countEl = $('count'), pin2 = $('progress').lastElementChild as HTMLElement
const heightEl = $('height'), clockEl = $('clock'), netEl = $('net'), pin = $('progress').firstElementChild as HTMLElement
const setText = (n: HTMLElement, t: string) => { if (n.textContent !== t) n.textContent = t }

function drawHud(g: Game, v: View): void {
  const l = levelOf(g), at = along(l, v)
  setText(heightEl, `${Math.max(0, Math.round(l.river ? at - 6 : at - 1))} m`)
  setText(clockEl, time(v.t))
  setText(netEl, g.isHost ? (solo() ? '' : 'Host') : g.ping ? `${g.ping} ms` : '')
  pin.style.bottom = `${Math.min(100, Math.max(0, (at / l.exit) * 100))}%`
  const q = v.rival
  raceEl.hidden = pin2.hidden = !q
  if (q) {
    const mine = teamOf(g), gap = Math.round(v.y - q.y)
    pin.className = `t${mine}`
    pin2.className = `t${1 - mine}`
    pin2.style.bottom = `${Math.min(100, Math.max(0, (q.y / l.exit) * 100))}%`
    setText(raceEl, `${TEAMS[0]} ${g.score[0]} – ${g.score[1]} ${TEAMS[1]} · ${gap > 0 ? `${gap} m up` : gap < 0 ? `${-gap} m down` : 'level'}`)
  } else pin.className = ''
  const n = g.wait > 0 ? String(Math.ceil(g.wait)) : q && v.t < 0.8 ? 'Toot!' : ''
  if (countEl.textContent !== n) {
    countEl.textContent = n
    if (n) audio.count(n === 'Toot!')
  }
  const own = v.beans.find((b) => b.slot === g.mySlot)
  if (l.river && own) {
    // Turn the raft's own angle into the way it looks on screen.
    const seen = v.a + own.at - heading(l.river, at) + Math.PI / 2
    $('dial').style.setProperty('--at', `${-seen}rad`)
    $('tootBtn').classList.toggle('on', own.toot)
    ;($('dial').lastElementChild as HTMLElement).style.background = BEANS[own.kind].body
    if (lesson) {
      if (Number.isNaN(lesson.from)) lesson.from = own.at
      const next = lesson.step === 0 ? own.toot && v.t > 1 : lesson.step === 1 ? Math.cos(own.at - lesson.from) < 0.6 : v.t - lesson.since > 5
      if (next && lesson.step < 3) { lesson.step++; lesson.since = v.t }
    }
  }
  let msg = ''
  if (performance.now() < flash.until) msg = flash.text
  else if (v.pop) msg = 'POP! Forks and doughnuts do not mix.'
  else if (practice) {
    if (practice.update(v)) { audio.ladle(); navigator.vibrate?.(20) }
    const s = practice.now
    msg = `${practice.step + 1}/${STEPS.length}  ${s.text}`
    // The ghost thumb steps aside as soon as a real one is down.
    fingerEl.hidden = !['hold', 'left', 'right'].includes(s.show) || input.touches.length > 0
    fingerEl.className = s.show
    $('megaBtn').classList.toggle('nudge', s.show === 'mega')
  } else if (g.paused && !menuOpen) msg = g.isHost ? '' : 'Paused: the host stepped away'
  else if (!v.beans.some((b) => b.slot === g.mySlot)) msg = 'Watching. You join on the next one.'
  else if (v.votes) msg = `Back to the ladle? ${v.votes} of ${Math.floor(v.voters / 2) + 1} votes`
  else if (lesson && lesson.step < 3) msg = [
    'Hold TOOT. You shoot away from your back!',
    'Now slide round the ring to run round the tube.',
    'Stand on the left to go right, on the right to go left.',
  ][lesson.step]
  else if (v.t < 7) msg = l.hint
  else if (performance.now() < helpUntil) msg = 'Tricky bit! Your gas lasts longer until the next ladle.'
  setText(note, msg)
}

/** Sounds and shakes come from comparing frames, so host and guests share one path. */
/** A first ride explains the two controls, one at a time. */
let lesson: { step: number; from: number; since: number } | null = null
let fallsAt = 0
let helpUntil = 0
function react(prev: View, v: View): void {
  if (v.checkpoint !== prev.checkpoint || v.t < 0.1) fallsAt = prev.falls
  if (v.falls > prev.falls && v.falls - fallsAt === CFG.helpAfter) helpUntil = performance.now() + 5000
  if (v.peppers !== prev.peppers) { audio.pepper(); renderer.bump(0.2) }
  if (v.checkpoint > prev.checkpoint) audio.ladle()
  if (v.falls > prev.falls && !prev.pop && game && levelOf(game).river) audio.plop()
  if (v.pop && !prev.pop) { audio.pop(); renderer.bump(1.1); navigator.vibrate?.([70, 40, 30]) }
  else if (v.hits > prev.hits) { audio.hot(); renderer.bump(0.8); navigator.vibrate?.(60) }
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
      if (jolt > 4.5 && jolt < 40) { audio.clang(Math.min(1, jolt / 12)); renderer.bump(jolt / 40); renderer.land(Math.min(1.2, jolt / 11)) }
      speed = s
    }
    renderer.draw(levelOf(g), v, dt, g.mySlot, new Map(g.players.map((p) => [p.slot, { name: nameOf(p), hat: p.hat, team: g.mode === 'race' ? p.team : 0 }])))
    audio.toots(running ? v : null)
    audio.music(running ? along(levelOf(g), v) / levelOf(g).exit : null)
    if (g.playing) drawHud(g, v)
    last = v
  } else {
    demo += save.reduced ? 0 : dt
    audio.toots(null)
    renderer.draw(LEVELS[0], {
      t: demo, x: 5 + Math.sin(demo * 0.6) * 0.9, y: 26 + Math.sin(demo * 1.1) * 0.4, a: Math.sin(demo * 0.6) * 0.2,
      beans: [0, 1, 2, 3].map((i) => ({ slot: i, kind: i, gas: 100, dir: Math.PI / 2, toot: !save.reduced && Math.sin(demo * 2 + i * 1.7) > 0.2, charge: 0, burst: 0, at: 0 })),
      peppers: 0, checkpoint: -1, falls: 0, boost: 0, votes: 0, voters: 0, hits: 0, done: false, pop: 0,
    }, dt, -1, new Map(), true)
  }
}

document.addEventListener('visibilitychange', () => {
  input.reset()
  if (game instanceof Host && !menuOpen) game.setPaused(document.hidden)
  if (document.hidden) audio.toots(null)
  else if (game?.playing) keepAwake(true)
})
addEventListener('pagehide', () => { game?.leave() })

if (import.meta.env.VITE_TEST) Object.assign(window, { gfx: renderer, ride: (s: number, off: number) => {
  const c = game && levelOf(game).river
  if (!c || !(game instanceof Host)) return
  const p = c.samples[Math.round(s * 2)]
  game.warp(p.x + Math.sin(p.h) * p.w * off, p.y - Math.cos(p.h) * p.w * off)
}, warp: (x: number, y: number) => { if (game instanceof Host) game.warp(x, y) } })

// ---------- go ----------
const linked = cleanCode(location.hash.slice(1))
if (linked.length === 6) joinScreen(linked)
else home()
requestAnimationFrame(frame)
