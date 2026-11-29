"use client";
import {
  ArrowUUpLeft,
  DeviceMobile,
  ChatCircleText,
  FloppyDisk,
  GridFour,
  Rows,
  Crown,
  GearSix,
  Monitor,
  Play,
  Shuffle,
  Timer,
  User,
  UserPlus,
  WarningCircle,
  X,
  XCircle,
  Trophy,
} from "@phosphor-icons/react";
import { useEffect, useState } from "react";
import type { Action, PackId, PublicPlayer, RoomView, Team } from "@/lib/types";
import { WORD_PACKS, parseCustomWords } from "@/lib/words";
import { KindIcon, useLabels } from "./client";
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
  return <KindIcon kind={team} size={size} />;
}

const TIMER_LABELS: Record<number, string> = {
  0: "No timer",
  60: "1 minute",
  90: "1½ minutes",
  120: "2 minutes",
  180: "3 minutes",
};

export default function Lobby({ view, act, openSettings }: { view: RoomView; act: Act; openSettings: () => void }) {
  const me = view.me;
  const L = useLabels();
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
              <TeamCard key={t} team={t} view={view} act={act} onPick={(a) => teams.run(a)} busy={teams.busy} />
            ))}
          </div>
          <ErrorLine text={teams.error} />

          {unassigned.length > 0 && (
            <div style={{ marginTop: 14 }}>
              <div className="slot-label">Still choosing</div>
              {unassigned.map((p) => (
                <Person key={p.id} p={p} view={view} act={act} />
              ))}
            </div>
          )}

          <div className="row" style={{ marginTop: 12, justifyContent: "space-between" }}>
            <div className="muted" style={{ fontSize: 14 }}>
              {unassigned.length === 0 && <>Everyone has a team.</>}
              {screens.length > 0 && (
                <>
                  {" "}
                  <Monitor size={14} style={{ verticalAlign: "-2px" }} /> {screens.length} TV screen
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
                <div className="hint-text">Puts everyone on random teams and picks Clue Givers.</div>
              </div>
            </div>
          </div>
        )}

        {view.wins.sun + view.wins.tide > 0 && (
          <div className="panel row">
            <strong>Games won this session:</strong>
            <span className="chip sun">
              {L.sun} {view.wins.sun}
            </span>
            <span className="chip tide">
              {L.tide} {view.wins.tide}
            </span>
          </div>
        )}
      </div>

      <div className="stack">
        <SettingsSummary view={view} openSettings={openSettings} />
        {!isScreen && me && <MultiRole view={view} act={act} />}
        <ScreenToggle act={act} on={isScreen} />
      </div>
    </div>
  );
}

function SettingsSummary({ view, openSettings }: { view: RoomView; openSettings: () => void }) {
  const s = view.settings;
  const person = view.me?.ownerId ?? view.me?.id;
  const amHost = !!person && (person === view.hostId || view.coHeads.includes(person));
  const host = view.players.find((p) => p.id === view.hostId);
  const pack = s.pack === "custom" ? `Our own words (${s.customWords.length})` : WORD_PACKS[s.pack].label;
  return (
    <div className="panel">
      <h2>Game settings</h2>
      <dl className="summary">
        <dt>Word list</dt>
        <dd>{pack}</dd>
        <dt>Timer</dt>
        <dd>{TIMER_LABELS[s.timer] ?? `${s.timer} seconds`}</dd>
        <dt>Team colors</dt>
        <dd>{s.colors === "redblue" ? "Red & Blue" : "Sun & Tide"}</dd>
        <dt>Board</dt>
        <dd>{s.layout === "flow" ? "Packed rows" : "Grid"}</dd>
      </dl>
      {amHost ? (
        <button className="btn" onClick={openSettings}>
          <GearSix weight="bold" /> Change settings
        </button>
      ) : (
        <div className="hint-text">
          <Crown size={14} weight="fill" style={{ verticalAlign: "-2px" }} /> {host?.name ?? "The room head"} can change these.
        </div>
      )}
    </div>
  );
}

function TeamCard({
  team,
  view,
  act,
  onPick,
  busy,
}: {
  team: Team;
  view: RoomView;
  act: Act;
  onPick: (a: Action) => void;
  busy: boolean;
}) {
  const L = useLabels();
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
        <TeamIcon team={team} size={24} /> {L[team]}
      </h3>

      <div className="slot-label">Clue Giver (gives the clues)</div>
      {captain ? <Person p={captain} view={view} act={act} /> : <div className="muted">No Clue Giver yet</div>}
      {canAct && !amCaptain && (
        <button
          className={`btn small ${team}`}
          style={{ marginTop: 8 }}
          disabled={busy}
          onClick={() => onPick({ type: "setTeam", team, role: "captain" })}
        >
          <ChatCircleText weight="fill" /> {captain ? `Take over as ${L[team]} Clue Giver` : `Be ${L[team]}'s Clue Giver`}
        </button>
      )}

      <div className="slot-label">Crew (guesses the words)</div>
      {crew.length === 0 && <div className="muted">Nobody yet</div>}
      {crew.map((p) => (
        <Person key={p.id} p={p} view={view} act={act} />
      ))}
      {canAct && !amCrew && (
        <button
          className="btn small"
          style={{ marginTop: 8 }}
          disabled={busy}
          onClick={() => onPick({ type: "setTeam", team, role: "crew" })}
        >
          <UserPlus weight="bold" /> Join {L[team]}&apos;s crew
        </button>
      )}
    </div>
  );
}

