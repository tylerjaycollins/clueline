"use client";
import { ArrowRight, Check, Copy, Crown, DeviceMobile, Eye, GearSix, House, Monitor, Notepad, WarningCircle, X } from "@phosphor-icons/react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Action, RoomView } from "@/lib/types";
import {
  clearSession,
  ColorsContext,
  COLOR_LABELS,
  loadNotes,
  loadSession,
  postJSON,
  rememberName,
  saveNotes,
  saveSession,
  type Session,
} from "./client";
import Game from "./Game";
import Lobby, { SettingsPanel } from "./Lobby";

const POLL_MS = 1000;
/** Every this many polls, a screen checks in so others see it as connected. */
const CHECK_IN_EVERY = 10;

export type Act = (action: Action) => Promise<string | null>;

export default function Room({ code }: { code: string }) {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [view, setView] = useState<RoomView | null>(null);
  const [missing, setMissing] = useState(false);
  const [offline, setOffline] = useState(false);
  const [removed, setRemoved] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const pollCount = useRef(0);
  // Pass-the-device play: which of this device's seats is showing (null = the device's own player),
  // and a seat waiting for the device to be handed over.
  const seatRef = useRef<string | null>(null);
  const [handoff, setHandoff] = useState<string | null>(null);
  const versionRef = useRef<number | null>(null);
  const offsetRef = useRef(0);
  // Which seat the current polling loop belongs to; replies for an older seat are ignored.
  const sessionRef = useRef<Session | null | undefined>(undefined);

  useEffect(() => setSession(loadSession(code)), [code]);

  const apply = useCallback((v: RoomView) => {
    offsetRef.current = v.serverNow - Date.now();
    versionRef.current = v.version;
    setView(v);
  }, []);

  const poll = useCallback(async () => {
    if (!session) return; // the join form doesn't need the room
    const seat = seatRef.current;
    const q = new URLSearchParams({ pid: seat ?? session.playerId, s: session.secret });
    if (versionRef.current !== null) q.set("v", String(versionRef.current));
    if (pollCount.current++ % CHECK_IN_EVERY === 0) q.set("seen", "1");
    try {
      const res = await fetch(`/api/rooms/${code}?${q}`, { cache: "no-store" });
      if (sessionRef.current !== session) return; // we joined or left while this was in flight
      if (res.status === 404) return setMissing(true);
      const data = await res.json();
      // Ignore a reply for a seat the device has since switched away from (it may show a key).
      if (sessionRef.current !== session || seatRef.current !== seat) return;
      setOffline(false);
      if (data.same) offsetRef.current = data.serverNow - Date.now();
      else if (data.view) apply(data.view);
    } catch {
      setOffline(true);
    }
  }, [code, session, apply]);

  useEffect(() => {
    sessionRef.current = session;
    versionRef.current = null; // fetch a full view whenever who-we-are changes
    pollCount.current = 0; // and check in right away
    setView(null);
    if (session === null) {
      // On the join form: check once that the room exists, so a dead link says so up front.
      fetch(`/api/rooms/${code}`, { cache: "no-store" })
        .then((res) => res.status === 404 && setMissing(true))
        .catch(() => {});
      return;
    }
    if (!session) return;
    let stop = false;
    let timer: ReturnType<typeof setTimeout>;
    const loop = async () => {
      if (!document.hidden) await poll();
      if (!stop) timer = setTimeout(loop, POLL_MS);
    };
    loop();
    const wake = () => !document.hidden && poll();
    document.addEventListener("visibilitychange", wake);
    return () => {
      stop = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", wake);
    };
  }, [session, poll, code]);

  const showSeat = useCallback(
    (id: string | null) => {
      seatRef.current = id;
      versionRef.current = null; // fetch that seat's own view
      setHandoff(null);
      poll();
    },
    [poll],
  );

  // Pick which seat this device shows: the one whose turn it is, else a guesser (never a Clue
  // Giver's key by default). Switching mid-game waits on a hand-off screen.
  useEffect(() => {
    if (!session || !view?.me) return;
    const owner = session.playerId;
    const mine = view.players.filter((p) => p.id === owner || p.ownerId === owner);
    const active = seatRef.current ?? owner;
    const g = view.game;
    let want = owner;
    if (mine.length > 1 && g && g.phase !== "over") {
      const role = g.phase === "hint" ? "captain" : "crew";
      const cur = mine.find((p) => p.id === active);
      want = (
        mine.find((p) => p.team === g.turn && p.role === role) ??
        (cur?.role === "crew" ? cur : undefined) ??
        mine.find((p) => p.id === owner && p.role !== "captain") ??
        mine.find((p) => p.role === "crew") ??
        mine.find((p) => p.id === owner)!
      ).id;
    }
    if (want === active) return setHandoff(null);
    if (!g || g.phase === "over") return showSeat(want === owner ? null : want);
    setHandoff(want);
  }, [session, view, showSeat]);

  // If our saved seat no longer exists (room was recreated), drop it and show the join form.
  useEffect(() => {
    if (session && view && !view.me && seatRef.current) return showSeat(null); // an extra seat was removed
    if (session && view && !view.me) {
      setRemoved(true);
      clearSession(code);
      setSession(null);
    }
  }, [session, view, code, showSeat]);

  const act: Act = useCallback(
    async (action) => {
      if (!session) return "Join the room first.";
      try {
        const seat = seatRef.current;
        const data = await postJSON<{ view: RoomView }>(`/api/rooms/${code}/action`, {
          pid: seat ?? session.playerId,
          s: session.secret,
          action,
        });
        if (seatRef.current === seat) apply(data.view);
        return null;
      } catch (err) {
        return (err as Error).message;
      }
    },
    [code, session, apply],
  );

  if (missing) {
    return (
      <main className="narrow">
        <div className="panel stack">
          <h2>Room {code} isn&apos;t open</h2>
          <p className="muted">It may have closed (rooms close a day after the last move), or the code was mistyped.</p>
          <Link className="btn primary" href="/">
            <House weight="bold" /> Back to the home page
          </Link>
        </div>
      </main>
    );
  }

  if (session === null) {
    return (
      <JoinHere
        code={code}
        removed={removed}
        onJoined={(s) => {
          setRemoved(false);
          setSession(s);
        }}
      />
    );
  }

  if (!view) {
    return (
      <main className="narrow">
        <p className="muted">Loading room {code}…</p>
      </main>
    );
  }

  const isScreen = !!view.me?.screen;
  const now = () => Date.now() + offsetRef.current;

  const person = view.me?.ownerId ?? view.me?.id;
  const amHead = !!person && (person === view.hostId || view.coHeads.includes(person));
  const handoffSeat = handoff ? view.players.find((p) => p.id === handoff) : null;

  return (
    <ColorsContext.Provider value={view.settings.colors}>
    <main className={`wrap colors-${view.settings.colors} ${isScreen ? "tv" : ""}`}>
      <TopBar view={view} onSettings={amHead ? () => setSettingsOpen(true) : undefined} />
      {offline && (
        <div className="error" style={{ marginBottom: 12 }}>
          <WarningCircle size={18} /> Lost connection. Trying again…
        </div>
      )}
      {handoffSeat?.team ? (
        <Handoff
          who={`${COLOR_LABELS[view.settings.colors][handoffSeat.team]} ${handoffSeat.role === "captain" ? "Clue Giver" : "guessers"}`}
          giver={handoffSeat.role === "captain"}
          onReady={() => showSeat(handoffSeat.id === session?.playerId ? null : handoffSeat.id)}
        />
      ) : view.game ? (
        <Game view={view} act={act} now={now} />
      ) : (
        <Lobby view={view} act={act} openSettings={() => setSettingsOpen(true)} />
      )}
      {amHead && settingsOpen && (
        <SettingsDialog onClose={() => setSettingsOpen(false)}>
          <SettingsPanel view={view} act={act} />
        </SettingsDialog>
      )}
      {!isScreen && <Notes code={code} />}
    </main>
    </ColorsContext.Provider>
  );
}

