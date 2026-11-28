"use client";
import {
  ArrowCounterClockwise,
  ChatCircleText,
  Check,
  HandPalm,
  HandPointing,
  Hourglass,
  PaperPlaneTilt,
  SignOut,
  Swap,
  Trophy,
  UserPlus,
  Users,
  X,
} from "@phosphor-icons/react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { CardView, GameView, RoomView, Team } from "@/lib/types";
import { chime, KindIcon, useLabels } from "./client";
import { ErrorLine, Person, ScreenToggle, TeamIcon, useAct } from "./Lobby";
import type { Act } from "./Room";

const otherTeam = (t: Team): Team => (t === "sun" ? "tide" : "sun");

export default function Game({ view, act, now }: { view: RoomView; act: Act; now: () => number }) {
  const g = view.game!;
  const me = view.me;
  const L = useLabels();
  const isScreen = !!me?.screen;
  const myTurnToGuess = !!me && g.phase === "guess" && me.team === g.turn && me.role === "crew";
  const isCaptain = !!me && !!me.team && me.role === "captain";
  const [open, setOpen] = useState<number | null>(null);
  const [showSide, setShowSide] = useState(false);
  const pick = useAct(act);

  // Close the vote/guess menu if the board moved on under us.
  useEffect(() => {
    if (open !== null && (!myTurnToGuess || g.cards[open]?.revealed)) setOpen(null);
  }, [open, myTurnToGuess, g.cards]);

  // Tapping anywhere else closes the menu.
  useEffect(() => {
    if (open === null) return;
    const close = (e: PointerEvent) => {
      if (!(e.target as Element).closest?.(".cell.open")) setOpen(null);
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [open]);

  return (
    <div className="game-grid">
      <div>
        <StatusBar g={g} now={now} />
        <HintBar g={g} />
        <div
          className={`board ${view.settings.layout}${isCaptain && g.phase !== "over" ? " captain" : ""}`}
          role="grid"
          aria-label="Word board"
        >
          {g.cards.map((c, i) => (
            <Card
              key={i}
              card={c}
              over={g.phase === "over"}
              captainView={isCaptain}
              open={open === i}
              mine={!!me && c.voters.includes(me.name)}
              busy={pick.busy}
              onTap={myTurnToGuess && !c.revealed ? () => setOpen(open === i ? null : i) : undefined}
              onVote={async () => {
                await pick.run({ type: "vote", index: i });
                setOpen(null);
              }}
              onGuess={async () => {
                await pick.run({ type: "guess", index: i });
                setOpen(null);
              }}
            />
          ))}
        </div>
        <ErrorLine text={pick.error} />
        {isScreen && g.phase === "over" && g.winner && (
          <div className={`winner ${g.winner}`} style={{ marginTop: 14 }}>
            <h2>
              <Trophy weight="fill" style={{ verticalAlign: "-4px" }} /> {L[g.winner]} wins!
            </h2>
            <p className="muted" style={{ margin: 0 }}>
              {g.winReason === "trap"
                ? `${L[otherTeam(g.winner)]} uncovered the trap.`
                : `${L[g.winner]} found all their words.`}{" "}
              {L.sun} {view.wins.sun} · {L.tide} {view.wins.tide} this session.
            </p>
          </div>
        )}
        {!isScreen && (
          <div className="action-panel">
            <ActionPanel view={view} act={act} />
          </div>
        )}
        {!isScreen && <UndoBar view={view} act={act} />}
        {!isScreen && (
          <button className="btn full side-toggle" onClick={() => setShowSide(!showSide)} aria-expanded={showSide}>
            <Users weight="bold" /> {showSide ? "Hide players and game log" : "Players and game log"}
          </button>
        )}
      </div>

      <aside className={`side${showSide ? " open" : ""}`}>
        <Rosters view={view} act={act} />
        <Log g={g} />
        {isScreen ? <ScreenToggle act={act} on /> : g.phase !== "over" && <LeaveGame act={act} />}
      </aside>
    </div>
  );
}

function StatusBar({ g, now }: { g: GameView; now: () => number }) {
  const L = useLabels();
  const first = g.starting;
  return (
    <div className="status">
      <div className="score">
        {[first, otherTeam(first)].map((t) => (
          <span key={t} className={`chip ${t} ${g.phase !== "over" && g.turn !== t ? "dim" : ""}`}>
            <TeamIcon team={t} size={16} /> {L[t]}: {g.remaining[t]} left
          </span>
        ))}
      </div>
      {g.phase !== "over" && (
        <div className="row">
          <span className={`turn-banner ${g.turn}`}>
            <TeamIcon team={g.turn} />
            {g.phase === "hint" ? `${L[g.turn]}'s Clue Giver is thinking…` : `${L[g.turn]} is guessing`}
          </span>
          <Countdown endsAt={g.turnEndsAt} now={now} />
        </div>
      )}
    </div>
  );
}

/** Shows the time left. At zero it chimes once and says so; it never changes the game. */
function Countdown({ endsAt, now }: { endsAt: number | null; now: () => number }) {
  const [, force] = useState(0);
  const sawRunning = useRef<number | null>(null);
  const chimed = useRef<number | null>(null);
  useEffect(() => {
    if (!endsAt) return;
    const id = setInterval(() => force((n) => n + 1), 250);
    return () => clearInterval(id);
  }, [endsAt]);
  const secs = endsAt ? Math.max(0, Math.ceil((endsAt - now()) / 1000)) : 0;
  useEffect(() => {
    if (!endsAt) return;
    if (secs > 0) sawRunning.current = endsAt;
    // Only chime for a clock we watched run out, not one that ended before this screen loaded.
    else if (sawRunning.current === endsAt && chimed.current !== endsAt) {
      chimed.current = endsAt;
      chime();
    }
  }, [secs, endsAt]);
  if (!endsAt) return null;
  if (secs === 0) {
    return (
      <span className="timer low up" role="alert">
        <Hourglass size={16} weight="fill" /> Time&apos;s up!
      </span>
    );
  }
  const m = Math.floor(secs / 60);
  const s = String(secs % 60).padStart(2, "0");
  return (
    <span className={`timer ${secs <= 10 ? "low" : ""}`} aria-label={`${secs} seconds left`}>
      <Hourglass size={16} weight="bold" /> {m}:{s}
    </span>
  );
}

function HintBar({ g }: { g: GameView }) {
  if (g.phase !== "guess" || !g.hint) return null;
  const n = g.hint.count === "unlimited" ? "∞" : String(g.hint.count);
  return (
    <div className="hint-bar">
      <span className="muted">Clue</span>
      <span className="word">{g.hint.word}</span>
      <span className="num">{n}</span>
      <span className="muted">
        {g.guessesLeft === null ? "Guess as many as you like" : `${g.guessesLeft} guess${g.guessesLeft === 1 ? "" : "es"} left`}
      </span>
    </div>
  );
}

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => [...w][0])
    .join("")
    .toUpperCase();

function Card({
  card,
  over,
  captainView,
  open,
  mine,
  busy,
  onTap,
  onVote,
  onGuess,
}: {
  card: CardView;
  over: boolean;
  captainView: boolean;
  open: boolean;
  mine: boolean;
  busy: boolean;
  onTap?: () => void;
  onVote: () => void;
  onGuess: () => void;
}) {
  let cls = "card";
  if (card.revealed && card.kind) cls += ` up up-${card.kind}`;
  else if (card.kind && (captainView || over)) cls += ` key-${card.kind}${over ? " over-unrevealed" : ""}`;
  if (card.voters.length) cls += " voted";
  if (open) cls += " selected";
  // Shrink long words so they never break mid-word.
  const longest = Math.max(...card.word.split(" ").map((w) => w.length));
  if (longest >= 11) cls += " xlong";
  else if (longest >= 8) cls += " long";

  const shown = card.voters.slice(0, 4);
  const inner = (
    <>
      {card.revealed && card.kind && (
        <span className="big-icon">
          <KindIcon kind={card.kind} size={48} />
        </span>
      )}
      {!card.revealed && card.kind && (captainView || over) && (
        <span className="tag">
          <KindIcon kind={card.kind} size={14} />
        </span>
      )}
      <span className="word">{card.word}</span>
      {card.voters.length > 0 && (
        <span className="votes" title={`Votes: ${card.voters.join(", ")}`}>
          {shown.map((n) => (
            <span key={n} className="av">
              {initials(n)}
            </span>
          ))}
          {card.voters.length > shown.length && <span className="av">+{card.voters.length - shown.length}</span>}
        </span>
      )}
    </>
  );

  return (
    <div className={`cell${open ? " open" : ""}`}>
      {onTap ? (
        <button className={cls} onClick={onTap} aria-expanded={open} aria-label={`${card.word}: vote or guess`}>
          {inner}
        </button>
      ) : (
        <div className={cls}>{inner}</div>
      )}
      {open && <PickMenu word={card.word} mine={mine} busy={busy} onVote={onVote} onGuess={onGuess} />}
    </div>
  );
}

/** The menu above a tapped card. Vote is the big, safe choice; Guess is smaller and set apart. */
function PickMenu({
  word,
  mine,
  busy,
  onVote,
  onGuess,
}: {
  word: string;
  mine: boolean;
  busy: boolean;
  onVote: () => void;
  onGuess: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [dx, setDx] = useState(0);
  // Keep the menu on screen when the card is at the edge of the board.
  useLayoutEffect(() => {
    const r = ref.current?.getBoundingClientRect();
    if (!r) return;
    const pad = 8;
    if (r.left < pad) setDx(pad - r.left);
    else if (r.right > window.innerWidth - pad) setDx(window.innerWidth - pad - r.right);
  }, []);
  return (
    <div className="pick-menu" ref={ref} style={{ transform: `translateX(calc(-50% + ${dx}px))` }} role="menu">
      <button className="btn vote" disabled={busy} onClick={onVote} role="menuitem">
        <HandPointing weight="fill" /> {mine ? "Take back my vote" : "Vote"}
      </button>
      <button className="btn guess" disabled={busy} onClick={onGuess} role="menuitem">
        <Check weight="bold" /> Guess {word}
      </button>
    </div>
  );
}

function ActionPanel({ view, act }: { view: RoomView; act: Act }) {
  const L = useLabels();
  const g = view.game!;
  const me = view.me!;
  const pass = useAct(act);
  const giverName = (t: Team) =>
    view.players.find((p) => p.team === t && p.role === "captain" && !p.screen)?.name ?? "the Clue Giver";

  if (g.phase === "over") return <GameOver view={view} act={act} />;

  if (!me.team) {
    return <div className="confirm-strip muted">You&apos;re watching. Join a team in the players list to play.</div>;
  }

  const myTurn = me.team === g.turn;

  if (g.phase === "hint") {
    if (myTurn && me.role === "captain") return <HintForm act={act} />;
    return (
      <div className="confirm-strip muted">
        {myTurn
          ? `Waiting for ${giverName(g.turn)} to give your team a clue.`
          : `${L[g.turn]}'s turn. ${giverName(g.turn)} is choosing a clue.`}
      </div>
    );
  }

  // Guess phase
  if (!myTurn || me.role !== "crew") {
    return (
      <div className="confirm-strip muted">
        {myTurn ? "Your crew is guessing. No helping!" : `${L[g.turn]} is guessing.`}
      </div>
    );
  }

  return (
    <div>
      <div className="confirm-strip" style={{ justifyContent: "space-between" }}>
        <span>Tap a word to vote for it or guess it. Votes show your crew what you&apos;re thinking.</span>
        {g.guessedThisTurn > 0 && (
          <span style={{ textAlign: "right" }}>
            <button className="btn" onClick={() => pass.run({ type: "pass" })} disabled={pass.busy}>
              <HandPalm weight="bold" /> We&apos;re done guessing
            </button>
            <div className="hint-text">Hands the turn to {L[otherTeam(g.turn)]}.</div>
          </span>
        )}
      </div>
      <ErrorLine text={pass.error} />
    </div>
  );
}

function HintForm({ act }: { act: Act }) {
  const [word, setWord] = useState("");
  const [count, setCount] = useState("1");
  const h = useAct(act);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => input.current?.focus(), []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    await h.run({ type: "hint", word, count: count === "unlimited" ? "unlimited" : Number(count) });
  }

  return (
    <form onSubmit={submit} className="panel">
      <div className="hint-form">
        <label className="grow">
          <span>Your clue (one word)</span>
          <input
            id="hint-word"
            ref={input}
            className="input"
            value={word}
            onChange={(e) => setWord(e.target.value.replace(/\s/g, ""))}
            maxLength={24}
            autoCapitalize="characters"
            autoComplete="off"
            placeholder="OCEAN"
          />
        </label>
        <label>
          <span>For how many words?</span>
          <select id="hint-count" className="input" value={count} onChange={(e) => setCount(e.target.value)}>
            {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
            <option value="0">0 (none of ours)</option>
            <option value="unlimited">∞ (no limit)</option>
          </select>
        </label>
        <button className="btn primary" disabled={!word.trim() || h.busy}>
          <PaperPlaneTilt weight="fill" /> Give clue
        </button>
      </div>
      <div className="hint-text">Your crew sees it right away. Their guesses are up to them, so keep a straight face.</div>
      <ErrorLine text={h.error} />
    </form>
  );
}

function GameOver({ view, act }: { view: RoomView; act: Act }) {
  const L = useLabels();
  const g = view.game!;
  const r = useAct(act);
  const w = g.winner!;
  return (
    <div className={`winner ${w}`}>
      <h2>
        <Trophy weight="fill" style={{ verticalAlign: "-4px" }} /> {L[w]} wins!
      </h2>
      <p className="muted" style={{ marginTop: 0 }}>
        {g.winReason === "trap" ? `${L[otherTeam(w)]} uncovered the trap.` : `${L[w]} found all their words.`}{" "}
        {L.sun} {view.wins.sun} · {L.tide} {view.wins.tide} this session.
      </p>
      <div className="row" style={{ justifyContent: "center" }}>
        <button className="btn primary" disabled={r.busy} onClick={() => r.run({ type: "rematch", rotateCaptains: false })}>
          <ArrowCounterClockwise weight="bold" /> Play again, same teams
        </button>
        <button className="btn" disabled={r.busy} onClick={() => r.run({ type: "rematch", rotateCaptains: true })}>
          <Swap weight="bold" /> Play again with new Clue Givers
        </button>
        <button className="btn" disabled={r.busy} onClick={() => r.run({ type: "lobby" })}>
          <SignOut weight="bold" /> Back to the lobby
        </button>
      </div>
      <div className="hint-text">
        New Clue Givers keeps the teams and opens both Clue Giver seats in the lobby. The lobby is also where you change teams.
      </div>
      <ErrorLine text={r.error} />
    </div>
  );
}

function Rosters({ view, act }: { view: RoomView; act: Act }) {
  const L = useLabels();
  const me = view.me;
  const g = view.game!;
  const j = useAct(act);
  const canJoin = !!me && !me.screen && !(me.team && me.role === "captain") && g.phase !== "over";
  const watching = view.players.filter((p) => !p.screen && !p.team);
  return (
    <div className="panel">
      {(["sun", "tide"] as Team[]).map((t) => {
        const members = view.players.filter((p) => !p.screen && p.team === t);
        const giver = members.find((p) => p.role === "captain");
        return (
          <div key={t} className={`roster-team ${t}`}>
            <h4>
              <TeamIcon team={t} size={18} /> {L[t]}
            </h4>
            {giver && <Person p={giver} view={view} act={act} />}
            {members
              .filter((p) => p.role === "crew")
              .map((p) => (
                <Person key={p.id} p={p} view={view} act={act} />
              ))}
            {canJoin && (me!.team !== t || !giver) && (
              <button
                className="btn small"
                style={{ marginTop: 4 }}
                disabled={j.busy}
                onClick={() => j.run({ type: "setTeam", team: t, role: !giver ? "captain" : "crew" })}
              >
                {giver ? <UserPlus weight="bold" /> : <ChatCircleText weight="fill" />}{" "}
                {giver ? `Join ${L[t]}'s crew` : `Be ${L[t]}'s Clue Giver`}
              </button>
            )}
          </div>
        );
      })}
      {watching.length > 0 && (
        <div className="roster-team">
          <h4>Watching</h4>
          {watching.map((p) => (
            <Person key={p.id} p={p} view={view} act={act} />
          ))}
        </div>
      )}
      <ErrorLine text={j.error} />
    </div>
  );
}

function Log({ g }: { g: GameView }) {
  const end = useRef<HTMLLIElement>(null);
  useEffect(() => {
    const list = end.current?.parentElement;
    if (list) list.scrollTop = list.scrollHeight; // scroll the log box only, never the page
  }, [g.log.length]);
  return (
    <div className="panel">
      <h3>Game log</h3>
      <ul className="log">
        {g.log.map((e, i) => (
          <li key={i} ref={i === g.log.length - 1 ? end : undefined}>
            <span className={`dot ${e.team ?? ""}`} />
            <span className={e.kind === "win" ? "win" : ""}>
              {e.card && (
                <span style={{ marginRight: 4, verticalAlign: "-2px" }}>
                  <KindIcon kind={e.card} size={14} />
                </span>
              )}
              {e.text}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function LeaveGame({ act }: { act: Act }) {
  const [confirming, setConfirming] = useState(false);
  const r = useAct(act);
  if (!confirming) {
    return (
      <div style={{ marginTop: 16, textAlign: "center" }}>
        <button className="linkish danger" onClick={() => setConfirming(true)}>
          End this game for everyone
        </button>
      </div>
    );
  }
  return (
    <div className="panel" style={{ marginTop: 16 }}>
      <p style={{ marginTop: 0 }}>End this game and send everyone back to the lobby? It won&apos;t count as a win.</p>
      <div className="row">
        <button className="btn small danger" disabled={r.busy} onClick={() => r.run({ type: "lobby" })}>
          Yes, end the game
        </button>
        <button className="btn small" onClick={() => setConfirming(false)}>
          Keep playing
        </button>
      </div>
      <ErrorLine text={r.error} />
    </div>
  );
}

/** Heads can take back the last clue, guess or "done guessing", one step at a time. */
function UndoBar({ view, act }: { view: RoomView; act: Act }) {
  const [confirming, setConfirming] = useState(false);
  const u = useAct(act);
  const person = view.me?.ownerId ?? view.me?.id;
  const amHead = !!person && (person === view.hostId || view.coHeads.includes(person));
  const label = view.undoLabel;
  useEffect(() => setConfirming(false), [label]);
  if (!amHead || !label) return null;
  return (
    <div className="undo-bar">
      {confirming ? (
        <div className="confirm">
          <span>
            Take back: <strong>{label}</strong> Cards, turns and scores go back to how they were.
          </span>
          <div className="row">
            <button className="btn small danger" disabled={u.busy} onClick={() => u.run({ type: "undo" })}>
              <ArrowCounterClockwise weight="bold" /> Yes, undo it
            </button>
            <button className="btn small" onClick={() => setConfirming(false)}>
              <X weight="bold" /> Keep it
            </button>
          </div>
        </div>
      ) : (
        <button className="linkish" onClick={() => setConfirming(true)}>
          <ArrowCounterClockwise /> Undo: {label}
        </button>
      )}
      <ErrorLine text={u.error} />
    </div>
  );
}
