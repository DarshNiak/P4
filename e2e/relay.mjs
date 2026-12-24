import { WebSocketServer } from 'ws'

/** Minimal in-memory Nostr relay: enough to introduce test browsers to each other. */
export function startRelay(port) {
  const wss = new WebSocketServer({ port })
  const subs = new Map()
  const matches = (f, e) =>
    (!f.kinds || f.kinds.includes(e.kind)) && (!f.since || e.created_at >= f.since) &&
    Object.entries(f).every(([k, v]) => k[0] !== '#' || e.tags.some((t) => t[0] === k.slice(1) && v.includes(t[1])))
  wss.on('connection', (ws) => {
    subs.set(ws, new Map())
    ws.on('close', () => subs.delete(ws))
    ws.on('message', (raw) => {
      const [type, a, ...rest] = JSON.parse(raw)
      if (type === 'REQ') { subs.get(ws).set(a, rest); ws.send(JSON.stringify(['EOSE', a])) }
      if (type === 'CLOSE') subs.get(ws).delete(a)
      if (type === 'EVENT') {
        ws.send(JSON.stringify(['OK', a.id, true, '']))
        for (const [peer, s] of subs) for (const [id, fs] of s) if (fs.some((f) => matches(f, a))) peer.send(JSON.stringify(['EVENT', id, a]))
      }
    })
  })
  return wss
}
