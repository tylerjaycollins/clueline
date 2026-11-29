# Next steps

## Pending features
- **Host controls, part 2**: start, shuffle and end-game are still open to everyone; the room head could own those too, and hand the crown to someone else.
- **Rename yourself / leave the room** from inside the room (today: clear site data or join with a new name).
- **Sound + vibration** on your turn (the timer already chimes and buzzes when it runs out).
- **More word packs** (e.g. sports, movies; holiday lists added 2026-11-27) and saving a custom list for next time.
- **QR code on the TV screen** that opens the join page with the code filled in.

## Polish items
- **App icon and link preview**: the browser tab and home-screen icon are blank, and a texted link shows
  no preview card. Add a favicon, an "Add to Home Screen" icon, and a share image.
- Game log uses team names; could add "(you)" for your own moves.
- Board on very small phones (< 360px) gets tight with 11-letter words; check on a real SE-size phone.

## Operational tooling
- Polling costs one Redis read per screen per second (~3.6k/hour per player), plus a 3-command check-in every 10 seconds (~1.1k/hour) for the connected/offline marks. Upstash free tier is
  500k commands/month, so roughly 15-20 hours of an 8-player game a month. If that bites: slow the poll
  to 2s when it's not your turn, or move to Upstash's pay-as-you-go.

## Done (recent)
- 2026-11-28: Renamed Clueline to Codeword (every name players see: home screen, room header, TV screen, browser tab). Internal ids stay `clueline` (slug, Redis + localStorage keys, repo, Vercel project) so nothing in flight breaks.
- 2026-11-28 (Brandon): Co-heads (room head taps the crown beside a name; co-heads can change settings, remove players and undo). Undo for heads: takes back the last clue, guess or "done guessing" and everything it caused, up to 10 steps, with an inline confirm. Pick your own 4-letter room code on the home page. Pass-the-device: "This device plays more than one role" adds extra seats (players with `ownerId`, sharing the device's secret); a hand-off screen covers the board whenever the device switches seats mid-game. Tests: `e2e/extras.spec.ts`.
- 2026-11-27 (Brandon): Room head with crown (first in; changes settings behind a gear, removes players with an inline confirm). Typing the name of an offline player takes their seat back; an online name is refused. Red/Blue default colors with circle/triangle shapes, Sun/Tide as a setting. Captain renamed Clue Giver; their board uses solid team colors and crosses out found words. Tap a word for a Vote / Guess menu; votes show initials on the card for everyone. Optional packed-rows board. Private notes button. Timer can be changed any time and only chimes and alerts at zero; it no longer passes the turn. New Clue Givers empties both seats and returns to the lobby. Bigger lists (Everyday 721, Bible 352, Technology 248, Video Games 306, Kids 285) plus Christmas, Easter, Thanksgiving and Halloween. On phones the players list and log sit behind one button.
- 2026-11-27: Bigger word lists (Everyday 566, Bible 263, Kids 210) and new Technology (158) and Video Games (212) lists. Test checks every list has 150+ words of 12 letters or fewer.
- 2026-11-26: Public repo github.com/tylerjaycollins/clueline, connected to Vercel: every push to `main` deploys to clue.tylercollins.me; pull requests get preview links (behind Vercel login).
- 2026-11-26: End-to-end tests on 8 devices (`npm run e2e`, `npm run e2e:live`); all 24 pass live. Simultaneous joins/guesses checked against live Redis. Fixed: TV never showed the winner, dead room links showed the join form, TV words cut off on small phones, tapped cards stuck lifted on touch screens.
- 2026-11-26: Custom address https://clue.tylercollins.me (Cloudflare CNAME `clue` → Vercel, DNS only, on the personal Cloudflare account). clueline-navy.vercel.app still works too.
- 2026-11-26: Live at https://clueline-navy.vercel.app (personal Vercel project `clueline`, Upstash Redis `clueline-redis`). Login protection covers preview builds only; the production address is public so players' phones can join. `clueline.vercel.app` belongs to someone else.
- 2026-11-26: v0.1. Rooms with 4-letter codes, lobby with teams/captains, Everyday/Bible/Kids/custom word lists,
  turn timer, hints with validation, tap-then-confirm guessing, game log, win tally, rematch (same teams or
  new captains), TV screen mode. 13 rule tests.
