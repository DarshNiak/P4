# Bean Voyage

One flying soup pot, one to four gassy beans, and nobody can steer it alone. A co-op climbing game for phone browsers (portrait) and desktop, hosted entirely on GitHub Pages.

The design is in [docs/PRD.md](docs/PRD.md).

## Put it online

1. In the repository, open Settings, then Pages, and set Source to **GitHub Actions**.
2. Merge to `main`. The workflow tests, builds and publishes the game.

## Work on it

| Command | What it does |
|---|---|
| `npm install` | Install dependencies |
| `npm run dev` | Run locally, also reachable from phones on your network |
| `npm test` | Rules and network tests, plus an autopilot that must finish every level with 1 to 4 players |
| `npm run e2e` | Two browsers playing over real WebRTC (needs Playwright with Chromium) |

Flight feel is tuned in `src/sim/config.ts`. Levels are JSON files in `src/levels/`.

## How online play works

The room creator's browser runs the game and everyone else connects to it directly over WebRTC. Free public Nostr relays introduce the players; no server is run for this project. Some mobile and office networks block direct connections, and the game ends if the host leaves.
