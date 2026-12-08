import { NextRequest, NextResponse } from "next/server";
import { buildBroadcastContactSampleTemplateBuffer } from "@/lib/broadcast-contacts";
import { toResponseBody } from "@/lib/binary-response";
import { authorizeCapability, CAPABILITIES } from "@/lib/permissions";

/** Downloadable blank template for the Campaign contact-list upload — "can
 *  download sample sheet (in sheet Name and contact number)". */
export async function GET(req: NextRequest) {
  const auth = await authorizeCapability(req, CAPABILITIES.MANAGE_CAMPAIGN_BROADCAST);
  if ("error" in auth) return auth.error;

  const buffer = buildBroadcastContactSampleTemplateBuffer();
  return new NextResponse(toResponseBody(buffer), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": 'attachment; filename="campaign-contacts-template.xlsx"',
    },
  });
}
