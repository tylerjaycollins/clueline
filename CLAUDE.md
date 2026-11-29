# Codeword (repo and Vercel project still named clueline): notes for agents

Personal project (GitHub `tylerjaycollins/clueline`, public). Pushing to `main` deploys to
https://code.collinsgames.com automatically (the old clue.tylercollins.me redirects there). Manual CLI deploys use the personal Vercel team via
`--token "$(cat ~/.config/vercel/personal-token)"`). Node lives at `/opt/homebrew/bin` and isn't on the
default PATH: `export PATH=/opt/homebrew/bin:$PATH`.

Read `README.md` for the architecture. Read `NEXT_STEPS.md` at the start of a session.

## Rules

- Player-facing names: Red / Blue teams by default (Sun / Tide is a room setting), Clue Giver / Crew,
  room head (crown), the Trap, blanks. In the data, team ids stay `sun` / `tide` and the Clue Giver's
  role id stays `captain`, so rooms saved before a rename keep working.
- Rules live in `lib/game.ts` and nowhere else; the UI only renders `RoomView`. Never send the key
  to a non-Clue-Giver: `viewFor()` is the only place that decides that, and `lib/game.test.ts` checks it.
- Every rules change gets a test in `lib/game.test.ts`. Run `npm test` and `npx tsc --noEmit` before committing.
- The family board: `lib/family.ts` must stay in step with collinsgames' `lib/session.ts`; `familyResult()` changes get a test.
- Prove UI changes with a screenshot (phone 390px wide, desktop, and 1920×1080 TV view).
- UI writing follows Tyler's global rules: plain words, an icon on every button (Phosphor), the
  consequence next to the control, inline confirms (no `confirm()`), errors shown beside the button that caused them.

## Building with agents (Tyler's standing rules)

- Tyler and Brandon both add release work, and both may have agents push straight to `main` once
  the unit tests, type check and the full `npm run e2e` suite pass. Agent ideas and non-bug findings go one line each in `NEXT_STEPS.md`;
  only a real bug may be fixed without asking.
- Work an ordered queue, hard items first; don't skip an entry for being big.
- Search `NEXT_STEPS.md` and this file before asking. Easy-to-undo calls: pick a default, note
  "assumed X", keep going. Ask only for hard-to-undo calls (data, money, deleting, outward-facing).
- Checks never block building; at each stopping point, list what a player would notice.

<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
