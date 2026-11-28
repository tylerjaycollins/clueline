import { describe, expect, it } from "vitest";
import { addPlayer, applyAction, checkHint, createRoom, startProblems, tick, viewFor } from "./game";
import type { Player, Room, Team } from "./types";
import { WORD_PACKS } from "./words";

function seeded(seed = 1) {
  return () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
}

function setup(timer = 0) {
  const room = createRoom("ABCD", 0);
  room.settings.timer = timer;
  const mk = (name: string, team: Team, role: "captain" | "crew") => {
    const p = addPlayer(room, name, { id: name, secret: name + "-s", now: 0 });
    applyAction(room, p, { type: "setTeam", team, role }, 0);
    return p;
  };
  const p = {
    sunCap: mk("Ann", "sun", "captain"),
    sunCrew: mk("Ben", "sun", "crew"),
    tideCap: mk("Cat", "tide", "captain"),
    tideCrew: mk("Dan", "tide", "crew"),
  };
  return { room, p };
}

function started(timer = 0) {
  const s = setup(timer);
  applyAction(s.room, s.p.sunCap, { type: "start" }, 1000, seeded(7));
  return s;
}

const cap = (room: Room, p: { sunCap: Player; tideCap: Player }) => (room.game!.turn === "sun" ? p.sunCap : p.tideCap);
const crew = (room: Room, p: { sunCrew: Player; tideCrew: Player }) => (room.game!.turn === "sun" ? p.sunCrew : p.tideCrew);
const find = (room: Room, kind: string) => room.game!.key.findIndex((k, i) => k === kind && !room.game!.revealed[i]);

describe("lobby", () => {
  it("lists what's missing before a start", () => {
    const room = createRoom("ABCD", 0);
    expect(startProblems(room)).toContain("Sun needs a captain.");
    expect(setup().room && startProblems(setup().room)).toEqual([]);
  });

  it("becoming captain swaps the old captain to the crew", () => {
    const { room, p } = setup();
    applyAction(room, p.sunCrew, { type: "setTeam", team: "sun", role: "captain" }, 0);
    expect(p.sunCap.role).toBe("crew");
    expect(p.sunCrew.role).toBe("captain");
  });

  it("dedupes names", () => {
    const room = createRoom("ABCD", 0);
    addPlayer(room, "Sam", { id: "a", secret: "a", now: 0 });
    expect(addPlayer(room, "sam", { id: "b", secret: "b", now: 0 }).name).toBe("sam 2");
  });
});

describe("board", () => {
  it("deals 9/8/7/1 with the starting team getting 9", () => {
    const { room } = started();
    const g = room.game!;
    const count = (k: string) => g.key.filter((x) => x === k).length;
    expect(count(g.starting)).toBe(9);
    expect(count(g.starting === "sun" ? "tide" : "sun")).toBe(8);
    expect(count("blank")).toBe(7);
    expect(count("trap")).toBe(1);
    expect(new Set(g.words).size).toBe(25);
  });

  it("hides the key from guessers and the TV but shows captains", () => {
    const { room, p } = started();
    const screen = addPlayer(room, "", { id: "tv", secret: "tv", screen: true, now: 0 });
    expect(viewFor(room, p.sunCrew, 0).game!.cards.every((c) => c.kind === null)).toBe(true);
    expect(viewFor(room, screen, 0).game!.cards.every((c) => c.kind === null)).toBe(true);
    expect(viewFor(room, null, 0).game!.cards.every((c) => c.kind === null)).toBe(true);
    expect(viewFor(room, p.sunCap, 0).game!.cards.every((c) => c.kind !== null)).toBe(true);
    expect(JSON.stringify(viewFor(room, p.sunCrew, 0))).not.toContain("-s\"");
  });
});

