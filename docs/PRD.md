# PRD: Bean Voyage (working title)

| | |
|---|---|
| Status | v1.1 built: six levels, Daily Pot, hats and host takeover |
| Platform | Web browser; phone portrait first, desktop supported |
| Players | 1–4 online |
| Hosting | GitHub Pages, static files only |

## 1. Summary

Up to four gassy beans are stuck to the rim of one flying soup pot. Each bean is a thruster. Together they toot the pot up through a giant's house, from the kitchen floor to the clouds. Nobody can steer alone, so the fun is in shouting, overcorrecting and falling.

Open a link, share a room code, play. No install, account or payment.

### Originality

The game shares only a broad genre with Fart Together on Steam: co-op physics comedy with a shared vehicle. Everything a player sees or hears is made for this project: name, characters, vehicle, levels, art, interface, text, music and sounds. Do not import or trace assets, layouts or text from any other game. Check the title for existing games and trademarks before launch.

## 2. Goals and non-goals

**Goals**
- From opening a link to flying in under 30 seconds.
- Comfortable one-thumb play in portrait.
- Funny for four friends on four phones, and playable solo.
- Runs entirely from GitHub Pages with no server that we operate or pay for.

**Non-goals for v1**
- Public matchmaking, ranked play, global leaderboards or accounts.
- Text or voice chat (friends use their own call).
- Purchases, ads, native apps or a level editor.
- Strong anti-cheat: rooms are for friends.

## 3. Core gameplay

### Loop
1. Beans aim and toot to lift, tilt and swing the pot.
2. The team climbs past obstacles, collecting peppers.
3. Mistakes drop the pot, often a long way. Ladle checkpoints limit the loss.
4. Reaching the exit shows time, falls, peppers and joke awards.

### Rules
- The pot is one rigid body. Each bean has a fixed seat on its rim.
- Players drag towards where they want to go; the bean pushes the pot that way, applied at its seat, so off-centre thrust also spins it.
- **Gas:** 100 units. Tooting drains 36/s. After 0.35 s idle it refills at 42/s, or 85/s while the pot rests on a surface.
- **Mega toot:** a full 1 s charge spends 50 gas on one strong burst.
- **Pepper:** fills the whole team's gas and boosts thrust by 50% for 3 s.
- **Checkpoint:** reaching a ladle's height saves progress. Any player can call a respawn vote; a majority passes, and a solo player respawns at once.
- **Help when stuck:** after three big falls without a new ladle, gas drains 28% slower until the next one.
- There are no lives. Failure costs height and time only.

All numbers are starting values, held in one config file for tuning.

### Scaling by player count

| Players | Seats | Adjustment |
|---|---|---|
| 1 | Left and right | One thumb per bean; auto-levelling assist |
| 2 | Left and right | Slightly higher thrust |
| 3 | Left, right, bottom | Baseline thrust |
| 4 | Two left, two right | Lower thrust per bean |

If a player leaves, their seat is removed and thrust is rebalanced.

### Modes
- **Voyage (v1):** co-op climb through the levels.
- **Daily Pot:** one seeded level per day, generated from the UTC date; best time stored locally.
- **Practice flight:** seven short lessons on a tiny course, offered first to new players and kept in Help. Each lesson waits for the player; nobody who flies ahead is held back.
- **River Run:** a separate game with its own controls and physics. A giant doughnut carries the pot down a pumpkin-soup river, seen from behind. Two controls: slide round a ring to run your bean round the tube, and hold TOOT to shove the raft away from your bean's back. Stand at the back to go forward, on the left to go right. The raft is slippery and keeps gliding. No aiming and no mega blast; playing alone uses one bean. Beans hop past each other but cannot share a spot. Fork-lined banks burst the doughnut and send you back to the last ladle, jellies bounce, rolling pins and toast rafts block, whirlpools drag, and stretches without a crust drop you back to the last ladle too. Eight rivers, solo or up to four, each in its own world with its own colours, plants, ground and weather: picnic, pumpkin patch, soda lagoon, ice-cream winter, cookie canyon, tea garden, glowing forest and salsa volcano. Ice is slippery, chocolate is thick, salsa is fast. The setting, courses, characters, art and sound are this game's own.
- **Rooms open one level at a time:** every new room starts with only the first climb and first river open. Finishing the newest level opens the next. Everyone sees the same level map, with its locks, and the same "unlocked" moment; only the host picks. Playing alone, Pot Race and the Daily Pot are always open.
- **Pot Race:** two teams (Blueberry and Raspberry) of one to three players race separate pots up the same short course, new every round. Best of three. The rival pot shows as a see-through ghost that cannot be touched. A player alone on a team flies two beans. If a whole team is gone for 20 seconds, the other team wins. The host runs both pots; winning a match unlocks the Golden Gherkin hat.

