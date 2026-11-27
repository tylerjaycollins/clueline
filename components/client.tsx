"use client";
import { Minus, Skull, Sun, Waves } from "@phosphor-icons/react";
import type { CardKind, Team } from "@/lib/types";

export type Session = { playerId: string; secret: string };

const storeKey = (code: string) => `clueline:${code}`;

export function loadSession(code: string): Session | null {
  try {
    const raw = localStorage.getItem(storeKey(code));
    return raw ? (JSON.parse(raw) as Session) : null;
  } catch {
    return null;
  }
}

export function saveSession(code: string, s: Session) {
  try {
    localStorage.setItem(storeKey(code), JSON.stringify(s));
  } catch {}
}

export function clearSession(code: string) {
  try {
    localStorage.removeItem(storeKey(code));
  } catch {}
}

export function rememberName(name?: string): string {
  try {
    if (name !== undefined) localStorage.setItem("clueline:name", name);
    return localStorage.getItem("clueline:name") ?? "";
  } catch {
    return "";
  }
}

export async function postJSON<T>(url: string, body: unknown): Promise<T> {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({ error: "Couldn't reach the game. Check your connection." }));
  if (!res.ok) throw new Error(data.error ?? "Something went wrong.");
  return data as T;
}

export const TEAM_LABEL: Record<Team, string> = { sun: "Sun", tide: "Tide" };

export function KindIcon({ kind, size = 16 }: { kind: CardKind; size?: number }) {
  if (kind === "sun") return <Sun size={size} weight="fill" aria-label="Sun" />;
  if (kind === "tide") return <Waves size={size} weight="bold" aria-label="Tide" />;
  if (kind === "trap") return <Skull size={size} weight="fill" aria-label="Trap" />;
  return <Minus size={size} weight="bold" aria-label="Blank" />;
}
