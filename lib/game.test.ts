import { createHmac } from "node:crypto";
import { familyResult, readFamilyToken } from "./family";
import { describe, expect, it } from "vitest";
import { addPlayer, applyAction, checkHint, createRoom, hostOf, startProblems, viewFor } from "./game";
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
    expect(startProblems(room)).toContain("Red needs a Clue Giver.");
    expect(setup().room && startProblems(setup().room)).toEqual([]);
  });

  it("becoming captain swaps the old captain to the crew", () => {
    const { room, p } = setup();
    applyAction(room, p.sunCrew, { type: "setTeam", team: "sun", role: "captain" }, 0);
    expect(p.sunCap.role).toBe("crew");
    expect(p.sunCrew.role).toBe("captain");
  });

  it("a name that is online is refused; an offline one takes the seat back", () => {
    const room = createRoom("ABCD", 0);
    const sam = addPlayer(room, "Sam", { id: "a", secret: "a", now: 0 });
    applyAction(room, sam, { type: "setTeam", team: "tide", role: "captain" }, 0);
    expect(() => addPlayer(room, "sam", { id: "b", secret: "b", now: 10_000, seen: { a: 5_000 } })).toThrow(
      /already playing/,
    );
    const back = addPlayer(room, "SAM", { id: "b", secret: "b", now: 60_000, seen: { a: 5_000 } });
    expect(back).toBe(sam);
    expect(back.team).toBe("tide");
    expect(room.players).toHaveLength(1);
  });

  it("first player is the room head; only they change settings or remove players", () => {
    const { room, p } = setup();
    expect(hostOf(room)).toBe(p.sunCap.id);
    expect(() => applyAction(room, p.sunCrew, { type: "settings", colors: "suntide" }, 0)).toThrow(/room head/);
    expect(() => applyAction(room, p.sunCrew, { type: "kick", id: p.tideCrew.id }, 0)).toThrow(/room head/);
    applyAction(room, p.sunCap, { type: "settings", colors: "suntide", layout: "flow" }, 0);
    expect(room.settings.colors).toBe("suntide");
    expect(room.settings.layout).toBe("flow");
    applyAction(room, p.sunCap, { type: "kick", id: p.tideCrew.id }, 0);
    expect(room.players.map((x) => x.id)).not.toContain(p.tideCrew.id);
    expect(() => applyAction(room, p.sunCap, { type: "kick", id: p.sunCap.id }, 0)).toThrow(/yourself/);
  });

  it("the crown passes on when the room head has been gone two minutes", () => {
    const { room, p } = setup();
    const seen = { [p.sunCap.id]: 0, [p.sunCrew.id]: 200_000 };
    expect(() => applyAction(room, p.tideCap, { type: "settings", timer: 60 }, 200_000, Math.random, seen)).toThrow(
      /room head/,
    ); // Ben joined before Cat and is connected, so Ben is next
    applyAction(room, p.sunCrew, { type: "settings", timer: 60 }, 200_000, Math.random, seen);
    expect(room.hostId).toBe(p.sunCrew.id);
    // Still here (seen within two minutes): keeps the crown.
    const { room: r2, p: p2 } = setup();
    expect(() =>
      applyAction(r2, p2.sunCrew, { type: "settings", timer: 60 }, 100_000, Math.random, { [p2.sunCap.id]: 0 }),
    ).toThrow(/room head/);
  });

  it("removing a Clue Giver mid-game lets their crew step up", () => {
    const { room, p } = started();
    applyAction(room, p.sunCap, { type: "kick", id: p.tideCap.id }, 2000);
    applyAction(room, p.tideCrew, { type: "setTeam", team: "tide", role: "captain" }, 2100);
    expect(p.tideCrew.role).toBe("captain");
  });

  it("rooms saved before colors, layout and votes existed still work", () => {
    const { room, p } = started();
    delete (room.settings as Partial<typeof room.settings>).colors;
    delete (room.settings as Partial<typeof room.settings>).layout;
    delete room.game!.votes;
    const v = viewFor(room, p.sunCrew, 0);
    expect(v.settings.colors).toBe("redblue");
    expect(v.settings.layout).toBe("grid");
    expect(v.game!.cards.every((c) => c.voters.length === 0)).toBe(true);
    expect(startProblems(room)).toEqual([]);
  });

  it("old rooms without a stored head use the earliest player", () => {
    const { room, p } = setup();
    delete room.hostId;
    expect(viewFor(room, null, 0).hostId).toBe(p.sunCap.id);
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
    expect(() => applyAction(room, wrong, { type: "hint", word: "zzz", count: 2 }, 2000)).toThrow(/Clue Giver/);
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

  it("the timer only shows time; the room head can turn it on or off mid-game", () => {
    const { room, p } = started(60);
    expect(room.game!.turnEndsAt).toBe(1000 + 60_000);
    applyAction(room, p.sunCap, { type: "settings", timer: 0 }, 5000);
    expect(room.game!.turnEndsAt).toBeNull();
    applyAction(room, p.sunCap, { type: "settings", timer: 90 }, 7000);
    expect(room.game!.turnEndsAt).toBe(7000 + 90_000);
  });

  it("guessers vote on words; votes show by name and clear once a card is picked", () => {
    const { room, p } = started();
    applyAction(room, cap(room, p), { type: "hint", word: "zzz", count: 1 }, 2000);
    const rival = room.game!.turn === "sun" ? p.tideCrew : p.sunCrew;
    expect(() => applyAction(room, rival, { type: "vote", index: 0 }, 2500)).toThrow(/guessing team/);
    const b = find(room, "blank");
    applyAction(room, crew(room, p), { type: "vote", index: b }, 2500);
    expect(viewFor(room, null, 0).game!.cards[b].voters).toEqual([crew(room, p).name]);
    applyAction(room, crew(room, p), { type: "vote", index: b }, 2600);
    expect(viewFor(room, null, 0).game!.cards[b].voters).toEqual([]);
    applyAction(room, crew(room, p), { type: "vote", index: b }, 2700);
    applyAction(room, crew(room, p), { type: "guess", index: b }, 3000);
    expect(room.game!.votes).toEqual({});
  });
});

