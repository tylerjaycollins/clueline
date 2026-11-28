# Next steps

## Pending features
- **Pointing at cards before guessing**: show teammates which card each crew member is considering
  (a small name tag on the card), so phones-only groups can discuss without a TV.
- **Host controls**: right now anyone can change settings, shuffle, start or end a game. Fine for friends;
  a VIP/host role (like Jackbox) would help with big or rowdy groups. Includes removing a player.
- **Rename yourself / leave the room** from inside the room (today: clear site data or join with a new name).
- **Sound + vibration** on your turn and when the timer's under 10 seconds.
- **More word packs** (e.g. Christmas, sports, movies; Technology and Video Games added 2026-11-27) and saving a custom list for next time.
- **QR code on the TV screen** that opens the join page with the code filled in.

## Polish items
- **App icon and link preview**: the browser tab and home-screen icon are blank, and a texted link shows
  no preview card. Add a favicon, an "Add to Home Screen" icon, and a share image.
- Game log uses team names; could add "(you)" for your own moves.
- Board on very small phones (< 360px) gets tight with 11-letter words; check on a real SE-size phone.

## Operational tooling
- Polling costs one Redis read per screen per second (~3.6k/hour per player). Upstash free tier is
  500k commands/month, so roughly 15-20 hours of an 8-player game a month. If that bites: slow the poll
  to 2s when it's not your turn, or move to Upstash's pay-as-you-go.

## Done (recent)
- 2026-11-27: Bigger word lists (Everyday 566, Bible 263, Kids 210) and new Technology (158) and Video Games (212) lists. Test checks every list has 150+ words of 12 letters or fewer.
- 2026-11-26: Public repo github.com/tylerjaycollins/clueline, connected to Vercel: every push to `main` deploys to clue.tylercollins.me; pull requests get preview links (behind Vercel login).
- 2026-11-26: End-to-end tests on 8 devices (`npm run e2e`, `npm run e2e:live`); all 24 pass live. Simultaneous joins/guesses checked against live Redis. Fixed: TV never showed the winner, dead room links showed the join form, TV words cut off on small phones, tapped cards stuck lifted on touch screens.
- 2026-11-26: Custom address https://clue.tylercollins.me (Cloudflare CNAME `clue` → Vercel, DNS only, on the personal Cloudflare account). clueline-navy.vercel.app still works too.
- 2026-11-26: Live at https://clueline-navy.vercel.app (personal Vercel project `clueline`, Upstash Redis `clueline-redis`). Login protection covers preview builds only; the production address is public so players' phones can join. `clueline.vercel.app` belongs to someone else.
- 2026-11-26: v0.1. Rooms with 4-letter codes, lobby with teams/captains, Everyday/Bible/Kids/custom word lists,
  turn timer, hints with validation, tap-then-confirm guessing, game log, win tally, rematch (same teams or
  new captains), TV screen mode. 13 rule tests.
