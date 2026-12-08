import { NextRequest, NextResponse } from "next/server";
import { requireStaffSession } from "@/lib/staff-auth";

export async function GET(req: NextRequest) {
  const staff = await requireStaffSession(req);
  if (!staff) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  return NextResponse.json({ staff: { id: staff.id, name: staff.name, mobile: staff.mobile } });
}