## 4. Levels

Levels are vertical and scroll upward, which suits a portrait screen.

| # | Level | New idea | Target time |
|---|---|---|---|
| 1 | Under the Sink | Basic lift and balance | 2 min |
| 2 | Cutlery Drawer | Narrow gaps, sliding trays | 3 min |
| 3 | Stovetop | Timed flames, rising steam | 4 min |
| 4 | The Fridge | Slippery ledges, swinging doors | 4 min |
| 5 | Chimney | Side wind, falling soot | 5 min |
| 6 | Above the Roof | Moving clouds, curious birds | 6 min |

Each level has at least two checkpoints and five peppers. Levels are JSON data, so adding one needs no engine change.

## 5. Look and sound

- **Characters:** four beans with distinct silhouettes: Pinto (round), Lima (flat), Kidney (curved), Fava (tall). Colour is never the only identifier.
- **Style:** glossy clay in soft studio light, fully 3D, with play kept on one plane so controls stay simple. Every model, texture and effect is generated in code, which keeps downloads small.
- **Oddly satisfying:** ledges squash under the pot, soup slops and settles level, gas swells into doughy puffs, and drifting bubbles pop up a pentatonic scale.
- **Calm:** slow camera, warm light, floating dust and a gentle generative tune. Beans doze off when the pot rests.
- **Quality levels:** automatic mode lowers resolution, shadows and glow when a phone falls below about 42 frames a second. Settings can fix a level.
- **Comedy:** beans squash, puff up and panic. Toots are coloured puffs with pitch tied to gas level. Silly, never gross.
- **Music:** original generative lullaby that adds notes with height.
- **Cosmetics:** six hats unlocked by local achievements, stored on the device.

## 6. Portrait mobile experience

### Layout
- Top: height, timer, menu and connection indicator, inside the safe area.
- Middle: play field, camera biased upward to show what is next.
- Bottom 30%: thumb zone. Nothing essential is drawn beneath it.

### Controls

| Action | Touch | Desktop |
|---|---|---|
| Aim | Drag from where the thumb lands | Mouse, or A/D |
| Toot | Hold | Hold left button or Space |
| Mega toot | Hold the Mega button, release | Hold and release Shift |
| Emote | Tap emote button | 1–4 |

### Requirements
- Support widths from 320 px; respect notches; use `dvh` units.
- Block page scroll, pinch zoom and text selection during play.
- On a phone in landscape, show a "turn me upright" screen; do not rely on browser orientation lock.
- On desktop, show a centred portrait play field.
- Start audio on the first tap. Use vibration only where the browser supports it.
- Touch targets at least 48 px. Options for reduced motion, left hand, volume and muted toots.

### Screens
Home → Create or Join → Lobby (code, share link, QR, bean picker, ready) → Game → Results → Next level or Lobby.

## 7. Online multiplayer without our own server

### Design
- Players connect directly by **WebRTC data channels**. The room creator's browser is the host and runs the only authoritative simulation.
- WebRTC peers must first exchange connection details. GitHub Pages cannot do this, so v1 uses **Trystero** over free public relays, behind a small `Transport` interface so it can be replaced.
- Public STUN servers help peers find a route.
- Rooms use random six-character codes, shared as `https://<user>.github.io/<repo>/#ABC234`.

### Limits to accept
1. **"No server" means none that we run.** Joining still depends on public relays that offer no uptime guarantee. Configure several.
2. **Some players will not connect.** Without a TURN relay, certain mobile-carrier and office networks block direct connections. Show a clear message after 15 s, suggesting another Wi-Fi network or a different host. A third-party TURN service is the fix if this proves common, but its credentials would be visible in a static site, so they must be short-lived or quota-limited.
3. **The host matters.** A locked or backgrounded host phone stops the simulation.
4. **Peers can see each other's IP addresses.** State this on the Create and Join screens.

### Sync

| Data | Direction | Rate | Channel |
|---|---|---|---|
| Aim, toot, sequence number | Client → host | 30 Hz and on change | Unreliable, latest wins |
| Pot and moving-object state | Host → clients | 20 Hz | Unreliable, latest wins |
| Start, checkpoint, pepper, vote, finish | Host → clients | On event | Reliable, ordered |
| Ping | Both | 1 Hz | Unreliable |

If the chosen library exposes only reliable channels, drop stale messages by sequence number and test the result on mobile data before Milestone 2 closes.