/** One name in a player list: room head crown, Clue Giver icon, offline mark, and remove for the room head. */
export function Person({ p, view, act }: { p: PublicPlayer; view: RoomView; act: Act }) {
  const [confirming, setConfirming] = useState(false);
  const k = useAct(act);
  const me = view.me;
  const person = me?.ownerId ?? me?.id; // an extra seat acts for its device's player
  const amHost = !!person && person === view.hostId;
  const amHead = amHost || (!!person && view.coHeads.includes(person));
  const isHost = p.id === view.hostId;
  const isCoHead = view.coHeads.includes(p.id);
  const mine = p.id === person || p.ownerId === person;
  const isGiver = !!p.team && p.role === "captain";
  return (
    <>
      <div className="person">
        {isGiver ? (
          <ChatCircleText size={18} weight="fill" className={`ink-${p.team}`} aria-label="Clue Giver" />
        ) : (
          <User size={18} />
        )}
        <span className="pname">{p.name}{p.family && <Trophy size={14} weight="fill" className="family-mark" aria-label="On the family board" />}</span>
        {isHost && (
          <span className="tag gold" title="Room head: changes settings and can remove players">
            <Crown size={12} weight="fill" /> Head
          </span>
        )}
        {isCoHead && (
          <span className="tag cohead" title="Co-head: can change settings, remove players and undo">
            <Crown size={12} /> Co-head
          </span>
        )}
        {me?.id === p.id && <span className="you">you</span>}
        {!p.online && <span className="offline">offline</span>}
        {amHost && !mine && !p.ownerId && !p.screen && (
          <button
            className={`kick${isCoHead ? " on" : ""}`}
            aria-label={isCoHead ? `Remove ${p.name} as co-head` : `Make ${p.name} a co-head`}
            title={isCoHead ? `Remove ${p.name} as co-head` : `Make ${p.name} a co-head`}
            disabled={k.busy}
            onClick={() => k.run({ type: "coHead", id: p.id, on: !isCoHead })}
          >
            <Crown size={16} weight={isCoHead ? "fill" : "regular"} />
          </button>
        )}
        {amHead && !mine && !isHost && (
          <button className="kick" aria-label={`Remove ${p.name}`} title={`Remove ${p.name}`} onClick={() => setConfirming(true)}>
            <X size={16} weight="bold" />
          </button>
        )}
      </div>
      {confirming && (
        <div className="confirm">
          <span>Remove {p.name} from the room? They can rejoin with the room code.</span>
          <div className="row">
            <button className="btn small danger" disabled={k.busy} onClick={() => k.run({ type: "kick", id: p.id })}>
              <X weight="bold" /> Remove
            </button>
            <button className="btn small" onClick={() => setConfirming(false)}>
              <ArrowUUpLeft weight="bold" /> Keep them
            </button>
          </div>
          <ErrorLine text={k.error} />
        </div>
      )}
      {!confirming && <ErrorLine text={k.error} />}
    </>
  );
}

