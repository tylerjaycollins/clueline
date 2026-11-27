import type {
  Action,
  CardKind,
  Game,
  GameView,
  HintCount,
  Player,
  PublicPlayer,
  Room,
  RoomView,
  Settings,
  Team,
} from "./types";
import { WORD_PACKS } from "./words";

export class GameError extends Error {
  constructor(message: string, public status = 400) {
    super(message);
  }
}

export type Rng = () => number;

export const TEAMS: Team[] = ["sun", "tide"];
export const TEAM_NAMES: Record<Team, string> = { sun: "Sun", tide: "Tide" };
export const other = (t: Team): Team => (t === "sun" ? "tide" : "sun");
export const TIMER_CHOICES = [0, 60, 90, 120, 180];
export const MAX_PLAYERS = 30;

function shuffle<T>(arr: T[], rng: Rng): T[] {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function defaultSettings(): Settings {
  return { timer: 0, pack: "everyday", customWords: [] };
}

export function cleanName(raw: unknown): string {
  const name = String(raw ?? "").replace(/\s+/g, " ").trim().slice(0, 20);
  if (!name) throw new GameError("Please type your name.");
  return name;
}

export function createRoom(code: string, now: number): Room {
  return {
    code,
    version: 1,
    createdAt: now,
    players: [],
    settings: defaultSettings(),
    game: null,
    wins: { sun: 0, tide: 0 },
  };
}

export function addPlayer(
  room: Room,
  rawName: string,
  opts: { id: string; secret: string; screen?: boolean; now: number },
): Player {
  if (room.players.length >= MAX_PLAYERS) throw new GameError("This room is full.");
  let name = opts.screen ? "TV screen" : cleanName(rawName);
  const taken = new Set(room.players.map((p) => p.name.toLowerCase()));
  if (taken.has(name.toLowerCase())) {
    let n = 2;
    while (taken.has(`${name} ${n}`.toLowerCase())) n++;
    name = `${name} ${n}`;
  }
  const player: Player = {
    id: opts.id,
    secret: opts.secret,
    name,
    team: null,
    role: "crew",
    screen: !!opts.screen,
    joinedAt: opts.now,
  };
  room.players.push(player);
  return player;
}

export function wordPool(settings: Settings): string[] {
  if (settings.pack === "custom") return Array.from(new Set(settings.customWords));
  return WORD_PACKS[settings.pack].words;
}

function captainOf(room: Room, team: Team) {
  return room.players.find((p) => !p.screen && p.team === team && p.role === "captain");
}

function crewOf(room: Room, team: Team) {
  return room.players.filter((p) => !p.screen && p.team === team && p.role === "crew");
}

/** Plain-language reasons the game can't start yet; empty means ready. */
export function startProblems(room: Room): string[] {
  const problems: string[] = [];
  for (const t of TEAMS) {
    if (!captainOf(room, t)) problems.push(`${TEAM_NAMES[t]} needs a captain.`);
    if (crewOf(room, t).length === 0) problems.push(`${TEAM_NAMES[t]} needs at least one guesser.`);
  }
  const pool = wordPool(room.settings).length;
  if (pool < 25) problems.push(`Your word list needs at least 25 words (it has ${pool}).`);
  return problems;
}

function deadline(room: Room, now: number): number | null {
  return room.settings.timer > 0 ? now + room.settings.timer * 1000 : null;
}

export function newGame(room: Room, starting: Team, now: number, rng: Rng): Game {
  const pool = wordPool(room.settings);
  if (pool.length < 25) {
    throw new GameError(`Your word list needs at least 25 words (it has ${pool.length}).`);
  }
  const words = shuffle(pool, rng).slice(0, 25);
  const kinds: CardKind[] = [
    ...Array<CardKind>(9).fill(starting),
    ...Array<CardKind>(8).fill(other(starting)),
    ...Array<CardKind>(7).fill("blank"),
    "trap",
  ];
  return {
    words,
    key: shuffle(kinds, rng),
    revealed: Array(25).fill(false),
    starting,
    turn: starting,
    phase: "hint",
    hint: null,
    guessesLeft: null,
    guessedThisTurn: 0,
    turnEndsAt: deadline(room, now),
    winner: null,
    winReason: null,
    log: [
      {
        at: now,
        team: starting,
        kind: "start",
        text: `${TEAM_NAMES[starting]} goes first with 9 words. ${TEAM_NAMES[other(starting)]} has 8.`,
      },
    ],
    round: (room.game?.round ?? 0) + 1,
  };
}

export function remaining(game: Game): Record<Team, number> {
  const r = { sun: 0, tide: 0 };
  game.key.forEach((k, i) => {
    if ((k === "sun" || k === "tide") && !game.revealed[i]) r[k]++;
  });
  return r;
}

function endTurn(room: Room, now: number) {
  const g = room.game!;
  g.turn = other(g.turn);
  g.phase = "hint";
  g.hint = null;
  g.guessesLeft = null;
  g.guessedThisTurn = 0;
  g.turnEndsAt = deadline(room, now);
}

function win(room: Room, team: Team, reason: "cleared" | "trap", now: number) {
  const g = room.game!;
  g.phase = "over";
  g.winner = team;
  g.winReason = reason;
  g.turnEndsAt = null;
  room.wins[team]++;
  g.log.push({
    at: now,
    team,
    kind: "win",
    text:
      reason === "trap"
        ? `${TEAM_NAMES[other(team)]} found the trap. ${TEAM_NAMES[team]} wins!`
        : `${TEAM_NAMES[team]} found all their words and wins!`,
  });
}

/** Normalize a hint word; throws a friendly error when it isn't allowed. */
export function checkHint(game: Game, rawWord: string, count: HintCount): string {
  const word = String(rawWord ?? "").trim().toUpperCase();
  if (!word) throw new GameError("Type a one-word hint.");
  if (/\s/.test(word)) throw new GameError("Hints are one word. Try a hyphen if you need to join two.");
  if (word.length > 24) throw new GameError("That hint is too long.");
  if (!/^[\p{L}\p{N}'-]+$/u.test(word)) throw new GameError("Use letters and numbers only.");
  const clash = game.words.find((w, i) => {
    if (game.revealed[i]) return false;
    const plain = w.replace(/\s+/g, "");
    return [plain, plain + "S", plain + "ES"].includes(word) || [word + "S", word + "ES"].includes(plain);
  });
  if (clash) throw new GameError(`"${word}" is too close to ${clash}, which is still on the board.`);
  if (count !== "unlimited" && !(Number.isInteger(count) && count >= 0 && count <= 9)) {
    throw new GameError("Pick how many words your hint is for.");
  }
  return word;
}

/** End the current step if its timer ran out. Returns true when the room changed. */
export function tick(room: Room, now: number): boolean {
  const g = room.game;
  if (!g || g.phase === "over" || !g.turnEndsAt || now < g.turnEndsAt) return false;
  g.log.push({
    at: now,
    team: g.turn,
    kind: "timeout",
    text:
      g.phase === "hint"
        ? `${TEAM_NAMES[g.turn]}'s captain ran out of time, so the turn passes.`
        : `${TEAM_NAMES[g.turn]} ran out of time.`,
  });
  endTurn(room, now);
  return true;
}

function rotateCaptains(room: Room) {
  for (const t of TEAMS) {
    const team = room.players
      .filter((p) => !p.screen && p.team === t)
      .sort((a, b) => a.joinedAt - b.joinedAt);
    if (team.length < 2) continue;
    const idx = team.findIndex((p) => p.role === "captain");
    team.forEach((p) => (p.role = "crew"));
    team[(idx + 1) % team.length].role = "captain";
  }
}

export function applyAction(room: Room, me: Player, action: Action, now: number, rng: Rng = Math.random) {
  tick(room, now);
  const g = room.game;
  const active = !!g && g.phase !== "over";

  switch (action.type) {
    case "setTeam": {
      if (me.screen) throw new GameError("The TV screen can't join a team.");
      const { team, role } = action;
      if (team !== null && !TEAMS.includes(team)) throw new GameError("Unknown team.");
      if (role !== "captain" && role !== "crew") throw new GameError("Unknown role.");
      if (active && me.role === "captain" && me.team) {
        throw new GameError("Captains stay put until this game ends.");
      }
      if (team && role === "captain") {
        const current = captainOf(room, team);
        if (current && current.id !== me.id) {
          if (active) throw new GameError(`${TEAM_NAMES[team]} already has a captain this game.`);
          current.role = "crew"; // swap: the old captain joins the crew
        }
      }
      me.team = team;
      me.role = team ? role : "crew";
      return;
    }

    case "setScreen": {
      me.screen = !!action.screen;
      if (me.screen) {
        me.team = null;
        me.role = "crew";
      }
      return;
    }

    case "settings": {
      if (active) throw new GameError("Settings can be changed between games.");
      if (action.timer !== undefined) {
        if (!TIMER_CHOICES.includes(action.timer)) throw new GameError("Pick a timer from the list.");
        room.settings.timer = action.timer;
      }
      if (action.pack !== undefined) {
        if (action.pack !== "custom" && !(action.pack in WORD_PACKS)) throw new GameError("Unknown word list.");
        room.settings.pack = action.pack;
      }
      if (action.customWords !== undefined) {
        room.settings.customWords = Array.from(
          new Set(action.customWords.map((w) => String(w).trim().toUpperCase()).filter(Boolean)),
        )
          .filter((w) => w.length <= 20)
          .slice(0, 500);
      }
      return;
    }

    case "shuffleTeams": {
      if (active) throw new GameError("Teams can be shuffled between games.");
      const people = shuffle(
        room.players.filter((p) => !p.screen),
        rng,
      );
      people.forEach((p, i) => {
        p.team = i % 2 === 0 ? "sun" : "tide";
        p.role = i < 2 ? "captain" : "crew";
      });
      return;
    }

    case "start": {
      if (active) throw new GameError("A game is already going.");
      const problems = startProblems(room);
      if (problems.length) throw new GameError(problems.join(" "));
      room.game = newGame(room, rng() < 0.5 ? "sun" : "tide", now, rng);
      return;
    }

    case "rematch": {
      if (!g || g.phase !== "over") throw new GameError("Finish this game first.");
      if (action.rotateCaptains) rotateCaptains(room);
      const problems = startProblems(room);
      if (problems.length) throw new GameError(problems.join(" "));
      room.game = newGame(room, other(g.starting), now, rng);
      return;
    }

    case "lobby": {
      // Allowed mid-game too (an unfinished game simply isn't counted).
      room.game = null;
      return;
    }

    case "hint": {
      if (!g || g.phase !== "hint") throw new GameError("It isn't time for a hint.");
      if (me.team !== g.turn || me.role !== "captain") {
        throw new GameError(`Only ${TEAM_NAMES[g.turn]}'s captain can give this hint.`);
      }
      const word = checkHint(g, action.word, action.count);
      const count = action.count;
      g.hint = { word, count };
      g.guessesLeft = count === "unlimited" || count === 0 ? null : count + 1;
      g.guessedThisTurn = 0;
      g.phase = "guess";
      g.turnEndsAt = deadline(room, now);
      g.log.push({
        at: now,
        team: g.turn,
        kind: "hint",
        text: `${me.name}: ${word} · ${count === "unlimited" ? "∞" : count}`,
      });
      return;
    }

    case "guess": {
      if (!g || g.phase !== "guess") throw new GameError("It isn't time to guess.");
      if (me.team !== g.turn || me.role !== "crew") {
        throw new GameError(`Only ${TEAM_NAMES[g.turn]}'s guessers can pick a word now.`);
      }
      const i = action.index;
      if (!Number.isInteger(i) || i < 0 || i >= 25) throw new GameError("Unknown card.");
      if (g.revealed[i]) throw new GameError("That word is already uncovered.");
      g.revealed[i] = true;
      g.guessedThisTurn++;
      const kind = g.key[i];
      const team = g.turn;
      const label =
        kind === "blank" ? "a blank" : kind === "trap" ? "the trap" : `a ${TEAM_NAMES[kind]} word`;
      g.log.push({ at: now, team, kind: "guess", card: kind, text: `${me.name} picked ${g.words[i]} (${label}).` });

      if (kind === "trap") return win(room, other(team), "trap", now);
      const left = remaining(g);
      if (left[team] === 0) return win(room, team, "cleared", now);
      if (left[other(team)] === 0) return win(room, other(team), "cleared", now);
      if (kind !== team) return endTurn(room, now);
      if (g.guessesLeft !== null) {
        g.guessesLeft--;
        if (g.guessesLeft <= 0) return endTurn(room, now);
      }
      return;
    }

    case "pass": {
      if (!g || g.phase !== "guess") throw new GameError("It isn't time to guess.");
      if (me.team !== g.turn || me.role !== "crew") throw new GameError("Only the guessing team can end its turn.");
      g.log.push({ at: now, team: g.turn, kind: "pass", text: `${me.name} ended ${TEAM_NAMES[g.turn]}'s turn.` });
      return endTurn(room, now);
    }

    default:
      throw new GameError("Unknown action.");
  }
}

function publicPlayer(p: Player): PublicPlayer {
  return { id: p.id, name: p.name, team: p.team, role: p.role, screen: p.screen };
}

export function viewFor(room: Room, me: Player | null, now: number): RoomView {
  const g = room.game;
  let game: GameView | null = null;
  if (g) {
    const seeKey = g.phase === "over" || (!!me && !me.screen && !!me.team && me.role === "captain");
    game = {
      cards: g.words.map((word, i) => ({
        word,
        revealed: g.revealed[i],
        kind: g.revealed[i] || seeKey ? g.key[i] : null,
      })),
      starting: g.starting,
      turn: g.turn,
      phase: g.phase,
      hint: g.hint,
      guessesLeft: g.guessesLeft,
      guessedThisTurn: g.guessedThisTurn,
      turnEndsAt: g.turnEndsAt,
      winner: g.winner,
      winReason: g.winReason,
      remaining: remaining(g),
      log: g.log.slice(-60),
      round: g.round,
    };
  }
  return {
    code: room.code,
    version: room.version,
    me: me ? publicPlayer(me) : null,
    players: room.players.map(publicPlayer),
    settings: room.settings,
    game,
    wins: room.wins,
    startProblems: startProblems(room),
    serverNow: now,
  };
}
