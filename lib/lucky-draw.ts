// Client-safe on purpose: this module is imported by the Lucky Draw admin
// page, which is a "use client" component. Anything needing node crypto or
// prisma lives in lib/lucky-draw-server.ts instead — pulling those into a
// client bundle fails the build.

/** A prize on offer, and how many people win it. */
export type LuckyDrawPrize = {
  id: string;
  title: string;
  /** How many winners this prize has. At least 1. */
  winnerCount: number;
  description: string;
};

export const LUCKY_DRAW_STATUSES = {
  SCHEDULED: "SCHEDULED",
  DRAWN: "DRAWN",
  /** The manual off switch for the shared link. A draw has no expiry by
   *  design, so this is the only way the landing page ever closes. */
  STOPPED: "STOPPED",
} as const;

export type LuckyDrawStatus = (typeof LUCKY_DRAW_STATUSES)[keyof typeof LUCKY_DRAW_STATUSES];

export function newPrizeId(): string {
  return `p_${Math.random().toString(36).slice(2, 9)}`;
}

/** Every read of LuckyDraw.prizes goes through here — a blob written by an
 *  older build, or hand-edited, renders as an empty prize list rather than
 *  throwing. */
export function normalizeLuckyDrawPrizes(value: unknown): LuckyDrawPrize[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((raw) => {
    const p = (raw ?? {}) as Record<string, unknown>;
    const title = typeof p.title === "string" ? p.title : "";
    const countRaw = typeof p.winnerCount === "number" ? p.winnerCount : Number(p.winnerCount);
    const winnerCount = Number.isFinite(countRaw) ? Math.max(1, Math.floor(countRaw)) : 1;
    return [
      {
        id: typeof p.id === "string" && p.id ? p.id : newPrizeId(),
        title,
        winnerCount,
        description: typeof p.description === "string" ? p.description : "",
      },
    ];
  });
}

export function totalWinnerSlots(prizes: LuckyDrawPrize[]): number {
  return prizes.reduce((sum, p) => sum + p.winnerCount, 0);
}

/** Draw-specific artwork for the public draw page (app/d/<code>). Same
 *  logo+background shape the registration form uses, so the two pages can
 *  share one look. `enabled` is derived from whether a URL is present — an
 *  admin uploading an image is the whole intent, so there's no separate
 *  on/off toggle to forget. */
export type DrawTheme = {
  logo: { enabled: boolean; url: string | null };
  background: { enabled: boolean; webUrl: string | null; mobileUrl: string | null };
};

export const EMPTY_DRAW_THEME: DrawTheme = {
  logo: { enabled: false, url: null },
  background: { enabled: false, webUrl: null, mobileUrl: null },
};

/** Every read of LuckyDraw.theme goes through here — a missing/legacy/hand-
 *  edited blob renders as "no custom images" rather than throwing. */
export function normalizeDrawTheme(value: unknown): DrawTheme {
  const raw = (value ?? {}) as Record<string, unknown>;
  const logo = (raw.logo ?? {}) as Record<string, unknown>;
  const bg = (raw.background ?? {}) as Record<string, unknown>;
  const str = (v: unknown) => (typeof v === "string" && v.trim() ? v : null);

  const logoUrl = str(logo.url);
  const webUrl = str(bg.webUrl);
  const mobileUrl = str(bg.mobileUrl);
  return {
    logo: { enabled: !!logoUrl, url: logoUrl },
    background: { enabled: !!(webUrl || mobileUrl), webUrl, mobileUrl },
  };
}

/** Whether the draw has any custom image of its own — if not, the public
 *  page falls back to the linked form's artwork. */
export function drawThemeHasImages(t: DrawTheme): boolean {
  return t.logo.enabled || t.background.enabled;
}

/** Public landing page for a draw — the link that goes into the form's
 *  confirmation message and onto the QR. */
export function luckyDrawPublicUrl(code: string): string {
  const base = process.env.NEXT_PUBLIC_BASE_URL || "http://localhost:3000";
  return `${base.replace(/\/$/, "")}/d/${code}`;
}

/** Entrants see other people's numbers on the winners list, so they are
 *  shown masked — enough to recognise your own, not enough to harvest. */
export function maskMobile(mobile: string): string {
  const digits = mobile.replace(/\D/g, "");
  if (digits.length < 4) return "••••";
  return `••••••${digits.slice(-4)}`;
}