describe("turns", () => {
  it("only the current captain can hint, and hint = n+1 guesses", () => {
    const { room, p } = started();
    const wrong = room.game!.turn === "sun" ? p.tideCap : p.sunCap;
    expect(() => applyAction(room, wrong, { type: "hint", word: "zzz", count: 2 }, 2000)).toThrow(/captain/);
    applyAction(room, cap(room, p), { type: "hint", word: "zzz", count: 2 }, 2000);
    expect(room.game!.phase).toBe("guess");
    expect(room.game!.guessesLeft).toBe(3);
  });

  it("rejects a hint that is a board word or its plural", () => {
    const { room } = started();
    const w = room.game!.words[0];
    expect(() => checkHint(room.game!, w.toLowerCase(), 1)).toThrow(/too close/);
    expect(() => checkHint(room.game!, w + "s", 1)).toThrow(/too close/);
    expect(() => checkHint(room.game!, "two words", 1)).toThrow(/one word/);
  });

  it("a right guess keeps the turn; a blank ends it", () => {
    const { room, p } = started();
    const team = room.game!.turn;
    applyAction(room, cap(room, p), { type: "hint", word: "zzz", count: 2 }, 2000);
    applyAction(room, crew(room, p), { type: "guess", index: find(room, team) }, 3000);
    expect(room.game!.turn).toBe(team);
    expect(room.game!.guessesLeft).toBe(2);
    applyAction(room, crew(room, p), { type: "guess", index: find(room, "blank") }, 4000);
    expect(room.game!.turn).not.toBe(team);
    expect(room.game!.phase).toBe("hint");
  });

  it("running out of guesses ends the turn", () => {
    const { room, p } = started();
    const team = room.game!.turn;
    applyAction(room, cap(room, p), { type: "hint", word: "zzz", count: 1 }, 2000);
    applyAction(room, crew(room, p), { type: "guess", index: find(room, team) }, 3000);
    applyAction(room, crew(room, p), { type: "guess", index: find(room, team) }, 3000);
    expect(room.game!.turn).not.toBe(team);
  });

  it("the trap loses the game for the team that picks it", () => {
    const { room, p } = started();
    const team = room.game!.turn;
    applyAction(room, cap(room, p), { type: "hint", word: "zzz", count: 1 }, 2000);
    applyAction(room, crew(room, p), { type: "guess", index: find(room, "trap") }, 3000);
    expect(room.game!.phase).toBe("over");
    expect(room.game!.winner).not.toBe(team);
    expect(room.game!.winReason).toBe("trap");
    expect(room.wins[room.game!.winner!]).toBe(1);
  });

  it("uncovering all your words wins", () => {
    const { room, p } = started();
    const team = room.game!.turn;
    applyAction(room, cap(room, p), { type: "hint", word: "zzz", count: "unlimited" }, 2000);
    for (let i = 0; i < 9; i++) applyAction(room, crew(room, p), { type: "guess", index: find(room, team) }, 3000);
    expect(room.game!.winner).toBe(team);
    expect(room.game!.winReason).toBe("cleared");
  });

  it("the timer passes the turn when it runs out", () => {
    const { room } = started(60);
    const team = room.game!.turn;
    expect(tick(room, 30_000)).toBe(false);
    expect(tick(room, 61_001)).toBe(true);
    expect(room.game!.turn).not.toBe(team);
    expect(room.game!.turnEndsAt).toBe(61_001 + 60_000);
  });
});

describe("rematch", () => {
  it("keeps teams, flips who starts, and can rotate captains", () => {
    const { room, p } = started();
    const first = room.game!.starting;
    applyAction(room, cap(room, p), { type: "hint", word: "zzz", count: 1 }, 2000);
    applyAction(room, crew(room, p), { type: "guess", index: find(room, "trap") }, 3000);
    applyAction(room, p.sunCrew, { type: "rematch", rotateCaptains: true }, 4000, seeded(3));
    expect(room.game!.starting).not.toBe(first);
    expect(room.game!.round).toBe(2);
    expect(p.sunCrew.role).toBe("captain");
    expect(p.sunCap.role).toBe("crew");
  });
});

describe("word packs", () => {
  it("every pack has plenty of words that fit on a card", () => {
    for (const [id, pack] of Object.entries(WORD_PACKS)) {
      expect(pack.words.length, id).toBeGreaterThanOrEqual(150);
      for (const w of pack.words) expect(w.length, `${id}: ${w}`).toBeLessThanOrEqual(12);
    }
  });
});
