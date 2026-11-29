export type Team = "sun" | "tide";
export type Role = "captain" | "crew";
export type CardKind = Team | "blank" | "trap";
export type Phase = "hint" | "guess" | "over";
export type PackId =
  | "everyday" | "bible" | "technology" | "videogames" | "kids"
  | "christmas" | "easter" | "thanksgiving" | "halloween" | "custom";
/** Team colors players see. Team ids stay "sun"/"tide" in the data either way. */
export type Colors = "redblue" | "suntide";
/** "flow" lets short words share a row, which packs the board tighter on phones. */
export type Layout = "grid" | "flow";
/** A hint's number. 0 and "unlimited" both mean the crew may keep guessing. */
export type HintCount = number | "unlimited";

export interface Player {
  id: string;
  /** Private token the player's browser holds; never sent to other players. */
  secret: string;
  name: string;
  team: Team | null;
  role: Role;
  /** A shared TV/projector view: sees the board, never the key, can't act. */
  screen: boolean;
  joinedAt: number;
  /** An extra seat on someone else's device (pass-the-device play). Shares that player's secret. */
  ownerId?: string;
  /** Their collinsgames.com family account, when they joined signed in. Their wins go on the family board. */
  accountId?: number;
}

export interface Settings {
  /** Seconds per step (giving a hint, guessing). 0 = no timer. */
  timer: number;
  pack: PackId;
  customWords: string[];
  colors: Colors;
  layout: Layout;
}

export interface Hint {
  word: string;
  count: HintCount;
}

export interface LogEntry {
  at: number;
  team: Team | null;
  kind: "start" | "hint" | "guess" | "pass" | "timeout" | "win";
  text: string;
  card?: CardKind;
}

export interface Game {
  /** Unique per game (a rematch gets a new one); the family board's match id. Older rooms lack it. */
  id?: string;
  words: string[];
  key: CardKind[];
  revealed: boolean[];
  starting: Team;
  turn: Team;
  phase: Phase;
  hint: Hint | null;
  /** null = unlimited guesses this turn. */
  guessesLeft: number | null;
  guessedThisTurn: number;
  turnEndsAt: number | null;
  winner: Team | null;
  winReason: "cleared" | "trap" | null;
  log: LogEntry[];
  round: number;
  /** Player id -> cards they're leaning toward this turn. Cleared when the turn ends. */
  votes?: Record<string, number[]>;
}

export interface Room {
  code: string;
  version: number;
  createdAt: number;
  players: Player[];
  /** The room head: changes settings and can remove players. First person in. */
  hostId?: string | null;
  /** Players the room head promoted: same powers, except naming co-heads. */
  coHeads?: string[];
  /** Steps the heads can take back, newest last. Cleared when a new game starts. */
  undo?: UndoStep[];
  settings: Settings;
  /** null while in the lobby. */
  game: Game | null;
  wins: Record<Team, number>;
}

export interface UndoStep {
  /** The game as it was before the step, minus its log (kept short: only the log length). */
  game: Omit<Game, "log">;
  logLength: number;
  wins: Record<Team, number>;
  /** What the step did, e.g. "Ben picked CRAB (a blank)." */
  label: string;
}

export type Action =
  | { type: "setTeam"; team: Team | null; role: Role }
  | { type: "setScreen"; screen: boolean }
  | { type: "settings"; timer?: number; pack?: PackId; customWords?: string[]; colors?: Colors; layout?: Layout }
  | { type: "kick"; id: string }
  | { type: "coHead"; id: string; on: boolean }
  | { type: "undo" }
  | { type: "addSeat"; team: Team; role: Role }
  | { type: "removeSeat"; id: string }
  | { type: "vote"; index: number }
  | { type: "shuffleTeams" }
  | { type: "start" }
  | { type: "hint"; word: string; count: HintCount }
  | { type: "guess"; index: number }
  | { type: "pass" }
  | { type: "rematch"; rotateCaptains: boolean }
  | { type: "lobby" };

// ---- What the browser receives ----

export interface PublicPlayer {
  id: string;
  name: string;
  team: Team | null;
  role: Role;
  screen: boolean;
  /** Seen in the last 30 seconds. */
  online: boolean;
  /** Set when this is an extra seat on another player's device. */
  ownerId: string | null;
  /** Signed in to a family account, so their result goes on the family board. */
  family: boolean;
}

export interface CardView {
  word: string;
  revealed: boolean;
  /** Known when revealed, when you're a captain, or when the game is over. */
  kind: CardKind | null;
  /** Names of players voting for this card this turn. */
  voters: string[];
}

export interface GameView {
  cards: CardView[];
  starting: Team;
  turn: Team;
  phase: Phase;
  hint: Hint | null;
  guessesLeft: number | null;
  guessedThisTurn: number;
  turnEndsAt: number | null;
  winner: Team | null;
  winReason: "cleared" | "trap" | null;
  remaining: Record<Team, number>;
  log: LogEntry[];
  round: number;
}

export interface RoomView {
  code: string;
  version: number;
  me: PublicPlayer | null;
  players: PublicPlayer[];
  hostId: string | null;
  coHeads: string[];
  /** What the next undo would take back; null when there's nothing to undo. */
  undoLabel: string | null;
  settings: Settings;
  game: GameView | null;
  wins: Record<Team, number>;
  startProblems: string[];
  serverNow: number;
}