function TopBar({ view, onSettings }: { view: RoomView; onSettings?: () => void }) {
  const [copied, setCopied] = useState(false);
  const [host, setHost] = useState("");
  useEffect(() => setHost(window.location.host), []);

  async function copy() {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/${view.code}`);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {}
  }

  if (view.me?.screen) {
    return (
      <div className="topbar">
        <span className="brand" style={{ fontSize: 26 }}>Clueline</span>
        <div className="tv-invite">
          Join at <span style={{ color: "var(--text)" }}>{host}</span> with code <strong>{view.code}</strong>
        </div>
      </div>
    );
  }

  return (
    <div className="topbar">
      <Link href="/" className="brand" style={{ fontSize: 24, color: "var(--text)", textDecoration: "none" }}>
        Clueline
      </Link>
      <div className="roomcode">
        <span className="muted">Room</span>
        <span className="code">{view.code}</span>
        <button className="btn small" onClick={copy}>
          {copied ? <Check weight="bold" /> : <Copy weight="bold" />} {copied ? "Copied" : "Invite link"}
        </button>
        {onSettings && (
          <button className="btn small icon" onClick={onSettings} aria-label="Room settings" title="Room settings">
            <GearSix size={20} weight="bold" />
          </button>
        )}
      </div>
    </div>
  );
}

function JoinHere({ code, removed, onJoined }: { code: string; removed: boolean; onJoined: (s: Session) => void }) {
  const [name, setName] = useState("");
  const [screen, setScreen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => setName(rememberName()), []);

  async function join(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const j = await postJSON<{ playerId: string; secret: string }>(`/api/rooms/${code}/join`, { name, screen });
      if (!screen) rememberName(name.trim());
      const s = { playerId: j.playerId, secret: j.secret };
      saveSession(code, s);
      onJoined(s);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <main className="narrow">
      <form className="panel" onSubmit={join}>
        {removed && (
          <p className="error" style={{ marginTop: 0 }}>
            <WarningCircle size={18} /> You&apos;re no longer in this room. You can join again below.
          </p>
        )}
        <h2>
          Join room <span style={{ letterSpacing: "0.15em" }}>{code}</span>
        </h2>
        {!screen && (
          <label className="field">
            <span>Your name</span>
            <input id="join-name" className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={20} autoFocus />
            <div className="hint-text">Got disconnected? Type the same name to get your seat back.</div>
          </label>
        )}
        <label className="check" style={{ marginBottom: 16 }}>
          <input type="checkbox" checked={screen} onChange={(e) => setScreen(e.target.checked)} />
          <span>
            <Monitor size={16} style={{ verticalAlign: "-2px" }} /> This device is the TV screen
            <div className="hint-text">Shows the board big for the whole room. It never shows the secret colors.</div>
          </span>
        </label>
        <button className="btn primary big full" disabled={busy || (!screen && !name.trim())}>
          <ArrowRight weight="bold" /> {busy ? "Joining…" : screen ? "Show the board here" : "Join the game"}
        </button>
        {error && (
          <div className="error">
            <WarningCircle size={18} /> {error}
          </div>
        )}
      </form>
    </main>
  );
}

/** The room head's settings, in a native dialog over the page. */
function SettingsDialog({ onClose, children }: { onClose: () => void; children: React.ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog ref={ref} className="sheet" onClose={onClose} onClick={(e) => e.target === ref.current && ref.current.close()}>
      <div className="sheet-head">
        <h2>
          <Crown size={20} weight="fill" style={{ verticalAlign: "-3px", color: "var(--gold)" }} /> Room settings
        </h2>
        <button className="btn small icon" onClick={() => ref.current?.close()} aria-label="Close settings">
          <X size={18} weight="bold" />
        </button>
      </div>
      <p className="hint-text" style={{ marginTop: -4 }}>Only the room head and co-heads can change these. They apply for everyone right away.</p>
      {children}
    </dialog>
  );
}

/** A private notepad that stays on this device for this room. */
function Notes({ code }: { code: string }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  useEffect(() => setText(loadNotes(code)), [code]);
  return (
    <>
      {open && (
        <div className="notes" role="dialog" aria-label="My notes">
          <div className="sheet-head">
            <strong>
              <Notepad size={18} weight="fill" style={{ verticalAlign: "-3px" }} /> My notes
            </strong>
            <button className="btn small icon" onClick={() => setOpen(false)} aria-label="Close notes">
              <X size={16} weight="bold" />
            </button>
          </div>
          <textarea
            id="my-notes"
            className="input"
            rows={6}
            value={text}
            placeholder="Only you can see these. They stay on this device for later rounds."
            onChange={(e) => {
              setText(e.target.value);
              saveNotes(code, e.target.value);
            }}
          />
        </div>
      )}
      <button className="notes-fab" onClick={() => setOpen(!open)} aria-label={open ? "Close my notes" : "Open my notes"} aria-expanded={open}>
        <Notepad size={24} weight="fill" />
        {text.trim() && !open && <span className="dot-badge" />}
      </button>
    </>
  );
}

/** Pass-the-device: covers the screen until the next role has the device in hand. */
function Handoff({ who, giver, onReady }: { who: string; giver: boolean; onReady: () => void }) {
  return (
    <div className="handoff panel" role="dialog" aria-label={`Hand the device to the ${who}`}>
      <DeviceMobile size={48} weight="duotone" />
      <h2>It&apos;s time for the {who}</h2>
      <p className="muted">
        Hand this device to the {who}.{giver && " Everyone else, look away: the next screen shows the secret colors."}
      </p>
      <button className="btn primary big" onClick={onReady}>
        <Eye weight="bold" /> Ready, show the screen
      </button>
    </div>
  );
}
