# Bean Voyage

One flying soup pot, one to four gassy beans, and nobody can steer it alone. A co-op climbing game for phone browsers (portrait) and desktop, hosted entirely on GitHub Pages.

The design is in [docs/PRD.md](docs/PRD.md).

## Put it online

Every push to `main` or the working branch tests and builds the game, then publishes it to the `gh-pages` branch. Never edit `gh-pages` by hand: each deploy replaces it.

One-time setup: Settings, then Pages, then **Deploy from a branch**, choose `gh-pages` and `/ (root)`, and save.

## Work on it

| Command | What it does |
|---|---|
| `npm install` | Install dependencies |
| `npm run dev` | Run locally, also reachable from phones on your network |
| `npm test` | Rules and network tests, plus an autopilot that must finish every level with 1 to 4 players |
| `npm run e2e` | Two browsers playing over real WebRTC (needs Playwright with Chromium) |
| `npm run e2e:first` | A first-time player: practice flight, sound levels, starting over, calling a climb off |
| `npm run e2e:river` | River Run: solo in 3D, then a shared ride that survives the host leaving |
| `npm run e2e:race` | Pot Race: four browsers play a full match, rematch and return to the lobby |
| `npm run e2e:launch` | Launch checklist: screen sizes, speed, traffic and four browsers finishing together |

The 3D look lives in `src/three/`: every model, texture and effect is made in code, so there are no art files. `src/render.ts` is a flat fallback for devices without WebGL 2.

Flight feel is tuned in `src/sim/config.ts`. Climbs are JSON files in `src/levels/`. Rivers are short plans in `src/sim/course.ts`, tuned in `src/sim/river.ts`. Their colours are in `src/looks.ts` and their scenery in `src/three/scenery.ts`.

## How online play works

The room creator's browser runs the game and everyone else connects to it directly over WebRTC. Free public Nostr relays introduce the players; no server is run for this project. Some mobile and office networks block direct connections, and if the host leaves, the next player takes over and the climb continues.
