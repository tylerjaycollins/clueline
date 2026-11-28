"use client";
import {
  ArrowCounterClockwise,
  Check,
  Crown,
  HandPalm,
  Hourglass,
  PaperPlaneTilt,
  SignOut,
  Swap,
  Trophy,
  UserPlus,
  X,
} from "@phosphor-icons/react";
import { useEffect, useRef, useState } from "react";
import type { CardView, GameView, PublicPlayer, RoomView, Team } from "@/lib/types";
import { KindIcon, TEAM_LABEL } from "./client";
import { ErrorLine, Person, ScreenToggle, TeamIcon, useAct } from "./Lobby";
import type { Act } from "./Room";

const otherTeam = (t: Team): Team => (t === "sun" ? "tide" : "sun");

export default function Game({ view, act, now }: { view: RoomView; act: Act; now: () => number }) {
  const g = view.game!;
  const me = view.me;
  const isScreen = !!me?.screen;
  const myTurnToGuess = !!me && g.phase === "guess" && me.team === g.turn && me.role === "crew";
  const isCaptain = !!me && !!me.team && me.role === "captain";
  const [selected, setSelected] = useState<number | null>(null);
  const guess = useAct(act);

  // Drop a pending pick if the board moved on under us.
  useEffect(() => {
    if (selected !== null && (!myTurnToGuess || g.cards[selected]?.revealed)) setSelected(null);
  }, [selected, myTurnToGuess, g.cards]);

  return (
    <div className="game-grid">
      <div>
        <StatusBar g={g} now={now} />
        <HintBar g={g} />
        <div className={`board${isCaptain && g.phase !== "over" ? " captain" : ""}`} role="grid" aria-label="Word board">
          {g.cards.map((c, i) => (
            <Card
              key={i}
              card={c}
              over={g.phase === "over"}
              captainView={isCaptain}
              selected={selected === i}
              onPick={myTurnToGuess && !c.revealed ? () => setSelected(i) : undefined}
            />
          ))}
        </div>
        {isScreen && g.phase === "over" && g.winner && (
          <div className={`winner ${g.winner}`} style={{ marginTop: 14 }}>
            <h2>
              <Trophy weight="fill" style={{ verticalAlign: "-4px" }} /> {TEAM_LABEL[g.winner]} wins!
            </h2>
            <p className="muted" style={{ margin: 0 }}>
              {g.winReason === "trap"
                ? `${TEAM_LABEL[otherTeam(g.winner)]} uncovered the trap.`
                : `${TEAM_LABEL[g.winner]} found all their words.`}{" "}
              Sun {view.wins.sun} · Tide {view.wins.tide} this session.
            </p>
          </div>
        )}
        {!isScreen && (
          <div className="action-panel">
            <ActionPanel view={view} act={act} selected={selected} setSelected={setSelected} guess={guess} />
          </div>
        )}
      </div>

      <aside className="side">
        <Rosters view={view} act={act} />
        <Log g={g} />
        {isScreen ? <ScreenToggle act={act} on /> : g.phase !== "over" && <LeaveGame act={act} />}
      </aside>
    </div>
  );
}

function StatusBar({ g, now }: { g: GameView; now: () => number }) {
  const first = g.starting;
  return (
    <div className="status">
      <div className="score">
        {[first, otherTeam(first)].map((t) => (
          <span key={t} className={`chip ${t} ${g.phase !== "over" && g.turn !== t ? "dim" : ""}`}>
            <TeamIcon team={t} size={16} /> {TEAM_LABEL[t]}: {g.remaining[t]} left
          </span>
        ))}
      </div>
      {g.phase !== "over" && (
        <div className="row">
          <span className={`turn-banner ${g.turn}`}>
            <TeamIcon team={g.turn} />
            {g.phase === "hint" ? `${TEAM_LABEL[g.turn]} captain is thinking…` : `${TEAM_LABEL[g.turn]} is guessing`}
          </span>
          <Countdown endsAt={g.turnEndsAt} now={now} />
        </div>
      )}
    </div>
  );
}

