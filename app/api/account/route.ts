import { NextResponse } from "next/server";
import { familyAccount, renewedFamilyCookie } from "@/lib/family";
import { noStore } from "@/lib/server";

/** Who's signed in to the family (collinsgames.com) on this device; also renews that sign-in. */
export async function GET(req: Request) {
  const account = familyAccount(req);
  const res = NextResponse.json({ account }, noStore);
  const cookie = account && renewedFamilyCookie(req, account);
  if (cookie) res.headers.append("Set-Cookie", cookie);
  return res;
}
