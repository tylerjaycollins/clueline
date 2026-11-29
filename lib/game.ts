import type {
  Action,
  CardKind,
  Colors,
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
/** Player id -> last time their screen checked in (ms). */
export type Seen = Record<string, number>;

export const TEAMS: Team[] = ["sun", "tide"];
export const COLOR_NAMES: Record<Colors, Record<Team, string>> = {
  redblue: { sun: "Red", tide: "Blue" },
  suntide: { sun: "Sun", tide: "Tide" },
};
export const other = (t: Team): Team => (t === "sun" ? "tide" : "sun");
export const TIMER_CHOICES = [0, 60, 90, 120, 180];
export const MAX_PLAYERS = 30;
/** A player counts as connected if their screen checked in this recently. */
export const ONLINE_MS = 30_000;

function shuffle<T>(arr: T[], rng: Rng): T[] {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function defaultSettings(): Settings {
  return { timer: 0, pack: "everyday", customWords: [], colors: "redblue", layout: "grid" };
}

/** Rooms saved before a setting existed get its default. */
export const settingsOf = (room: Room): Settings => ({ ...defaultSettings(), ...room.settings });

export const teamName = (room: Room, t: Team) => COLOR_NAMES[settingsOf(room).colors][t];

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
    hostId: null,
    settings: defaultSettings(),
    game: null,
    wins: { sun: 0, tide: 0 },
  };
}

/** If the room head's screen has been gone this long, the crown passes on so settings aren't locked. */
export const HOST_AWAY_MS = 120_000;

/**
 * The room head: the stored one while they're here and connected, else the earliest-joined
 * connected player, else the earliest player. Without `seen`, connection isn't checked.
 */
export function hostOf(room: Room, seen?: Seen, now = 0): string | null {
  const here = (id: string) => !seen || now - (seen[id] ?? 0) < HOST_AWAY_MS;
  if (room.hostId && room.players.some((p) => p.id === room.hostId) && here(room.hostId)) return room.hostId;
  const people = room.players.filter((p) => !p.screen && !p.ownerId);
  const pool = people.filter((p) => here(p.id));
  return (pool.length ? pool : people.length ? people : room.players).reduce<Player | null>(
    (a, p) => (!a || p.joinedAt < a.joinedAt ? p : a),
    null,
  )?.id ?? null;
}

const isOnline = (seen: Seen, id: string, now: number) => now - (seen[id] ?? 0) < ONLINE_MS;

/** The room head or a co-head: may change settings, remove players and undo. */
export function isHead(room: Room, id: string, seen?: Seen, now = 0): boolean {
  return hostOf(room, seen, now) === id || (room.coHeads ?? []).includes(id);
}

/** Extra seats a device holds (pass-the-device play) are players owned by that device's player. */
export const seatsOf = (room: Room, ownerId: string) => room.players.filter((p) => p.ownerId === ownerId);

const ROLE_WORDS = { captain: "Clue Giver", crew: "guesser" } as const;

/** How many steps the heads can undo. */
export const UNDO_STEPS = 10;

/**
 * Add a player. Typing the name of someone who's in the room but not connected takes
 * their seat back (same team, role and id), which is how a dropped phone rejoins.
 */
