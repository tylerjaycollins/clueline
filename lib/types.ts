export type Team = "sun" | "tide";
export type Role = "captain" | "crew";
export type CardKind = Team | "blank" | "trap";
export type Phase = "hint" | "guess" | "over";
export type PackId = "everyday" | "bible" | "technology" | "videogames" | "kids" | "custom";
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
}

export interface Settings {
  /** Seconds per step (giving a hint, guessing). 0 = no timer. */
  timer: number;
  pack: PackId;
  customWords: string[];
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
}

export interface Room {
  code: string;
  version: number;
  createdAt: number;
  players: Player[];
  settings: Settings;
  /** null while in the lobby. */
  game: Game | null;
  wins: Record<Team, number>;
}

export type Action =
  | { type: "setTeam"; team: Team | null; role: Role }
  | { type: "setScreen"; screen: boolean }
  | { type: "settings"; timer?: number; pack?: PackId; customWords?: string[] }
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
}

export interface CardView {
  word: string;
  revealed: boolean;
  /** Known when revealed, when you're a captain, or when the game is over. */
  kind: CardKind | null;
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
  settings: Settings;
  game: GameView | null;
  wins: Record<Team, number>;
  startProblems: string[];
  serverNow: number;
}
