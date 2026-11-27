"use client";
import { ArrowRight, Check, Copy, House, Monitor, WarningCircle } from "@phosphor-icons/react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Action, RoomView } from "@/lib/types";
import { clearSession, loadSession, postJSON, rememberName, saveSession, type Session } from "./client";
import Game from "./Game";
import Lobby from "./Lobby";

const POLL_MS = 1000;

export type Act = (action: Action) => Promise<string | null>;

export default function Room({ code }: { code: string }) {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [view, setView] = useState<RoomView | null>(null);
  const [missing, setMissing] = useState(false);
  const [offline, setOffline] = useState(false);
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
    const q = new URLSearchParams({ pid: session.playerId, s: session.secret });
    if (versionRef.current !== null) q.set("v", String(versionRef.current));
    try {
      const res = await fetch(`/api/rooms/${code}?${q}`, { cache: "no-store" });
      if (sessionRef.current !== session) return; // we joined or left while this was in flight
      if (res.status === 404) return setMissing(true);
      const data = await res.json();
      if (sessionRef.current !== session) return;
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

  // If our saved seat no longer exists (room was recreated), drop it and show the join form.
  useEffect(() => {
    if (session && view && !view.me) {
      clearSession(code);
      setSession(null);
    }
  }, [session, view, code]);

  const act: Act = useCallback(
    async (action) => {
      if (!session) return "Join the room first.";
      try {
        const data = await postJSON<{ view: RoomView }>(`/api/rooms/${code}/action`, {
          pid: session.playerId,
          s: session.secret,
          action,
        });
        apply(data.view);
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
    return <JoinHere code={code} onJoined={setSession} />;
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

  return (
    <main className={`wrap ${isScreen ? "tv" : ""}`}>
      <TopBar view={view} />
      {offline && (
        <div className="error" style={{ marginBottom: 12 }}>
          <WarningCircle size={18} /> Lost connection. Trying again…
        </div>
      )}
      {view.game ? <Game view={view} act={act} now={now} /> : <Lobby view={view} act={act} />}
    </main>
  );
}

function TopBar({ view }: { view: RoomView }) {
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
          {copied ? <Check weight="bold" /> : <Copy weight="bold" />} {copied ? "Link copied" : "Copy invite link"}
        </button>
      </div>
    </div>
  );
}

function JoinHere({ code, onJoined }: { code: string; onJoined: (s: Session) => void }) {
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
        <h2>
          Join room <span style={{ letterSpacing: "0.15em" }}>{code}</span>
        </h2>
        {!screen && (
          <label className="field">
            <span>Your name</span>
            <input className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={20} autoFocus />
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