export function addPlayer(
  room: Room,
  rawName: string,
  opts: { id: string; secret: string; screen?: boolean; now: number; seen?: Seen; accountId?: number },
): Player {
  if (opts.screen) {
    if (room.players.length >= MAX_PLAYERS) throw new GameError("This room is full.");
    const taken = new Set(room.players.map((p) => p.name.toLowerCase()));
    let name = "TV screen";
    for (let n = 2; taken.has(name.toLowerCase()); n++) name = `TV screen ${n}`;
    const screen: Player = {
      id: opts.id,
      secret: opts.secret,
      name,
      team: null,
      role: "crew",
      screen: true,
      joinedAt: opts.now,
    };
    room.players.push(screen);
    return screen;
  }
  const name = cleanName(rawName);
  const same = room.players.find((p) => !p.screen && !p.ownerId && p.name.toLowerCase() === name.toLowerCase());
  if (same) {
    if (isOnline(opts.seen ?? {}, same.id, opts.now)) {
      throw new GameError(`Someone named ${same.name} is already playing. Add a letter or nickname, like "${same.name} C".`);
    }
    if (opts.accountId) same.accountId = opts.accountId;
    return same;
  }
  if (room.players.length >= MAX_PLAYERS) throw new GameError("This room is full.");
  const player: Player = {
    id: opts.id,
    secret: opts.secret,
    name,
    team: null,
    role: "crew",
    screen: false,
    joinedAt: opts.now,
    ...(opts.accountId ? { accountId: opts.accountId } : {}),
  };
  room.players.push(player);
  room.hostId = hostOf(room);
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
    if (!captainOf(room, t)) problems.push(`${teamName(room, t)} needs a Clue Giver.`);
    if (crewOf(room, t).length === 0) problems.push(`${teamName(room, t)} needs at least one guesser.`);
  }
  const pool = wordPool(settingsOf(room)).length;
  if (pool < 25) problems.push(`Your word list needs at least 25 words (it has ${pool}).`);
  return problems;
}

function deadline(room: Room, now: number): number | null {
  return room.settings.timer > 0 ? now + room.settings.timer * 1000 : null;
}

export function newGame(room: Room, starting: Team, now: number, rng: Rng): Game {
  const pool = wordPool(settingsOf(room));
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
    id: `${now.toString(36)}${Math.floor(rng() * 36 ** 4).toString(36)}`,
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
        text: `${teamName(room, starting)} goes first with 9 words. ${teamName(room, other(starting))} has 8.`,
      },
    ],
    round: (room.game?.round ?? 0) + 1,
    votes: {},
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
  g.votes = {};
}

