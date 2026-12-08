import { NextResponse } from "next/server";
import { STAFF_COOKIE_NAME } from "@/lib/staff-auth";

export async function POST() {
  const res = NextResponse.json({ success: true });
  res.cookies.set(STAFF_COOKIE_NAME, "", { httpOnly: true, sameSite: "lax", maxAge: 0, path: "/" });
  return res;
}