function Countdown({ endsAt, now }: { endsAt: number | null; now: () => number }) {
  const [, force] = useState(0);
  useEffect(() => {
    if (!endsAt) return;
    const id = setInterval(() => force((n) => n + 1), 250);
    return () => clearInterval(id);
  }, [endsAt]);
  if (!endsAt) return null;
  const secs = Math.max(0, Math.ceil((endsAt - now()) / 1000));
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
      <span className="muted">Hint</span>
      <span className="word">{g.hint.word}</span>
      <span className="num">{n}</span>
      <span className="muted">
        {g.guessesLeft === null ? "Guess as many as you like" : `${g.guessesLeft} guess${g.guessesLeft === 1 ? "" : "es"} left`}
      </span>
    </div>
  );
}

function Card({
  card,
  over,
  captainView,
  selected,
  onPick,
}: {
  card: CardView;
  over: boolean;
  captainView: boolean;
  selected: boolean;
  onPick?: () => void;
}) {
  let cls = "card";
  if (card.revealed && card.kind) cls += ` up up-${card.kind}`;
  else if (card.kind && (captainView || over)) cls += ` key-${card.kind}${over ? " over-unrevealed" : ""}`;
  if (selected) cls += " selected";
  // Shrink long words so they never break mid-word.
  const longest = Math.max(...card.word.split(" ").map((w) => w.length));
  if (longest >= 11) cls += " xlong";
  else if (longest >= 8) cls += " long";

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
    </>
  );

  if (onPick) {
    return (
      <button className={cls} onClick={onPick} aria-pressed={selected}>
        {inner}
      </button>
    );
  }
  return <div className={cls}>{inner}</div>;
}

function ActionPanel({
  view,
  act,
  selected,
  setSelected,
  guess,
}: {
  view: RoomView;
  act: Act;
  selected: number | null;
  setSelected: (i: number | null) => void;
  guess: ReturnType<typeof useAct>;
}) {
  const g = view.game!;
  const me = view.me!;
  const captainName = (t: Team) =>
    view.players.find((p) => p.team === t && p.role === "captain" && !p.screen)?.name ?? "the captain";

  if (g.phase === "over") return <GameOver view={view} act={act} />;

  if (!me.team) {
    return <div className="confirm-strip muted">You&apos;re watching. Join a team on the right to play.</div>;
  }

  const myTurn = me.team === g.turn;

  if (g.phase === "hint") {
    if (myTurn && me.role === "captain") return <HintForm act={act} />;
    return (
      <div className="confirm-strip muted">
        {myTurn
          ? `Waiting for ${captainName(g.turn)} to give your team a hint.`
          : `${TEAM_LABEL[g.turn]}'s turn. ${captainName(g.turn)} is choosing a hint.`}
      </div>
    );
  }

  // Guess phase
  if (!myTurn || me.role !== "crew") {
    return (
      <div className="confirm-strip muted">
        {myTurn ? "Your crew is guessing. No helping!" : `${TEAM_LABEL[g.turn]} is guessing.`}
      </div>
    );
  }

  if (selected !== null) {
    const word = g.cards[selected].word;
    return (
      <div>
        <div className="confirm-strip">
          <strong style={{ fontSize: 18 }}>Guess {word}?</strong>
          <button
            className="btn primary"
            disabled={guess.busy}
            onClick={async () => {
              await guess.run({ type: "guess", index: selected });
              setSelected(null);
            }}
          >
            <Check weight="bold" /> Yes, guess {word}
          </button>
          <button className="btn" onClick={() => setSelected(null)} disabled={guess.busy}>
            <X weight="bold" /> Pick a different word
          </button>
        </div>
        <ErrorLine text={guess.error} />
      </div>
    );
  }

  return (
    <div>
      <div className="confirm-strip" style={{ justifyContent: "space-between" }}>
        <span>Tap the word you think your captain means. Talk it over with your crew first.</span>
        {g.guessedThisTurn > 0 && (
          <span style={{ textAlign: "right" }}>
            <button className="btn" onClick={() => guess.run({ type: "pass" })} disabled={guess.busy}>
              <HandPalm weight="bold" /> We&apos;re done guessing
            </button>
            <div className="hint-text">Hands the turn to {TEAM_LABEL[otherTeam(g.turn)]}.</div>
          </span>
        )}
      </div>
      <ErrorLine text={guess.error} />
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
          <span>Your hint (one word)</span>
          <input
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
          <select className="input" value={count} onChange={(e) => setCount(e.target.value)}>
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
          <PaperPlaneTilt weight="fill" /> Give hint
        </button>
      </div>
      <div className="hint-text">Your crew sees it right away. Their guesses are up to them, so keep a straight face.</div>
      <ErrorLine text={h.error} />
    </form>
  );
}

