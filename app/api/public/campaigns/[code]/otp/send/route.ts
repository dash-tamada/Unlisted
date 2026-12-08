import { NextResponse } from "next/server";

// Deprecated — OTP sending now happens client-side via Firebase Phone Auth
// (see lib/firebase-client.ts), not through a server round trip. This route
// is kept only so old cached/bookmarked clients get a clear error instead of
// a 404; it can be deleted entirely once confirmed nothing still calls it.
export async function POST() {
  return NextResponse.json(
    { error: "This verification method is no longer supported. Please refresh the page and try again." },
    { status: 410 }
  );
}