describe("rematch", () => {
  it("same teams flips who starts", () => {
    const { room, p } = started();
    const first = room.game!.starting;
    applyAction(room, cap(room, p), { type: "hint", word: "zzz", count: 1 }, 2000);
    applyAction(room, crew(room, p), { type: "guess", index: find(room, "trap") }, 3000);
    applyAction(room, p.sunCrew, { type: "rematch", rotateCaptains: false }, 4000, seeded(3));
    expect(room.game!.starting).not.toBe(first);
    expect(room.game!.round).toBe(2);
  });

  it("new Clue Givers empties both seats and goes to the lobby, teams kept", () => {
    const { room, p } = started();
    applyAction(room, cap(room, p), { type: "hint", word: "zzz", count: 1 }, 2000);
    applyAction(room, crew(room, p), { type: "guess", index: find(room, "trap") }, 3000);
    applyAction(room, p.sunCrew, { type: "rematch", rotateCaptains: true }, 4000);
    expect(room.game).toBeNull();
    expect(room.players.every((x) => x.role === "crew")).toBe(true);
    expect(p.sunCap.team).toBe("sun");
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

describe("done guessing", () => {
  it("the guessing team can end its turn before guessing anything", () => {
    const { room, p } = started();
    const team = room.game!.turn;
    applyAction(room, cap(room, p), { type: "hint", word: "zzz", count: 2 }, 2000);
    applyAction(room, crew(room, p), { type: "pass" }, 2500);
    expect(room.game!.turn).not.toBe(team);
    expect(room.game!.revealed.every((r) => !r)).toBe(true);
  });
});

describe("undo", () => {
  it("takes back a wrong guess and everything it caused, one step at a time", () => {
    const { room, p } = started();
    const team = room.game!.turn;
    applyAction(room, cap(room, p), { type: "hint", word: "zzz", count: 2 }, 2000);
    const b = find(room, "blank");
    applyAction(room, crew(room, p), { type: "guess", index: b }, 3000);
    expect(room.game!.turn).not.toBe(team);
    expect(viewFor(room, p.sunCrew, 3000).undoLabel).toMatch(/picked/);
    expect(() => applyAction(room, p.sunCrew, { type: "undo" }, 3500)).toThrow(/room head or a co-head/);
    applyAction(room, p.sunCap, { type: "undo" }, 4000);
    expect(room.game!.turn).toBe(team);
    expect(room.game!.revealed[b]).toBe(false);
    expect(room.game!.phase).toBe("guess");
    expect(room.game!.guessesLeft).toBe(3);
    expect(room.game!.log.at(-1)!.text).toMatch(/Ann undid: .*picked/);
    // Undo again: the clue itself is taken back.
    applyAction(room, p.sunCap, { type: "undo" }, 4500);
    expect(room.game!.phase).toBe("hint");
    expect(room.game!.hint).toBeNull();
    expect(() => applyAction(room, p.sunCap, { type: "undo" }, 5000)).toThrow(/nothing to undo/);
  });

  it("takes back a 'done guessing' and a game-ending trap, win count included", () => {
    const { room, p } = started();
    const team = room.game!.turn;
    applyAction(room, cap(room, p), { type: "hint", word: "zzz", count: 2 }, 2000);
    applyAction(room, crew(room, p), { type: "guess", index: find(room, team) }, 2500);
    applyAction(room, crew(room, p), { type: "pass" }, 3000);
    applyAction(room, p.sunCap, { type: "undo" }, 3500);
    expect(room.game!.turn).toBe(team);
    applyAction(room, crew(room, p), { type: "guess", index: find(room, "trap") }, 4000);
    expect(room.game!.phase).toBe("over");
    applyAction(room, p.sunCap, { type: "undo" }, 4500);
    expect(room.game!.phase).toBe("guess");
    expect(room.wins).toEqual({ sun: 0, tide: 0 });
  });

  it("a new game starts a fresh history", () => {
    const { room, p } = started();
    applyAction(room, cap(room, p), { type: "hint", word: "zzz", count: 1 }, 2000);
    applyAction(room, p.sunCap, { type: "lobby" }, 2500);
    applyAction(room, p.sunCap, { type: "start" }, 3000, seeded(2));
    expect(viewFor(room, p.sunCap, 3000).undoLabel).toBeNull();
  });
});

describe("co-heads", () => {
  it("the room head names co-heads, who can then change settings and undo", () => {
    const { room, p } = setup();
    expect(() => applyAction(room, p.sunCrew, { type: "coHead", id: p.tideCap.id, on: true }, 0)).toThrow(/room head/);
    applyAction(room, p.sunCap, { type: "coHead", id: p.sunCrew.id, on: true }, 0);
    applyAction(room, p.sunCrew, { type: "settings", timer: 60 }, 0);
    expect(room.settings.timer).toBe(60);
    expect(() => applyAction(room, p.sunCrew, { type: "coHead", id: p.tideCap.id, on: true }, 0)).toThrow(/room head/);
    expect(() => applyAction(room, p.sunCrew, { type: "kick", id: p.sunCap.id }, 0)).toThrow(/can.t be removed/);
    applyAction(room, p.sunCap, { type: "coHead", id: p.sunCrew.id, on: false }, 0);
    expect(() => applyAction(room, p.sunCrew, { type: "settings", timer: 0 }, 0)).toThrow(/room head/);
  });
});

describe("one device, several roles", () => {
  it("one player can hold every seat and play a whole game", () => {
    const room = createRoom("ABCD", 0);
    const me = addPlayer(room, "Solo", { id: "solo", secret: "s", now: 0 });
    applyAction(room, me, { type: "setTeam", team: "sun", role: "captain" }, 0);
    for (const [team, role] of [["sun", "crew"], ["tide", "captain"], ["tide", "crew"]] as const) {
      applyAction(room, me, { type: "addSeat", team, role }, 0);
    }
    expect(room.players).toHaveLength(4);
    expect(room.players.filter((x) => x.ownerId === "solo").every((x) => x.secret === "s")).toBe(true);
    expect(startProblems(room)).toEqual([]);
    applyAction(room, me, { type: "start" }, 1000, seeded(4));
    const seat = (team: Team, role: "captain" | "crew") => room.players.find((x) => x.team === team && x.role === role)!;
    const t = room.game!.turn;
    applyAction(room, seat(t, "captain"), { type: "hint", word: "zzz", count: 1 }, 2000);
    applyAction(room, seat(t, "crew"), { type: "guess", index: find(room, t) }, 3000);
    expect(room.game!.guessedThisTurn).toBe(1);
    // A seat acting still has its owner's head powers, and only Clue Giver seats see the key.
    applyAction(room, seat(t, "crew"), { type: "undo" }, 3500);
    expect(viewFor(room, seat("tide", "crew"), 0).game!.cards.every((c) => c.kind === null || c.revealed)).toBe(true);
    expect(viewFor(room, seat("tide", "captain"), 0).game!.cards.every((c) => c.kind !== null)).toBe(true);
    // Removing the device's player removes its seats too; seats never become room head.
    expect(viewFor(room, null, 0).hostId).toBe("solo");
  });

  it("can't add a second Clue Giver for a team, and removing the owner removes the seats", () => {
    const { room, p } = setup();
    expect(() => applyAction(room, p.sunCrew, { type: "addSeat", team: "sun", role: "captain" }, 0)).toThrow(/already has/);
    applyAction(room, p.tideCrew, { type: "addSeat", team: "sun", role: "crew" }, 0);
    expect(room.players).toHaveLength(5);
    applyAction(room, p.sunCap, { type: "kick", id: p.tideCrew.id }, 0);
    expect(room.players).toHaveLength(3);
  });
});

describe("family board", () => {
  it("joining signed in links the seat to the family account, and taking a seat back keeps it", () => {
    const room = createRoom("ABCD", 0);
    const sam = addPlayer(room, "Sam", { id: "a", secret: "a", now: 0, accountId: 4 });
    const guest = addPlayer(room, "Guest", { id: "b", secret: "b", now: 0 });
    expect(sam.accountId).toBe(4);
    expect(guest.accountId).toBeUndefined();
    expect(addPlayer(room, "sam", { id: "c", secret: "c", now: 60_000, seen: {} }).accountId).toBe(4);
    const view = viewFor(room, sam, 0);
    expect(view.players.map((p) => p.family)).toEqual([true, false]);
  });

  it("every game gets its own id, and a rematch gets a new one", () => {
    const { room, p } = started();
    const first = room.game!.id;
    expect(first).toBeTruthy();
    applyAction(room, cap(room, p), { type: "hint", word: "zebra", count: 1 }, 2500);
    applyAction(room, crew(room, p), { type: "guess", index: find(room, "trap") }, 3000);
    applyAction(room, p.sunCap, { type: "rematch", rotateCaptains: false }, 4000, seeded(3));
    expect(room.game!.id).toBeTruthy();
    expect(room.game!.id).not.toBe(first);
  });

  it("a finished game credits every family player on the winning team and debits the other team", () => {
    const { room, p } = setup();
    p.sunCap.accountId = 1;
    p.sunCrew.accountId = 2;
    p.tideCap.accountId = 3; // Dan (tide crew) is a guest
    const screen = addPlayer(room, "", { id: "tv", secret: "tv", now: 0, screen: true });
    screen.accountId = 9;
    applyAction(room, p.sunCap, { type: "start" }, 1000, seeded(7));
    expect(familyResult(room)).toBeNull(); // not over yet
    applyAction(room, cap(room, p), { type: "hint", word: "zebra", count: 1 }, 2000);
    const losing = room.game!.turn;
    applyAction(room, crew(room, p), { type: "guess", index: find(room, "trap") }, 3000);
    const r = familyResult(room)!;
    expect(r.matchId).toBe(`clueline-ABCD-${room.game!.id}`);
    const byId = Object.fromEntries(r.players.map((x) => [x.personId, x.outcome]));
    const sunOutcome = losing === "sun" ? "loss" : "win";
    const tideOutcome = losing === "tide" ? "loss" : "win";
    expect(byId).toEqual({ 1: sunOutcome, 2: sunOutcome, 3: tideOutcome });
  });

  it("an older game with no id never reaches the board", () => {
    const { room, p } = started();
    p.sunCap.accountId = 1;
    delete room.game!.id;
    room.game!.phase = "over";
    room.game!.winner = "sun";
    expect(familyResult(room)).toBeNull();
  });

  it("reads only family sign-ins made with the right secret", () => {
    const body = Buffer.from(JSON.stringify({ p: 3, n: "Cooper", e: 4_000_000_000 })).toString("base64url");
    const mac = createHmac("sha256", "shh").update(body).digest("base64url");
    expect(readFamilyToken(`${body}.${mac}`, "shh")).toEqual({ id: 3, name: "Cooper" });
    expect(readFamilyToken(`${body}.${mac}`, "nope")).toBeNull();
    const expired = Buffer.from(JSON.stringify({ p: 3, n: "Cooper", e: 1 })).toString("base64url");
    expect(readFamilyToken(`${expired}.${createHmac("sha256", "shh").update(expired).digest("base64url")}`, "shh")).toBeNull();
  });
});