function GameOver({ view, act }: { view: RoomView; act: Act }) {
  const g = view.game!;
  const r = useAct(act);
  const w = g.winner!;
  return (
    <div className={`winner ${w}`}>
      <h2>
        <Trophy weight="fill" style={{ verticalAlign: "-4px" }} /> {TEAM_LABEL[w]} wins!
      </h2>
      <p className="muted" style={{ marginTop: 0 }}>
        {g.winReason === "trap"
          ? `${TEAM_LABEL[otherTeam(w)]} uncovered the trap.`
          : `${TEAM_LABEL[w]} found all their words.`}{" "}
        Sun {view.wins.sun} · Tide {view.wins.tide} this session.
      </p>
      <div className="row" style={{ justifyContent: "center" }}>
        <button className="btn primary" disabled={r.busy} onClick={() => r.run({ type: "rematch", rotateCaptains: false })}>
          <ArrowCounterClockwise weight="bold" /> Play again, same teams
        </button>
        <button className="btn" disabled={r.busy} onClick={() => r.run({ type: "rematch", rotateCaptains: true })}>
          <Swap weight="bold" /> Play again with new captains
        </button>
        <button className="btn" disabled={r.busy} onClick={() => r.run({ type: "lobby" })}>
          <SignOut weight="bold" /> Back to the lobby
        </button>
      </div>
      <div className="hint-text">The lobby is where you can change teams, words or the timer.</div>
      <ErrorLine text={r.error} />
    </div>
  );
}

function Rosters({ view, act }: { view: RoomView; act: Act }) {
  const me = view.me;
  const g = view.game!;
  const j = useAct(act);
  const canJoin = !!me && !me.screen && !(me.team && me.role === "captain") && g.phase !== "over";
  return (
    <div className="panel">
      {(["sun", "tide"] as Team[]).map((t) => {
        const members = view.players.filter((p) => !p.screen && p.team === t);
        const cap = members.find((p) => p.role === "captain");
        return (
          <div key={t} className={`roster-team ${t}`}>
            <h4>
              <TeamIcon team={t} size={18} /> {TEAM_LABEL[t]}
            </h4>
            {cap && <Person p={cap} me={me} captain />}
            {members
              .filter((p) => p.role === "crew")
              .map((p: PublicPlayer) => (
                <Person key={p.id} p={p} me={me} />
              ))}
            {canJoin && me!.team !== t && (
              <button
                className="btn small"
                style={{ marginTop: 4 }}
                disabled={j.busy}
                onClick={() =>
                  j.run({ type: "setTeam", team: t, role: !cap ? "captain" : "crew" })
                }
              >
                {cap ? <UserPlus weight="bold" /> : <Crown weight="fill" />}{" "}
                {cap ? `Join ${TEAM_LABEL[t]}'s crew` : `Be ${TEAM_LABEL[t]}'s captain`}
              </button>
            )}
          </div>
        );
      })}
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
        <button
          className="btn small"
          style={{ background: "var(--danger)", borderColor: "var(--danger)", color: "#2b0505" }}
          disabled={r.busy}
          onClick={() => r.run({ type: "lobby" })}
        >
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
