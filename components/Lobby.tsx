"use client";
import {
  Crown,
  Monitor,
  Play,
  Shuffle,
  Sun,
  Timer,
  User,
  UserPlus,
  Waves,
  WarningCircle,
  XCircle,
} from "@phosphor-icons/react";
import { useEffect, useState } from "react";
import type { Action, PackId, PublicPlayer, RoomView, Team } from "@/lib/types";
import { WORD_PACKS, parseCustomWords } from "@/lib/words";
import { TEAM_LABEL } from "./client";
import type { Act } from "./Room";

export function useAct(act: Act) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function run(a: Action) {
    setBusy(true);
    setError((await act(a)) ?? "");
    setBusy(false);
  }
  return { run, error, busy, setError };
}

export function ErrorLine({ text }: { text: string }) {
  if (!text) return null;
  return (
    <div className="error">
      <WarningCircle size={18} /> {text}
    </div>
  );
}

export function TeamIcon({ team, size = 20 }: { team: Team; size?: number }) {
  return team === "sun" ? <Sun size={size} weight="fill" /> : <Waves size={size} weight="bold" />;
}

const TIMER_LABELS: Record<number, string> = {
  0: "No timer",
  60: "1 minute",
  90: "1½ minutes",
  120: "2 minutes",
  180: "3 minutes",
};

