import { NextRequest } from "next/server";
import { ImageResponse } from "next/og";
import { prisma } from "@/lib/prisma";
import { generateQrDataUrl } from "@/lib/qrcode";
import { resolvePassConfig, PASS_DEFAULT_THEME, PASS_DEFAULT_FOOTER_NOTE } from "@/lib/event-pass";
import { formatEventDateIST } from "@/lib/ist-time";

// Prisma + qrcode need the Node runtime (not edge). next/og's ImageResponse
// works fine here in Next 14.
export const runtime = "nodejs";

/**
 * Server-rendered PNG of the registrant's Premium Pass — the same design as
 * the web pass (components/public/EventPass.tsx), produced on the server so
 * it can be sent as a WhatsApp image header (Meta fetches this URL). Public,
 * unauthenticated, reached with the registration's unguessable id/token —
 * same access model as the QR route next to it — and only rendered once the
 * registration is APPROVED/CHECKED_IN and the pass is enabled.
 *
 * satori (what ImageResponse uses) supports a flexbox subset of CSS, so this
 * mirrors the web pass rather than sharing its JSX: same content, same
 * layout, close-but-not-pixel-identical rendering.
 */

/** Loads a Google font as a TTF ArrayBuffer for satori. The desktop UA makes
 *  Google return a truetype `src`, which satori accepts (woff2 it does not).
 *  Cached by Vercel's fetch cache, so Meta's image fetch stays fast. */
async function loadFont(family: string, weight: number): Promise<ArrayBuffer | null> {
  try {
    const css = await fetch(`https://fonts.googleapis.com/css2?family=${family}:wght@${weight}`, {
      headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)" },
    }).then((r) => r.text());
    const url = css.match(/src: url\((.+?)\) format\('(?:opentype|truetype)'\)/)?.[1];
    if (!url) return null;
    return await fetch(url).then((r) => r.arrayBuffer());
  } catch {
    return null;
  }
}

