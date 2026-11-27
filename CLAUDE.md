# Clueline: notes for agents

Personal project (GitHub `tylerjaycollins`, personal Vercel team via
`--token "$(cat ~/.config/vercel/personal-token)"`). Node lives at `/opt/homebrew/bin` and isn't on the
default PATH: `export PATH=/opt/homebrew/bin:$PATH`.

Read `README.md` for the architecture. Read `NEXT_STEPS.md` at the start of a session.

## Rules

- This is an original game. Don't borrow the name, art, card layout, wording or word list of any commercial
  word game. Our names: Sun / Tide teams, Captain / Crew, the Trap, blanks.
- Rules live in `lib/game.ts` and nowhere else; the UI only renders `RoomView`. Never send the key
  to a non-captain: `viewFor()` is the only place that decides that, and `lib/game.test.ts` checks it.
- Every rules change gets a test in `lib/game.test.ts`. Run `npm test` and `npx tsc --noEmit` before committing.
- Prove UI changes with a screenshot (phone 390px wide, desktop, and 1920×1080 TV view).
- UI writing follows Tyler's global rules: plain words, an icon on every button (Phosphor), the
  consequence next to the control, inline confirms (no `confirm()`), errors shown beside the button that caused them.

## Building with agents (Tyler's standing rules)

- Only Tyler adds release work. Agent ideas and non-bug findings go one line each in `NEXT_STEPS.md`;
  only a real bug may be fixed without asking.
- Work an ordered queue, hard items first; don't skip an entry for being big.
- Search `NEXT_STEPS.md` and this file before asking. Easy-to-undo calls: pick a default, note
  "assumed X", keep going. Ask only for hard-to-undo calls (data, money, deleting, outward-facing).
- Checks never block building; at each stopping point, list what a player would notice.
