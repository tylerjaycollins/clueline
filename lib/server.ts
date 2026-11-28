import { NextResponse } from "next/server";
import { GameError } from "./game";
import type { Player, Room } from "./types";

// No I or O: they look like 1 and 0 when read off a TV across the room.
const LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ";
export const BLOCKED_CODE = /^(FUCK|SHIT|CUNT|DAMN|HELL|DICK|COCK|SLUT|PISS|TWAT|FAGS?|NAZI|KKKK|POOP|BUTT|BOOB|ANUS|PUSS|SEXY|SEXX|DUMB|HATE|KILL|DEAD|RAPE)$/;

export function randomCode(): string {
  for (;;) {
    const bytes = crypto.getRandomValues(new Uint8Array(4));
    const code = Array.from(bytes, (b) => LETTERS[b % LETTERS.length]).join("");
    if (!BLOCKED_CODE.test(code)) return code;
  }
}

export function normalizeCode(raw: string): string {
  const code = raw.toUpperCase().replace(/[^A-Z]/g, "");
  if (code.length !== 4) throw new GameError("Room codes are 4 letters.", 404);
  return code;
}

export function newIds() {
  return { id: crypto.randomUUID().slice(0, 8), secret: crypto.randomUUID() };
}

export function findMe(room: Room, id: string | null, secret: string | null): Player | null {
  if (!id || !secret) return null;
  return room.players.find((p) => p.id === id && p.secret === secret) ?? null;
}

export function errorResponse(err: unknown) {
  if (err instanceof GameError) {
    return NextResponse.json({ error: err.message }, { status: err.status });
  }
  console.error(err);
  return NextResponse.json({ error: "Something went wrong. Try again." }, { status: 500 });
}

export const noStore = { headers: { "Cache-Control": "no-store" } };
