import { createHmac, timingSafeEqual } from "node:crypto";
import type { Room } from "./types";

/**
 * The collinsgames.com family sign-in and board. A copy of the hub's lib/session.ts reader
 * (github.com/tylerjaycollins/collinsgames); change both together.
 *
 * The cookie `cg_session` sits on .collinsgames.com, so this server sees it on code.collinsgames.com.
 * It's `<base64url JSON>.<HMAC-SHA256 with SESSION_SECRET>`.
 */
export const FAMILY_COOKIE = "cg_session";
export const FAMILY_SITE = "https://collinsgames.com";
const MAX_AGE = 365 * 24 * 60 * 60;

export interface FamilyAccount {
  id: number;
  name: string;
}

function sign(body: string, secret: string) {
  return createHmac("sha256", secret).update(body).digest("base64url");
}

export function readFamilyToken(token: string | undefined | null, secret: string, now = Date.now()): FamilyAccount | null {
  if (!token || !secret) return null;
  const [body, mac] = token.split(".");
  if (!body || !mac) return null;
  const want = Buffer.from(sign(body, secret));
  const got = Buffer.from(mac);
  if (want.length !== got.length || !timingSafeEqual(want, got)) return null;
  try {
    const s = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as { p: number; n: string; e: number };
    if (typeof s.p !== "number" || typeof s.e !== "number" || s.e * 1000 < now) return null;
    return { id: s.p, name: String(s.n ?? "") };
  } catch {
    return null;
  }
}

function cookieValue(req: Request, name: string): string | null {
  const raw = req.headers.get("cookie") ?? "";
  for (const part of raw.split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === name) return v.join("=");
  }
  return null;
}

/** The family account signed in on this request's device, if any. */
export function familyAccount(req: Request): FamilyAccount | null {
  return readFamilyToken(cookieValue(req, FAMILY_COOKIE), process.env.SESSION_SECRET ?? "");
}

/** A fresh year on the sign-in cookie (same format the hub writes), for responses on collinsgames.com. */
export function renewedFamilyCookie(req: Request, account: FamilyAccount): string | null {
  const secret = process.env.SESSION_SECRET;
  const host = (req.headers.get("host") ?? "").split(":")[0];
  if (!secret || !host.endsWith(".collinsgames.com")) return null;
  const body = Buffer.from(JSON.stringify({ p: account.id, n: account.name, e: Math.floor(Date.now() / 1000) + MAX_AGE })).toString("base64url");
  return `${FAMILY_COOKIE}=${body}.${sign(body, secret)}; Domain=.collinsgames.com; Path=/; Max-Age=${MAX_AGE}; HttpOnly; Secure; SameSite=Lax`;
}

export interface FamilyResult {
  matchId: string;
  players: { personId: number; outcome: "win" | "loss"; team: string }[];
}

/**
 * Who won and lost a finished game, for the family board. Everyone on the winning team wins,
 * everyone on the other team loses; only seats signed in to a family account count, and the TV
 * screen never does. null when the game isn't over or has no id (rooms from before the board).
 */
export function familyResult(room: Room): FamilyResult | null {
  const g = room.game;
  if (!g || g.phase !== "over" || !g.winner || !g.id) return null;
  const seen = new Set<number>();
  const players: FamilyResult["players"] = [];
  for (const p of room.players) {
    if (!p.accountId || p.screen || !p.team || seen.has(p.accountId)) continue;
    seen.add(p.accountId);
    players.push({ personId: p.accountId, outcome: p.team === g.winner ? "win" : "loss", team: p.team });
  }
  return { matchId: matchIdOf(room.code, g.id), players };
}

export const matchIdOf = (code: string, gameId: string) => `clueline-${code}-${gameId}`;

async function callBoard(method: "POST" | "DELETE", url: string, body?: unknown) {
  const secret = process.env.RESULTS_SECRET;
  if (!secret) return; // local dev and tests: no board
  try {
    const res = await fetch(url, {
      method,
      headers: { Authorization: `Bearer ${secret}`, "Content-Type": "application/json" },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) console.error("family board", method, res.status, await res.text().catch(() => ""));
  } catch (err) {
    console.error("family board", method, err);
  }
}

export function reportFamilyResult(r: FamilyResult, playedAt: number) {
  return callBoard("POST", `${FAMILY_SITE}/api/results`, {
    matchId: r.matchId,
    game: "clueline",
    playedAt,
    players: r.players,
  });
}

export function withdrawFamilyResult(matchId: string) {
  return callBoard("DELETE", `${FAMILY_SITE}/api/results?matchId=${encodeURIComponent(matchId)}`);
}