export default function Lobby({ view, act }: { view: RoomView; act: Act }) {
  const me = view.me;
  const teams = useAct(act);
  const start = useAct(act);
  const isScreen = !!me?.screen;
  const players = view.players.filter((p) => !p.screen);
  const unassigned = players.filter((p) => !p.team);
  const screens = view.players.filter((p) => p.screen);

  return (
    <div className="lobby-grid">
      <div className="stack">
        <div className="panel">
          <h2>Pick your team</h2>
          <div className="teams">
            {(["sun", "tide"] as Team[]).map((t) => (
              <TeamCard key={t} team={t} view={view} onPick={(a) => teams.run(a)} busy={teams.busy} />
            ))}
          </div>
          <ErrorLine text={teams.error} />

          <div className="row" style={{ marginTop: 16, justifyContent: "space-between" }}>
            <div className="muted" style={{ fontSize: 14 }}>
              {unassigned.length > 0 ? (
                <>Still choosing: {unassigned.map((p) => p.name).join(", ")}</>
              ) : (
                <>Everyone has a team.</>
              )}
              {screens.length > 0 && (
                <>
                  {" "}
                  · <Monitor size={14} style={{ verticalAlign: "-2px" }} /> {screens.length} TV screen
                  {screens.length > 1 ? "s" : ""}
                </>
              )}
            </div>
            {!isScreen && me?.team && (
              <button
                className="linkish"
                onClick={() => teams.run({ type: "setTeam", team: null, role: "crew" })}
                disabled={teams.busy}
              >
                <XCircle /> Leave my team
              </button>
            )}
          </div>
        </div>

        {!isScreen && (
          <div className="panel">
            <div className="row" style={{ justifyContent: "space-between", alignItems: "flex-start" }}>
              <div>
                <button
                  className="btn primary big"
                  disabled={view.startProblems.length > 0 || start.busy}
                  onClick={() => start.run({ type: "start" })}
                >
                  <Play weight="fill" /> Start the game
                </button>
                {view.startProblems.length > 0 ? (
                  <ul className="problems">
                    {view.startProblems.map((p) => (
                      <li key={p}>
                        <WarningCircle size={14} /> {p}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <div className="hint-text">Everyone&apos;s screen switches to the board.</div>
                )}
                <ErrorLine text={start.error} />
              </div>
              <div style={{ textAlign: "right" }}>
                <button className="btn" onClick={() => start.run({ type: "shuffleTeams" })} disabled={start.busy}>
                  <Shuffle weight="bold" /> Shuffle teams
                </button>
                <div className="hint-text">Puts everyone on random teams and picks captains.</div>
              </div>
            </div>
          </div>
        )}

        {view.wins.sun + view.wins.tide > 0 && (
          <div className="panel row">
            <strong>Games won this session:</strong>
            <span className="chip sun" style={{ padding: "4px 10px", borderRadius: 999 }}>
              Sun {view.wins.sun}
            </span>
            <span className="chip tide" style={{ padding: "4px 10px", borderRadius: 999 }}>
              Tide {view.wins.tide}
            </span>
          </div>
        )}
      </div>

      <div className="stack">
        <Settings view={view} act={act} readOnly={isScreen} />
        <ScreenToggle act={act} on={isScreen} />
      </div>
    </div>
  );
}

function TeamCard({
  team,
  view,
  onPick,
  busy,
}: {
  team: Team;
  view: RoomView;
  onPick: (a: Action) => void;
  busy: boolean;
}) {
  const me = view.me;
  const members = view.players.filter((p) => !p.screen && p.team === team);
  const captain = members.find((p) => p.role === "captain");
  const crew = members.filter((p) => p.role === "crew");
  const canAct = !!me && !me.screen;
  const amCaptain = me?.team === team && me.role === "captain";
  const amCrew = me?.team === team && me.role === "crew";

  return (
    <div className={`team-card ${team}`}>
      <h3>
        <TeamIcon team={team} size={24} /> {TEAM_LABEL[team]}
      </h3>

      <div className="slot-label">Captain (gives the hints)</div>
      {captain ? <Person p={captain} me={me} captain /> : <div className="muted">No captain yet</div>}
      {canAct && !amCaptain && (
        <button
          className={`btn small ${team}`}
          style={{ marginTop: 8 }}
          disabled={busy}
          onClick={() => onPick({ type: "setTeam", team, role: "captain" })}
        >
          <Crown weight="fill" /> {captain ? `Take over as ${TEAM_LABEL[team]} captain` : `Be ${TEAM_LABEL[team]}'s captain`}
        </button>
      )}

      <div className="slot-label">Crew (guesses the words)</div>
      {crew.length === 0 && <div className="muted">Nobody yet</div>}
      {crew.map((p) => (
        <Person key={p.id} p={p} me={me} />
      ))}
      {canAct && !amCrew && (
        <button
          className="btn small"
          style={{ marginTop: 8 }}
          disabled={busy}
          onClick={() => onPick({ type: "setTeam", team, role: "crew" })}
        >
          <UserPlus weight="bold" /> Join {TEAM_LABEL[team]}&apos;s crew
        </button>
      )}
    </div>
  );
}

export function Person({ p, me, captain }: { p: PublicPlayer; me: PublicPlayer | null; captain?: boolean }) {
  return (
    <div className="person">
      {captain ? <Crown size={18} weight="fill" /> : <User size={18} />}
      <span>{p.name}</span>
      {me?.id === p.id && <span className="you">you</span>}
    </div>
  );
}

function Settings({ view, act, readOnly }: { view: RoomView; act: Act; readOnly: boolean }) {
  const s = view.settings;
  const settings = useAct(act);
  const [draft, setDraft] = useState(s.customWords.join("\n"));
  const [saved, setSaved] = useState(false);

  // Keep the box in step when someone else saves a list.
  useEffect(() => setDraft(s.customWords.join("\n")), [s.customWords]);

  const draftWords = parseCustomWords(draft);
  const changed = draftWords.join("\n") !== s.customWords.join("\n");

  async function saveWords() {
    await settings.run({ type: "settings", customWords: draftWords });
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  }

  return (
    <div className="panel">
      <h2>Game settings</h2>
      <p className="hint-text" style={{ marginTop: -6 }}>
        Anyone in the room can change these between games.
      </p>

      <div className="slot-label">Word list</div>
      <div className="packs">
        {(Object.keys(WORD_PACKS) as Exclude<PackId, "custom">[]).map((id) => (
          <label key={id} className={`pack ${s.pack === id ? "on" : ""}`}>
            <input
              type="radio"
              name="pack"
              checked={s.pack === id}
              disabled={readOnly || settings.busy}
              onChange={() => settings.run({ type: "settings", pack: id })}
            />
            <span>
              <strong>{WORD_PACKS[id].label}</strong>
              <div className="hint-text" style={{ marginTop: 0 }}>
                {WORD_PACKS[id].blurb}
              </div>
            </span>
          </label>
        ))}
        <label className={`pack ${s.pack === "custom" ? "on" : ""}`}>
          <input
            type="radio"
            name="pack"
            checked={s.pack === "custom"}
            disabled={readOnly || settings.busy}
            onChange={() => settings.run({ type: "settings", pack: "custom" })}
          />
          <span>
            <strong>Our own words</strong>
            <div className="hint-text" style={{ marginTop: 0 }}>
              Type at least 25 words: inside jokes, a sermon series, names from your group.
            </div>
          </span>
        </label>
      </div>

      {s.pack === "custom" && (
        <div style={{ marginTop: 12 }}>
          <textarea
            className="input"
            rows={7}
            value={draft}
            readOnly={readOnly}
            onChange={(e) => setDraft(e.target.value)}
            placeholder={"One word per line, or separated by commas\nPANCAKE\nCAMP\nPASTOR…"}
          />
          <div className="row" style={{ justifyContent: "space-between", marginTop: 8 }}>
            <span className={draftWords.length >= 25 ? "ok" : "muted"} style={{ fontSize: 14 }}>
              {draftWords.length} word{draftWords.length === 1 ? "" : "s"}
              {draftWords.length < 25 && ` · ${25 - draftWords.length} more needed`}
            </span>
            {!readOnly && (
              <span className="row">
                {saved && !changed && <span className="ok">Saved</span>}
                <button className="btn small primary" disabled={!changed || settings.busy} onClick={saveWords}>
                  Save these words
                </button>
              </span>
            )}
          </div>
        </div>
      )}

      <div className="slot-label" style={{ marginTop: 18 }}>
        <Timer size={14} style={{ verticalAlign: "-2px" }} /> Turn timer
      </div>
      <select
        className="input"
        value={s.timer}
        disabled={readOnly || settings.busy}
        onChange={(e) => settings.run({ type: "settings", timer: Number(e.target.value) })}
      >
        {Object.entries(TIMER_LABELS).map(([v, label]) => (
          <option key={v} value={v}>
            {label}
          </option>
        ))}
      </select>
      <div className="hint-text">
        {s.timer
          ? "Captains get this long to give a hint, and crews get this long to guess. When time runs out, the turn passes."
          : "Take as long as you like."}
      </div>
      <ErrorLine text={settings.error} />
    </div>
  );
}

export function ScreenToggle({ act, on }: { act: Act; on: boolean }) {
  const t = useAct(act);
  return (
    <div className="panel">
      <label className="check">
        <input
          type="checkbox"
          checked={on}
          disabled={t.busy}
          onChange={(e) => t.run({ type: "setScreen", screen: e.target.checked })}
        />
        <span>
          <Monitor size={16} style={{ verticalAlign: "-2px" }} /> This device is the TV screen
          <div className="hint-text">
            {on
              ? "Untick to take this device back to playing; you'll pick a team again."
              : "Takes this device off the teams and shows the board big for the room. Use it on a TV or laptop everyone can see."}
          </div>
        </span>
      </label>
      <ErrorLine text={t.error} />
    </div>
  );
}