- Physics runs at a fixed 60 Hz on the host.
- Clients render 100 to 280 ms behind, adapting to network jitter, and coast for up to 150 ms if data is late. Their own puff, sound and bean animation play instantly to hide delay.
- The host validates message shape, range and rate, and ignores anything invalid.
- Protocol version is checked on join; a mismatch asks the player to refresh.

### Connection cases

| Case | Behaviour |
|---|---|
| Client drops | Seat idles for 20 s, then is removed; rejoining restores it |
| Host backgrounds | Game pauses for everyone with a notice |
| Host leaves | The next player by seat takes over from the last snapshot; the empty seat goes after 20 s. A former host that returns is told it was replaced |
| Room full or in progress | Clear message; late joiners enter at the next level |

## 8. Technical plan

| Area | Choice |
|---|---|
| Language and build | TypeScript, Vite |
| Rendering | Three.js (WebGL 2), with a flat Canvas 2D fallback |
| Physics | Planck.js (2D) |
| Networking | Trystero, WebRTC |
| Menus | Plain HTML and CSS |
| Saves | `localStorage` |
| Tests | Vitest; Playwright with several browser contexts |
| Deploy | GitHub Actions publishes to the `gh-pages` branch |

```
src/
  sim/      physics, rules, tuning config (no DOM or network code)
  net/      Transport, room, messages, interpolation
  render/   camera, sprites, effects
  input/    touch, mouse, keyboard
  ui/       screens
  audio/
  levels/   level data (JSON)
.github/workflows/deploy.yml
```

**GitHub Pages notes:** Vite's `base` is relative, so any repository path works; use hash links, since Pages has no route rewriting; set the Pages source to the `gh-pages` branch; Pages supplies the HTTPS that WebRTC work needs. Pages on a private repository requires a paid GitHub plan.

### Performance targets
- 60 fps on a mid-range phone from the last four years; never below 30.
- First load under 3 MB compressed, interactive within 5 s on 4G.
- Under 15 KB/s per client in each direction.
- Playable at 150 ms round trip with 2% packet loss.
- Current and previous major versions of iOS Safari, Android Chrome, and desktop Chrome, Edge, Firefox and Safari.

### Privacy
No accounts, analytics or cookies. Nicknames are limited to 12 characters, rendered as plain text and sent only to the room.

## 9. Milestones

| # | Deliverable | Done when |
|---|---|---|
| 1 | Solo prototype | Flying a pot in one test level is fun on a real phone |
| 2 | Online prototype | Two phones, one on Wi-Fi and one on mobile data, finish that level |
| 3 | Vertical slice | Four players, full lobby, levels 1–2, final art style, live on Pages |
| 4 | v1 content | Three levels, audio, settings, disconnect handling |
| 5 | v1.1 | Levels 4–6, Daily Pot, hats, host takeover |
| 6 | Launch | Acceptance checklist passes on real phones |

Prove 1 and 2 before making art. Flight feel and connectivity are the largest risks.

## 10. Launch checklist

Checked by automated browsers (`npm run e2e`, `npm run e2e:launch`):

- [x] The site loads with no failed requests.
- [x] A shared link puts a friend in the lobby in two taps or fewer.
- [x] Four connected browsers finish a level together and agree on time, falls and peppers.
- [x] Every menu, lobby and results screen works at 320 × 568 and 430 × 932 without clipping.
- [x] Losing a player does not end the game; losing the host hands over to the next player.
- [x] An unanswered room gives a helpful error within 15 s.
- [x] Solo play works after load with the network off.
- [x] Every asset is original; library licences ship in `licenses.txt`.
- [x] Under 15 KB/s per player.

Needs people and real devices:

- [x] Two phones play together (confirmed by the owner).
- [ ] Four devices, at least two of them phones, finish a level together.
- [ ] One phone on Wi-Fi and one on mobile data connect.
- [ ] A 10-minute session stays smooth and cool on the oldest phone available.
- [ ] iPhone Safari and Android Chrome both checked for sound, touch and screen dimming.

## 11. Risks

| Risk | Response |
|---|---|
| Flight is frustrating, not funny | Tune in Milestone 1; auto-levelling; generous checkpoints |
| Direct connections fail on mobile networks | Test early on real carriers; clear errors; optional TURN |
| Public relays go down | Several relays; replaceable `Transport` |
| Host phone overheats or lags | Host-only physics budget; suggest the fastest device hosts |

## 12. Open questions

1. Keep the title Bean Voyage? A web search on 2026-12-24 found no game with this name, but it is registered for agricultural education in the US and for coffee in Australia. This was not a legal check.
2. Is a third-party TURN service acceptable if too many players cannot connect?