/** The room head's settings: word list, timer, team colors and board style. */
export function SettingsPanel({ view, act }: { view: RoomView; act: Act }) {
  const s = view.settings;
  const settings = useAct(act);
  const [draft, setDraft] = useState(s.customWords.join("\n"));
  const [saved, setSaved] = useState(false);
  const inGame = !!view.game && view.game.phase !== "over";

  // Keep the box in step when the saved list really changes; every check-in brings
  // a fresh copy of the same list, which must not wipe what the room head is typing.
  const savedWords = s.customWords.join("\n");
  useEffect(() => setDraft(savedWords), [savedWords]);

  const draftWords = parseCustomWords(draft);
  const changed = draftWords.join("\n") !== s.customWords.join("\n");

  async function saveWords() {
    await settings.run({ type: "settings", customWords: draftWords });
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  }

  return (
    <div>
      <div className="slot-label" style={{ marginTop: 0 }}>
        <Timer size={14} style={{ verticalAlign: "-2px" }} /> Turn timer
      </div>
      <select
        id="set-timer"
        className="input"
        value={s.timer}
        disabled={settings.busy}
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
          ? "When time runs out, everyone hears a chime and sees an alert. Nothing else happens; the turn carries on."
          : "Take as long as you like."}
        {inGame && " Changes start the clock over right away."}
      </div>

      <div className="slot-label" style={{ marginTop: 18 }}>
        Team colors
      </div>
      <div className="seg" role="group" aria-label="Team colors">
        <button aria-pressed={s.colors === "redblue"} onClick={() => settings.run({ type: "settings", colors: "redblue" })}>
          <span className="swatch" style={{ background: "#e5484d" }} />
          <span className="swatch" style={{ background: "#3b74f0" }} /> Red &amp; Blue
        </button>
        <button aria-pressed={s.colors === "suntide"} onClick={() => settings.run({ type: "settings", colors: "suntide" })}>
          <span className="swatch" style={{ background: "#f2a03d" }} />
          <span className="swatch" style={{ background: "#2bb3a8" }} /> Sun &amp; Tide
        </button>
      </div>

      <div className="slot-label" style={{ marginTop: 18 }}>
        Board
      </div>
      <div className="seg" role="group" aria-label="Board style">
        <button aria-pressed={s.layout === "grid"} onClick={() => settings.run({ type: "settings", layout: "grid" })}>
          <GridFour weight="bold" /> Grid
        </button>
        <button aria-pressed={s.layout === "flow"} onClick={() => settings.run({ type: "settings", layout: "flow" })}>
          <Rows weight="bold" /> Packed rows
        </button>
      </div>
      <div className="hint-text">Packed rows lets short words share a line, so the board takes less room on phones.</div>

      <div className="slot-label" style={{ marginTop: 18 }}>
        Word list {inGame && <span style={{ textTransform: "none", letterSpacing: 0 }}>(used from the next game)</span>}
      </div>
      <div className="packs">
        {(Object.keys(WORD_PACKS) as Exclude<PackId, "custom">[]).map((id) => (
          <label key={id} className={`pack ${s.pack === id ? "on" : ""}`}>
            <input
              type="radio"
              name="pack"
              checked={s.pack === id}
              disabled={settings.busy}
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
            disabled={settings.busy}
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
            id="set-words"
            className="input"
            rows={7}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder={"One word per line, or separated by commas\nPANCAKE\nCAMP\nPASTOR…"}
          />
          <div className="row" style={{ justifyContent: "space-between", marginTop: 8 }}>
            <span className={draftWords.length >= 25 ? "ok" : "muted"} style={{ fontSize: 14 }}>
              {draftWords.length} word{draftWords.length === 1 ? "" : "s"}
              {draftWords.length < 25 && ` · ${25 - draftWords.length} more needed`}
            </span>
            <span className="row">
              {saved && !changed && <span className="ok">Saved</span>}
              <button className="btn small primary" disabled={!changed || settings.busy} onClick={saveWords}>
                <FloppyDisk weight="bold" /> Save these words
              </button>
            </span>
          </div>
        </div>
      )}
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

const ROLES: [Team, "captain" | "crew"][] = [
  ["sun", "captain"],
  ["tide", "captain"],
  ["sun", "crew"],
  ["tide", "crew"],
];

/** Pass-the-device play: this device holds extra roles, each shown as its own player. */
function MultiRole({ view, act }: { view: RoomView; act: Act }) {
  const L = useLabels();
  const me = view.me!;
  const r = useAct(act);
  const seats = view.players.filter((p) => p.ownerId === me.id);
  const [open, setOpen] = useState(seats.length > 0);
  return (
    <div className="panel">
      <label className="check">
        <input id="multi-role" type="checkbox" checked={open || seats.length > 0} disabled={seats.length > 0} onChange={(e) => setOpen(e.target.checked)} />
        <span>
          <DeviceMobile size={16} style={{ verticalAlign: "-2px" }} /> This device plays more than one role
          <div className="hint-text">
            For pass-the-device games or testing. Each role you tick joins the team lists, and when it&apos;s that
            role&apos;s turn the game asks you to hand the device over.
          </div>
        </span>
      </label>
      {(open || seats.length > 0) && (
        <div className="roles">
          {ROLES.map(([team, role]) => {
            const label = `${L[team]} ${role === "captain" ? "Clue Giver" : "guesser"}`;
            const own = me.team === team && me.role === role;
            const seat = seats.find((p) => p.team === team && p.role === role);
            const taken = role === "captain" && !own && !seat && view.players.some((p) => p.team === team && p.role === "captain");
            return (
              <label key={label} className={`check role ${team}`}>
                <input
                  type="checkbox"
                  checked={own || !!seat}
                  disabled={own || taken || r.busy}
                  onChange={(e) =>
                    r.run(e.target.checked ? { type: "addSeat", team, role } : { type: "removeSeat", id: seat!.id })
                  }
                />
                <span>
                  {label}
                  {own && <span className="muted"> (you)</span>}
                  {taken && <span className="muted"> (someone else)</span>}
                </span>
              </label>
            );
          })}
        </div>
      )}
      <ErrorLine text={r.error} />
    </div>
  );
}
