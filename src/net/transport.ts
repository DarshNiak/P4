import type { JsonValue } from '@trystero-p2p/core/types'

/** The only thing the game knows about networking. Swap this to change provider. */
export interface Transport {
  readonly self: string
  send(msg: JsonValue, to?: string): void
  onMessage(cb: (msg: unknown, from: string) => void): void
  onJoin(cb: (peer: string) => void): void
  onLeave(cb: (peer: string) => void): void
  onBlocked(cb: () => void): void
  leave(): void
}

const APP_ID = 'bean-voyage-darshniak-v2'

/** WebRTC data channels, introduced to each other through free public Nostr relays. */
export async function openRoom(code: string): Promise<Transport> {
  const { joinRoom } = await import('trystero')
  const urls = (import.meta.env.VITE_RELAYS as string | undefined)?.split(',')
  const room = joinRoom({ appId: APP_ID, password: code, ...(urls ? { relayConfig: { urls } } : {}) }, code)
  const action = room.makeAction<JsonValue>('m')
  const self = (await room.getSelf()).peerId
  return {
    self,
    send: (msg, to) => { action.send(msg, to ? { target: to } : undefined).catch(() => {}) },
    onMessage: (cb) => { action.onMessage((m, ctx) => cb(m, ctx.peerId)) },
    onJoin: (cb) => { room.onPeerJoin((c) => cb(c.peerId)) },
    onLeave: (cb) => { room.onPeerLeave((c) => cb(c.peerId)) },
    onBlocked: (cb) => { room.onError((e) => { if (e.code === 'peer-connect-failed') cb() }) },
    leave: () => { room.leave().catch(() => {}) },
  }
}

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
export function newCode(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(6)), (n) => ALPHABET[n % ALPHABET.length]).join('')
}
export function cleanCode(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6)
}
