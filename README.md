# Codeword

Formerly Clueline (renamed 2026-11-28). The repo, Vercel project, game slug `clueline` and the Redis/localStorage keys keep the old name on purpose, so open rooms, saved seats and past results on the family board keep working.

A party word game for two teams (Red and Blue, or Sun and Tide), played on phones with a 4-letter room code, Jackbox-style.
Each team's Clue Giver gives one-word clues; the crew guesses which words on a 5×5 board belong to their team.
One card is the trap: uncover it and you lose.

## Run it

```sh
npm install
npm run dev      # http://localhost:3000, rooms kept in memory
npm test         # game-rule tests (lib/game.test.ts)
npm run e2e      # real browsers play full games on every device (local production build)
npm run e2e:live # same, against https://code.collinsgames.com and the real Redis
```

The end-to-end suite (`e2e/game.spec.ts`) plays as five people at once (host, two joining by code,
one by link, a TV screen) on iPhone, iPhone SE, iPad portrait/landscape, Android, desktop Chrome,
desktop Safari and a 1080p TV. Each device run checks: no sideways scrolling, every card on screen and
big enough to tap, no words cut off, no JavaScript errors. Screenshots of each screen are attached to
the HTML report in `e2e-report/` (`npx playwright show-report e2e-report`).

Without Redis env vars, rooms live in memory (fine for one dev server). On Vercel it needs the
**Upstash Redis** Marketplace integration, which sets `KV_REST_API_URL` / `KV_REST_API_TOKEN`
(or `UPSTASH_REDIS_REST_URL` / `_TOKEN`; either works).

## How it fits together

- `lib/game.ts`: all the rules, pure functions over a `Room` object. `viewFor()` builds what one
  player may see (the key only goes to Clue Givers, or to everyone once the game ends).
- `lib/store.ts`: one JSON value per room in Redis (`clueline:room:CODE`, 24h TTL), with a short
  per-room lock so simultaneous taps can't overwrite each other.
- `app/api/rooms/...`: create, join, poll (`GET ?v=<version>` returns `{same:true}` when nothing changed), act.
- `components/Room.tsx`: polls once a second while the tab is visible; renders `Lobby` or `Game`.
- Players are identified by an id + secret kept in `localStorage` (`clueline:CODE`), so a refresh keeps your seat.
- Turn timer only informs: at zero every screen chimes and shows "Time's up!"; nothing changes in the game.
- Who's connected: every 10th poll adds `?seen=1`, stored in a Redis hash `clueline:seen:CODE` (not the room, so it never bumps the version). Joining with the name of a player not seen for 30 seconds takes their seat.
- The room head is `room.hostId` (first to join); older rooms fall back to the earliest player. `room.coHeads` share its powers except naming co-heads.
- Undo: before each clue, guess or pass, `applyAction` stores the game (without its log, just the log length) and the win count in `room.undo` (last 10). A new game clears it.
- Pass-the-device: extra seats are ordinary players with `ownerId` set and the owner's secret, so the rules don't change. `Room.tsx` picks which seat to show and puts up a hand-off screen before switching mid-game.

## The family board (collinsgames.com)

Codeword reports results to the Collins Games hub (repo `tylerjaycollins/collinsgames`).

- A player who joins while signed in to collinsgames.com on that device gets `accountId` on their
  seat. The hub's `cg_session` cookie sits on `.collinsgames.com`, and `lib/family.ts` checks it with
  the shared `SESSION_SECRET`; it's a copy of the hub's `lib/session.ts`, so change both together.
  The lobby shows a trophy next to those players.
- Each game has an `id`. When a game ends, the action route posts `familyResult(room)` (everyone on the
  winning team wins, everyone on the other team loses; guests and the TV screen are left out) to
  `https://collinsgames.com/api/results` after the response (`after()`), using `RESULTS_SECRET`. If a
  head undoes the winning move, it withdraws that match; winning it again re-reports it under the same id.
- `RESULTS_SECRET` is set for Production only, so preview deployments and local dev never touch the board.
- `GET /api/account` tells the home page who's signed in (to fill in the name) and renews the sign-in.
