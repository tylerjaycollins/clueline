"use client";
import { Circle, Minus, Skull, Sun, Triangle, Waves } from "@phosphor-icons/react";
import { createContext, useContext } from "react";
import { COLOR_NAMES } from "@/lib/game";
import type { CardKind, Colors, Team } from "@/lib/types";

/** The room's team colors; every team name and icon reads it. */
export const ColorsContext = createContext<Colors>("redblue");
export const useLabels = (): Record<Team, string> => COLOR_NAMES[useContext(ColorsContext)];
export const COLOR_LABELS = COLOR_NAMES;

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

export function KindIcon({ kind, size = 16 }: { kind: CardKind; size?: number }) {
  const colors = useContext(ColorsContext);
  // Red and Blue get shapes as well as colors, so color-blind players can tell them apart.
  if (colors === "redblue" && kind === "sun") return <Circle size={size} weight="fill" aria-label="Red" />;
  if (colors === "redblue" && kind === "tide") return <Triangle size={size} weight="fill" aria-label="Blue" />;
  if (kind === "sun") return <Sun size={size} weight="fill" aria-label="Sun" />;
  if (kind === "tide") return <Waves size={size} weight="bold" aria-label="Tide" />;
  if (kind === "trap") return <Skull size={size} weight="fill" aria-label="Trap" />;
  return <Minus size={size} weight="bold" aria-label="Blank" />;
}

export function loadNotes(code: string): string {
  try {
    return localStorage.getItem(`clueline:notes:${code}`) ?? "";
  } catch {
    return "";
  }
}

export function saveNotes(code: string, text: string) {
  try {
    localStorage.setItem(`clueline:notes:${code}`, text);
  } catch {}
}

/** A short two-note chime plus a buzz on phones that allow it. */
export function chime() {
  try {
    const a = new AudioContext();
    [880, 660].forEach((hz, i) => {
      const t = a.currentTime + i * 0.2;
      const o = a.createOscillator();
      const gain = a.createGain();
      o.frequency.value = hz;
      gain.gain.setValueAtTime(0.25, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.4);
      o.connect(gain).connect(a.destination);
      o.start(t);
      o.stop(t + 0.45);
    });
    navigator.vibrate?.(300);
  } catch {}
}