export async function GET(_req: NextRequest, { params }: { params: { id: string } }) {
  const registration = await prisma.eventRegistration.findFirst({
    where: { OR: [{ id: params.id }, { publicToken: params.id }] },
    include: { campaign: true },
  });
  if (!registration) return new Response("Not found", { status: 404 });
  if (registration.status !== "APPROVED" && registration.status !== "CHECKED_IN") {
    return new Response("Not available", { status: 403 });
  }

  const campaign = registration.campaign;
  const pass = resolvePassConfig(campaign);
  if (!pass.enabled) return new Response("Pass not enabled", { status: 404 });

  const theme = pass.theme || PASS_DEFAULT_THEME;
  const qr = await generateQrDataUrl(registration.uniqueCode);
  const dateLabel = campaign.startDate ? formatEventDateIST(campaign.startDate, "EEE, d MMMM yyyy · h:mm a") : null;
  const validity = pass.validityLabel || (dateLabel ? `Valid for ${dateLabel}` : null);
  const location = campaign.venue || campaign.city || null;
  const chips = pass.categoryTags.slice(0, 8);
  const access = pass.accessItems.slice(0, 6);
  const footer = pass.footerNote || PASS_DEFAULT_FOOTER_NOTE;

  // Sponsor footer band, grouped by tier in first-seen order (untiered last) —
  // mirrors the white band on the web pass (components/public/EventPass.tsx).
  const tierOrder: string[] = [];
  const sponsorsByTier = new Map<string, typeof pass.sponsors>();
  for (const s of pass.sponsors) {
    const key = s.tier || "";
    if (!sponsorsByTier.has(key)) {
      sponsorsByTier.set(key, []);
      tierOrder.push(key);
    }
    sponsorsByTier.get(key)!.push(s);
  }
  tierOrder.sort((a, b) => (a === "" ? 1 : b === "" ? -1 : 0));
  const sponsorGroups = tierOrder.map((tier) => ({ tier, items: sponsorsByTier.get(tier)! }));

  const [regular, bold] = await Promise.all([loadFont("Inter", 400), loadFont("Inter", 700)]);
  const fonts = [
    ...(regular ? [{ name: "Inter", data: regular, weight: 400 as const, style: "normal" as const }] : []),
    ...(bold ? [{ name: "Inter", data: bold, weight: 700 as const, style: "normal" as const }] : []),
  ];

  const W = 800;
  // Crop the height to the content so there's no dead space below the pass:
  // a base for the fixed rows, extra when a long name wraps to two lines, and
  // per-item height for the access list.
  const nameExtra = registration.fullName.length > 15 ? 72 : 0;
  // A long event name wraps to a second line — add for it so the band doesn't
  // get pushed off / leave a gap.
  const eventNameExtra = campaign.name.length > 26 ? 48 : 0;
  // Compact white sponsor footer: small padding + per-tier (optional label +
  // a short logo row). Kept tight so the band matches the web pass footer.
  const sponsorBandH = sponsorGroups.length
    ? 12 + sponsorGroups.reduce((h, g) => h + (g.tier ? 24 : 0) + 58, 0)
    : 0;
  const H = 930 + nameExtra + eventNameExtra + (access.length ? 52 + access.length * 44 : 0) + sponsorBandH;
  const white = (o: number) => `rgba(255,255,255,${o})`;

  return new ImageResponse(
    (
      <div
        style={{
          width: W,
          height: H,
          display: "flex",
          flexDirection: "column",
          backgroundColor: theme,
          backgroundImage:
            "linear-gradient(150deg, rgba(255,255,255,0.14) 0%, rgba(255,255,255,0.02) 34%, rgba(0,0,0,0.34) 100%)",
          color: "#ffffff",
          fontFamily: "Inter",
        }}
      >
        {/* Top accent bar + banner */}
        <div style={{ display: "flex", width: "100%", height: 56 }}>
          <div style={{ display: "flex", flexDirection: "column", flex: 1 }}>
            <div style={{ display: "flex", height: 14 }}>
              <div style={{ width: "40%", backgroundColor: "#1E5B3A" }} />
              <div style={{ width: "26%", backgroundColor: "#7FA8C9" }} />
              <div style={{ flex: 1 }} />
            </div>
            <div style={{ flex: 1 }} />
          </div>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              paddingLeft: 44,
              paddingRight: 44,
              backgroundColor: "#521B2D",
              fontSize: 30,
              fontWeight: 700,
              letterSpacing: 3,
            }}
          >
            VISITOR PASS
          </div>
        </div>

        {/* Body */}
        <div style={{ display: "flex", flexDirection: "column", padding: "36px 48px 0" }}>
          {validity && (
            <div style={{ fontSize: 22, fontWeight: 700, letterSpacing: 2, color: white(0.82), textTransform: "uppercase" }}>
              {validity}
            </div>
          )}
          <div style={{ fontSize: 18, letterSpacing: 3, color: white(0.5), marginTop: 6, textTransform: "uppercase" }}>
            Admits One · Non-transferable
          </div>

          <div style={{ display: "flex", fontSize: 62, fontWeight: 700, letterSpacing: -1, marginTop: 26, textTransform: "uppercase", lineHeight: 1.02 }}>
            {registration.fullName}
          </div>

          <div style={{ display: "flex", flexDirection: "column", marginTop: 34 }}>
            <div style={{ fontSize: 22, fontWeight: 700, letterSpacing: 3, color: white(0.6), textTransform: "uppercase" }}>Welcome to</div>
            <div style={{ display: "flex", fontSize: 40, fontWeight: 700, textTransform: "uppercase", marginTop: 4, lineHeight: 1.1 }}>{campaign.name}</div>
            {pass.tagline && <div style={{ display: "flex", fontSize: 23, color: white(0.72), marginTop: 12 }}>{pass.tagline}</div>}
          </div>

          <div style={{ display: "flex", flexDirection: "column", marginTop: 26, fontSize: 23, color: white(0.85) }}>
            {dateLabel && <div style={{ display: "flex" }}>{dateLabel}</div>}
            {location && <div style={{ display: "flex", marginTop: 6 }}>{location}</div>}
          </div>

          {chips.length > 0 && (
            <div style={{ display: "flex", flexWrap: "wrap", marginTop: 26 }}>
              {chips.map((c, i) => (
                <div key={i} style={{ display: "flex", fontSize: 21, fontWeight: 700, color: "#D6BE96", textTransform: "uppercase", marginRight: 26, marginBottom: 8, letterSpacing: 1 }}>
                  {c}
                </div>
              ))}
            </div>
          )}

          {/* Logo + QR */}
          <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", marginTop: 40 }}>
            <div style={{ display: "flex", alignItems: "flex-end", height: 300 }}>
              {pass.logoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={pass.logoUrl} width={220} height={110} style={{ objectFit: "contain" }} alt="" />
              ) : (
                <div style={{ display: "flex", flexDirection: "column" }}>
                  <div style={{ fontSize: 19, letterSpacing: 3, color: white(0.55), textTransform: "uppercase" }}>Free Entry</div>
                  <div style={{ display: "flex", fontSize: 46, fontWeight: 700, letterSpacing: 4, marginTop: 6 }}>{registration.uniqueCode}</div>
                </div>
              )}
            </div>
            <div style={{ display: "flex", backgroundColor: "#ffffff", borderRadius: 24, padding: 16 }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={qr} width={260} height={260} alt="" />
            </div>
          </div>

          {/* Code + booking id */}
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", marginTop: 22 }}>
            <div style={{ display: "flex", flexDirection: "column" }}>
              {pass.logoUrl && (
                <>
                  <div style={{ fontSize: 19, letterSpacing: 3, color: white(0.55), textTransform: "uppercase" }}>Free Entry</div>
                  <div style={{ display: "flex", fontSize: 42, fontWeight: 700, letterSpacing: 4, marginTop: 6 }}>{registration.uniqueCode}</div>
                </>
              )}
            </div>
            <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end" }}>
              <div style={{ fontSize: 17, letterSpacing: 1, color: white(0.45), textTransform: "uppercase" }}>Booking ID</div>
              <div style={{ display: "flex", fontSize: 22, fontWeight: 700, color: white(0.85) }}>{`${campaign.code}-${registration.uniqueCode}`}</div>
            </div>
          </div>

          {access.length > 0 && (
            <div style={{ display: "flex", flexDirection: "column", marginTop: 34 }}>
              <div style={{ fontSize: 21, fontWeight: 700, letterSpacing: 2, color: white(0.6), textTransform: "uppercase" }}>This pass gives you access to</div>
              <div style={{ display: "flex", flexDirection: "column", marginTop: 10 }}>
                {access.map((a, i) => (
                  <div key={i} style={{ display: "flex", fontSize: 23, color: white(0.85), marginTop: 4 }}>
                    <div style={{ display: "flex", color: "#D6BE96", marginRight: 12 }}>•</div>
                    {a}
                  </div>
                ))}
              </div>
            </div>
          )}

          <div style={{ display: "flex", fontSize: 19, color: white(0.55), marginTop: 30, lineHeight: 1.5 }}>{footer}</div>
        </div>

        {sponsorGroups.length > 0 && (
          <div style={{ marginTop: 20, flexGrow: 1, display: "flex", flexDirection: "column", justifyContent: "flex-start", backgroundColor: "#ffffff", padding: "16px 48px" }}>
            {sponsorGroups.map((g, gi) => (
              <div key={gi} style={{ display: "flex", flexDirection: "column", marginTop: gi ? 20 : 0 }}>
                {g.tier ? (
                  <div style={{ display: "flex", justifyContent: "center", fontSize: 16, fontWeight: 700, letterSpacing: 3, color: "#888780", textTransform: "uppercase", marginBottom: 10 }}>{g.tier}</div>
                ) : null}
                <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", alignItems: "center" }}>
                  {g.items.map((s, si) =>
                    s.logoUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img key={si} src={s.logoUrl} height={42} style={{ objectFit: "contain", marginLeft: 18, marginRight: 18, maxWidth: 180 }} alt="" />
                    ) : (
                      <div key={si} style={{ display: "flex", fontSize: 24, fontWeight: 700, color: "#2C2C2A", marginLeft: 18, marginRight: 18 }}>
                        {s.name}
                      </div>
                    )
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    ),
    { width: W, height: H, ...(fonts.length ? { fonts } : {}) }
  );
}
