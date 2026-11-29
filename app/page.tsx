"use client";
import { ArrowLeft, ArrowRight, Circle, Plus, SignIn, Triangle, Trophy, WarningCircle } from "@phosphor-icons/react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { postJSON, rememberName, saveSession } from "@/components/client";

type Joined = { code: string; playerId: string; secret: string };

export default function Home() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState<"join" | "create" | null>(null);
  const [joinError, setJoinError] = useState("");
  const [createError, setCreateError] = useState("");

  const [family, setFamily] = useState<{ name: string } | null>(null);

  useEffect(() => {
    setName(rememberName());
    // Signed in to collinsgames.com on this device? Their wins go on the family board.
    fetch("/api/account", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => {
        if (!d.account) return;
        setFamily(d.account);
        setName((n) => n || d.account.name);
      })
      .catch(() => {});
  }, []);

  function enter(j: Joined) {
    rememberName(name.trim());
    saveSession(j.code, { playerId: j.playerId, secret: j.secret });
    router.push(`/${j.code}`);
  }

  async function join(e: React.FormEvent) {
    e.preventDefault();
    setJoinError("");
    setBusy("join");
    try {
      enter(await postJSON<Joined>(`/api/rooms/${code}/join`, { name }));
    } catch (err) {
      setJoinError((err as Error).message);
      setBusy(null);
    }
  }

  async function create() {
    setCreateError("");
    setBusy("create");
    try {
      // A typed code is used for the new room; otherwise the server picks one.
      enter(await postJSON<Joined>("/api/rooms", { name, code: code.length === 4 ? code : "" }));
    } catch (err) {
      setCreateError((err as Error).message);
      setBusy(null);
    }
  }

  return (
    <main className="narrow">
      <a className="home-link" href="https://collinsgames.com">
        <ArrowLeft size={16} weight="bold" /> All Collins Games
      </a>
      <div className="hero">
        <h1 className="brand">
          <Circle weight="fill" style={{ color: "#e5484d" }} size={36} />
          Codeword
          <Triangle weight="fill" style={{ color: "#3b74f0" }} size={36} />
        </h1>
        <p>One-word clues. Two teams. Don&apos;t touch the trap.</p>
      </div>

      <form className="panel" onSubmit={join}>
        <label className="field">
          <span>Your name</span>
          <input
            className="input"
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={20}
            placeholder="What should we call you?"
            autoComplete="nickname"
          />
          {family ? (
            <div className="hint-text family-note">
              <Trophy size={16} weight="fill" /> Signed in as {family.name}. Your wins go on the family board.
            </div>
          ) : (
            <div className="hint-text family-note">
              Family?{" "}
              <a href="https://collinsgames.com/sign-in?next=https%3A%2F%2Fcode.collinsgames.com">
                <SignIn size={14} /> Sign in at Collins Games
              </a>{" "}
              so your wins count.
            </div>
          )}
        </label>
        <label className="field">
          <span>Room code</span>
          <input
            className="input code-input"
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z]/g, "").slice(0, 4))}
            placeholder="ABCD"
            inputMode="text"
            autoCapitalize="characters"
            autoComplete="off"
          />
          <div className="hint-text">The 4 letters on the host&apos;s screen. Starting a room? Type your own 4 letters here, or leave it blank.</div>
        </label>
        <button className="btn primary big full" disabled={code.length !== 4 || !name.trim() || !!busy}>
          <ArrowRight weight="bold" /> {busy === "join" ? "Joining…" : "Join the game"}
        </button>
        {joinError && (
          <div className="error">
            <WarningCircle size={18} /> {joinError}
          </div>
        )}

        <div className="divider">or</div>

        <button type="button" className="btn big full" onClick={create} disabled={!name.trim() || !!busy}>
          <Plus weight="bold" /> {busy === "create" ? "Making a room…" : code.length === 4 ? `Start a new room called ${code}` : "Start a new room"}
        </button>
        <div className="hint-text" style={{ textAlign: "center" }}>
          {code.length === 4 ? "Everyone joins with your code." : "You'll get a code to share with everyone else."}
        </div>
        {createError && (
          <div className="error">
            <WarningCircle size={18} /> {createError}
          </div>
        )}
      </form>

      <details className="howto panel" style={{ marginTop: 16 }}>
        <summary>How to play</summary>
        <ol>
          <li>Split into two teams, Red and Blue. Each team picks one Clue Giver.</li>
          <li>25 words are dealt. Only the Clue Givers can see which words belong to which team.</li>
          <li>On your turn, your Clue Giver gives a one-word clue and a number, like &quot;OCEAN 2&quot;.</li>
          <li>Your crew taps words to vote on them, then guesses. Keep going while you&apos;re right; you get one extra guess.</li>
          <li>Hit a blank or the other team&apos;s word and your turn ends. Hit the trap and you lose.</li>
          <li>First team to uncover all their words wins.</li>
        </ol>
        <p className="muted">
          Playing in one room? Open the room on a TV or laptop and tick &quot;This device is the TV screen&quot;.
        </p>
      </details>
    </main>
  );
}