function win(room: Room, team: Team, reason: "cleared" | "trap", now: number) {
  const g = room.game!;
  g.phase = "over";
  g.winner = team;
  g.winReason = reason;
  g.turnEndsAt = null;
  g.votes = {};
  room.wins[team]++;
  g.log.push({
    at: now,
    team,
    kind: "win",
    text:
      reason === "trap"
        ? `${teamName(room, other(team))} found the trap. ${teamName(room, team)} wins!`
        : `${teamName(room, team)} found all their words and wins!`,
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

/** Steps that change the board or turn; the heads can take them back. */
const UNDOABLE = new Set<Action["type"]>(["hint", "guess", "pass"]);

export function applyAction(
  room: Room,
  me: Player,
  action: Action,
  now: number,
  rng: Rng = Math.random,
  seen?: Seen,
) {
  // An extra seat on a device acts with its owner's head powers.
  const person = (me.ownerId && room.players.find((p) => p.id === me.ownerId)) || me;
  const headSeen = seen && { ...seen, [person.id]: now }; // the person acting is connected by definition
  const requireHead = (what: string) => {
    if (!isHead(room, person.id, headSeen, now)) throw new GameError(`Only the room head or a co-head can ${what}.`);
    room.hostId = hostOf(room, headSeen, now); // the crown may have just passed on
  };
  const g = room.game;

  switch (action.type) {
    case "coHead": {
      if (hostOf(room, headSeen, now) !== person.id) throw new GameError("Only the room head can name co-heads.");
      room.hostId = person.id;
      const target = room.players.find((p) => p.id === action.id && !p.screen && !p.ownerId);
      if (!target) throw new GameError("That player isn't in the room.");
      if (target.id === person.id) throw new GameError("You're already the room head.");
      const list = (room.coHeads ?? []).filter((id) => id !== target.id);
      room.coHeads = action.on ? [...list, target.id] : list;
      return;
    }

    case "undo": {
      requireHead("undo");
      const step = room.undo?.pop();
      if (!step || !g) throw new GameError("There's nothing to undo.");
      room.game = { ...step.game, log: g.log.slice(0, step.logLength) };
      room.wins = step.wins;
      // A restored step gets a fresh clock rather than one that already ran out.
      if (room.game.phase !== "over") room.game.turnEndsAt = deadline(room, now);
      room.game.log.push({ at: now, team: null, kind: "pass", text: `${person.name} undid: ${step.label}` });
      return;
    }

    case "addSeat": {
      if (me.ownerId || me.screen) throw new GameError("Add extra roles from the device's own player.");
      const { team, role } = action;
      if (!TEAMS.includes(team) || (role !== "captain" && role !== "crew")) throw new GameError("Unknown role.");
      if (role === "captain" && captainOf(room, team)) {
        throw new GameError(`${teamName(room, team)} already has a Clue Giver.`);
      }
      if (seatsOf(room, me.id).some((p) => p.team === team && p.role === role) || (me.team === team && me.role === role)) {
        return; // this device already plays that role
      }
      if (room.players.length >= MAX_PLAYERS) throw new GameError("This room is full.");
      room.players.push({
        id: `${me.id}-${team}-${role}`,
        secret: me.secret,
        name: `${me.name} · ${teamName(room, team)} ${ROLE_WORDS[role]}`,
        team,
        role,
        screen: false,
        joinedAt: now,
        ownerId: me.id,
      });
      return;
    }

    case "removeSeat": {
      const i = room.players.findIndex((p) => p.id === action.id && p.ownerId === person.id);
      if (i < 0) return;
      if (g && g.phase !== "over" && room.players[i].role === "captain") {
        throw new GameError("A Clue Giver stays until this game ends.");
      }
      room.players.splice(i, 1);
      return;
    }
  }

  if (!UNDOABLE.has(action.type)) {
    const before = room.game;
    playStep(room, me, action, now, rng, requireHead);
    if (room.game !== before) room.undo = []; // a new game (or the lobby) starts a fresh history
    return;
  }
  // Remember the game as it was, so a head can take this step back.
  const snapshot = g && (structuredClone({ ...g, log: undefined }) as unknown as Omit<Game, "log">);
  const logLength = g?.log.length ?? 0;
  const wins = { ...room.wins };
  playStep(room, me, action, now, rng, requireHead);
  if (snapshot && room.game) {
    const label = room.game.log.at(-1)?.text ?? "the last step";
    delete (snapshot as Partial<Game>).log;
    room.undo = [...(room.undo ?? []), { game: snapshot, logLength, wins, label }].slice(-UNDO_STEPS);
  }
}

function playStep(
  room: Room,
  me: Player,
  action: Action,
  now: number,
  rng: Rng,
  requireHead: (what: string) => void,
) {
  const g = room.game;
  const active = !!g && g.phase !== "over";

  switch (action.type) {
    case "setTeam": {
      if (me.screen) throw new GameError("The TV screen can't join a team.");
      const { team, role } = action;
      if (team !== null && !TEAMS.includes(team)) throw new GameError("Unknown team.");
      if (role !== "captain" && role !== "crew") throw new GameError("Unknown role.");
      if (active && me.role === "captain" && me.team) {
        throw new GameError("Clue Givers stay put until this game ends.");
      }
      if (team && role === "captain") {
        const current = captainOf(room, team);
        if (current && current.id !== me.id) {
          if (active) throw new GameError(`${teamName(room, team)} already has a Clue Giver this game.`);
          current.role = "crew"; // swap: the old Clue Giver joins the crew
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
      requireHead("change settings");
      room.settings = settingsOf(room);
      if (action.timer !== undefined) {
        if (!TIMER_CHOICES.includes(action.timer)) throw new GameError("Pick a timer from the list.");
        room.settings.timer = action.timer;
        // Takes effect right away: restart the clock on the current step, or stop it.
        if (g && active) g.turnEndsAt = deadline(room, now);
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
      if (action.colors !== undefined) {
        if (!(action.colors in COLOR_NAMES)) throw new GameError("Unknown team colors.");
        room.settings.colors = action.colors;
      }
      if (action.layout !== undefined) {
        if (action.layout !== "grid" && action.layout !== "flow") throw new GameError("Unknown board style.");
        room.settings.layout = action.layout;
      }
      return;
    }

    case "kick": {
      requireHead("remove players");
      const me0 = me.ownerId ?? me.id;
      if (action.id === me0) throw new GameError("You can't remove yourself.");
      if (action.id === room.hostId) throw new GameError("The room head can't be removed.");
      // Removing a player also removes the extra seats on their device.
      const gone = new Set([action.id, ...seatsOf(room, action.id).map((p) => p.id)]);
      room.players = room.players.filter((p) => !gone.has(p.id));
      room.coHeads = (room.coHeads ?? []).filter((id) => !gone.has(id));
      if (g?.votes) for (const id of gone) delete g.votes[id];
      return;
    }

    case "shuffleTeams": {
      if (active) throw new GameError("Teams can be shuffled between games.");
      // Extra seats on a device keep the role they were made for.
      const people = shuffle(
        room.players.filter((p) => !p.screen && !p.ownerId),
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
      if (action.rotateCaptains) {
        // Empty both Clue Giver seats and go back to the lobby so new ones can step up.
        room.players.forEach((p) => !p.ownerId && (p.role = "crew"));
        room.game = null;
        return;
      }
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
        throw new GameError(`Only ${teamName(room, g.turn)}'s Clue Giver can give this hint.`);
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

    case "vote": {
      if (!g || g.phase !== "guess") throw new GameError("Votes open once there's a hint.");
      if (me.team !== g.turn || me.role !== "crew") throw new GameError("Only the guessing team can vote.");
      const i = action.index;
      if (!Number.isInteger(i) || i < 0 || i >= 25 || g.revealed[i]) throw new GameError("Pick a covered word.");
      g.votes ??= {};
      const mine = g.votes[me.id] ?? [];
      g.votes[me.id] = mine.includes(i) ? mine.filter((x) => x !== i) : [...mine, i];
      return;
    }

    case "guess": {
      if (!g || g.phase !== "guess") throw new GameError("It isn't time to guess.");
      if (me.team !== g.turn || me.role !== "crew") {
        throw new GameError(`Only ${teamName(room, g.turn)}'s guessers can pick a word now.`);
      }
      const i = action.index;
      if (!Number.isInteger(i) || i < 0 || i >= 25) throw new GameError("Unknown card.");
      if (g.revealed[i]) throw new GameError("That word is already uncovered.");
      g.revealed[i] = true;
      g.guessedThisTurn++;
      for (const id in g.votes ?? {}) g.votes![id] = g.votes![id].filter((x) => x !== i);
      const kind = g.key[i];
      const team = g.turn;
      const label =
        kind === "blank" ? "a blank" : kind === "trap" ? "the trap" : `a ${teamName(room, kind)} word`;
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
      g.log.push({ at: now, team: g.turn, kind: "pass", text: `${me.name} ended ${teamName(room, g.turn)}'s turn.` });
      return endTurn(room, now);
    }

    default:
      throw new GameError("Unknown action.");
  }
}

export function viewFor(room: Room, me: Player | null, now: number, seen?: Seen): RoomView {
  const g = room.game;
  const publicPlayer = (p: Player): PublicPlayer => ({
    id: p.id,
    name: p.name,
    team: p.team,
    role: p.role,
    screen: p.screen,
    // An extra seat is connected when the device that holds it is.
    online: [p.id, p.ownerId].some((id) => !!id && (id === me?.id || id === me?.ownerId || isOnline(seen ?? {}, id, now))),
    ownerId: p.ownerId ?? null,
    family: !!p.accountId,
  });
  const person = me?.ownerId ?? me?.id;
  let game: GameView | null = null;
  if (g) {
    const seeKey = g.phase === "over" || (!!me && !me.screen && !!me.team && me.role === "captain");
    const name = (id: string) => room.players.find((p) => p.id === id)?.name;
    game = {
      cards: g.words.map((word, i) => ({
        word,
        revealed: g.revealed[i],
        kind: g.revealed[i] || seeKey ? g.key[i] : null,
        voters: Object.entries(g.votes ?? {})
          .filter(([, idx]) => idx.includes(i))
          .map(([id]) => name(id))
          .filter((n): n is string => !!n),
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
    hostId: hostOf(room, seen && person ? { ...seen, [person]: now } : seen, now),
    coHeads: room.coHeads ?? [],
    undoLabel: (g && room.undo?.at(-1)?.label) || null,
    settings: settingsOf(room),
    game,
    wins: room.wins,
    startProblems: startProblems(room),
    serverNow: now,
  };
}
