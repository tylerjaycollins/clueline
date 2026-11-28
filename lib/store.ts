import { Redis } from "@upstash/redis";
import type { Room } from "./types";
import { GameError, type Seen } from "./game";

// The Upstash integration on Vercel sets KV_* (older) or UPSTASH_REDIS_REST_* names.
const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
const redis = url && token ? new Redis({ url, token }) : null;

/** Rooms disappear a day after their last change. */
const ROOM_TTL_SECONDS = 60 * 60 * 24;

// Local development without Redis keeps rooms in memory (one server process only).
type Mem = { rooms: Map<string, { room: Room; exp: number }>; locks: Map<string, Promise<unknown>> };
const g = globalThis as unknown as { __clueline?: Mem };
const mem: Mem = (g.__clueline ??= { rooms: new Map(), locks: new Map() });

function requireStorage() {
  if (!redis && process.env.VERCEL) {
    throw new GameError("Game storage isn't set up yet. Add the Upstash Redis integration in Vercel.", 500);
  }
}

const key = (code: string) => `clueline:room:${code}`;

export async function loadRoom(code: string): Promise<Room | null> {
  requireStorage();
  if (redis) return (await redis.get<Room>(key(code))) ?? null;
  const hit = mem.rooms.get(code);
  if (!hit || hit.exp < Date.now()) return null;
  return structuredClone(hit.room);
}

export async function saveRoom(room: Room): Promise<void> {
  requireStorage();
  if (redis) {
    await redis.set(key(room.code), room, { ex: ROOM_TTL_SECONDS });
    return;
  }
  mem.rooms.set(room.code, { room: structuredClone(room), exp: Date.now() + ROOM_TTL_SECONDS * 1000 });
}

/** Claim a brand-new room code; false if someone already has it. */
export async function claimRoom(room: Room): Promise<boolean> {
  requireStorage();
  if (redis) {
    const ok = await redis.set(key(room.code), room, { ex: ROOM_TTL_SECONDS, nx: true });
    return ok === "OK";
  }
  if (await loadRoom(room.code)) return false;
  await saveRoom(room);
  return true;
}

// Who's connected lives beside the room, so a check-in never bumps the room's version.
const seenKey = (code: string) => `clueline:seen:${code}`;
const memSeen = ((g as unknown as { __cluelineSeen?: Map<string, Seen> }).__cluelineSeen ??= new Map());

/** Record that this player's screen checked in, and return everyone's last check-in. */
export async function touchSeen(code: string, pid: string | null, now: number): Promise<Seen> {
  requireStorage();
  if (redis) {
    if (pid) {
      await redis.hset(seenKey(code), { [pid]: now });
      await redis.expire(seenKey(code), ROOM_TTL_SECONDS);
    }
    const all = (await redis.hgetall<Record<string, number>>(seenKey(code))) ?? {};
    return Object.fromEntries(Object.entries(all).map(([k, v]) => [k, Number(v)]));
  }
  const seen = memSeen.get(code) ?? {};
  if (pid) seen[pid] = now;
  memSeen.set(code, seen);
  return { ...seen };
}

/** Run fn while holding this room's lock, so two taps at once can't overwrite each other. */
export async function withRoomLock<T>(code: string, fn: () => Promise<T>): Promise<T> {
  requireStorage();
  if (!redis) {
    const prev = mem.locks.get(code) ?? Promise.resolve();
    const run = prev.catch(() => {}).then(fn);
    mem.locks.set(code, run);
    return run;
  }
  const lockKey = `clueline:lock:${code}`;
  const owner = crypto.randomUUID();
  for (let attempt = 0; attempt < 40; attempt++) {
    const got = await redis.set(lockKey, owner, { nx: true, px: 4000 });
    if (got === "OK") {
      try {
        return await fn();
      } finally {
        // Release only our own lock (it may have expired and been taken by someone else).
        await redis.eval(
          `if redis.call("get", KEYS[1]) == ARGV[1] then return redis.call("del", KEYS[1]) else return 0 end`,
          [lockKey],
          [owner],
        );
      }
    }
    await new Promise((r) => setTimeout(r, 50 + Math.random() * 50));
  }
  throw new GameError("The room is busy. Try that again.", 503);
}

/** Load, change and save a room under its lock. Bumps the version so screens refresh. */
export async function mutateRoom(code: string, fn: (room: Room) => void): Promise<Room> {
  return withRoomLock(code, async () => {
    const room = await loadRoom(code);
    if (!room) throw new GameError("That room has closed. Start a new one from the home page.", 404);
    fn(room);
    room.version++;
    await saveRoom(room);
    return room;
  });
}
