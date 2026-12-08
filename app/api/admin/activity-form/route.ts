import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePlatformAdminSession } from "@/lib/require-admin";
import { normalizeActivityFormConfig } from "@/lib/activity-form";

// The one On Ground Activities registration form. There is a single record
// of it (SiteSettings, the "singleton" row), which is why this route has no
// id in its path — the Registrations tab opens this builder directly rather
// than listing a form per event.

export async function GET() {
  const session = await requirePlatformAdminSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const settings = await prisma.siteSettings.upsert({
    where: { id: "singleton" },
    create: { id: "singleton" },
    update: {},
  });

  // Normalised on the way out so a blob written by an older version of the
  // builder can never crash the panel.
  // `configured` is what the Registrations list uses to decide between the
  // empty state and a row — a form that has never been saved reads as
  // absent, not as an empty form.
  return NextResponse.json({
    config: normalizeActivityFormConfig(settings.activityFormConfig),
    configured: settings.activityFormConfig !== null,
  });
}

export async function PATCH(req: NextRequest) {
  const session = await requirePlatformAdminSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json().catch(() => null);
  // Normalised on the way in too — this is the only writer today, but an
  // arbitrary blob should never reach the column.
  const config = normalizeActivityFormConfig(body?.config);

  const settings = await prisma.siteSettings.upsert({
    where: { id: "singleton" },
    create: { id: "singleton", activityFormConfig: config },
    update: { activityFormConfig: config },
  });

  return NextResponse.json({
    config: normalizeActivityFormConfig(settings.activityFormConfig),
    configured: settings.activityFormConfig !== null,
  });
}
