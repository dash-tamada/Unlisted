import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  LUCKY_DRAW_STATUSES,
  maskMobile,
  normalizeLuckyDrawPrizes,
  totalWinnerSlots,
  normalizeDrawTheme,
  drawThemeHasImages,
} from "@/lib/lucky-draw";
import { normalizeActivityFormConfig } from "@/lib/activity-form";

// What entrants see on the draw's landing page: the prizes on offer, how
// many people are in, when it happens, and — once conducted — the winners
// with masked numbers.
//
// A draw has NO expiry by design; the only thing that closes this page is an
// admin pressing Stop.
export async function GET(_req: Request, { params }: { params: { code: string } }) {
  const draw = await prisma.luckyDraw.findUnique({
    where: { code: params.code.toUpperCase() },
    include: {
      form: { select: { name: true, config: true, _count: { select: { submissions: true } } } },
      winners: { orderBy: [{ prizeTitle: "asc" }, { position: "asc" }] },
    },
  });
  if (!draw) return NextResponse.json({ error: "Draw not found" }, { status: 404 });

  if (draw.status === LUCKY_DRAW_STATUSES.STOPPED) {
    return NextResponse.json({
      draw: { name: draw.name, stopped: true, drawn: !!draw.drawnAt, prizes: [], registeredCount: 0, winners: [] },
    });
  }

  const prizes = normalizeLuckyDrawPrizes(draw.prizes);
  // How many winners each prize has, so the reveal can label "Winner 2 of 3"
  // without the client re-deriving it. Keyed by title, matching the snapshot
  // stored on each winner row.
  const winnerCountByPrize = new Map(prizes.map((p) => [p.title, p.winnerCount]));

  // The draw's landing page uses the admin's own uploaded draw artwork when
  // set (LuckyDraw.theme), otherwise falls back to the linked form's logo +
  // background (form.config) so an entrant still stays in one visual world.
  const drawTheme = normalizeDrawTheme(draw.theme);
  const formCfg = normalizeActivityFormConfig(draw.form.config);
  const theme = drawThemeHasImages(drawTheme)
    ? drawTheme
    : { logo: formCfg.logo, background: formCfg.background };

  return NextResponse.json({
    draw: {
      name: draw.name,
      formName: draw.form.name,
      stopped: false,
      drawn: !!draw.drawnAt,
      drawAt: draw.drawAt,
      drawnAt: draw.drawnAt,
      registeredCount: draw.form._count.submissions,
      totalWinners: totalWinnerSlots(prizes),
      prizes: prizes.map((p) => ({ id: p.id, title: p.title, winnerCount: p.winnerCount, description: p.description })),
      theme,
      // Numbers are masked: enough for someone to spot their own entry,
      // not enough to collect anyone else's.
      winners: draw.winners.map((w) => ({
        id: w.id,
        maskedMobile: maskMobile(w.mobile),
        prizeTitle: w.prizeTitle,
        position: w.position,
        winnerCount: winnerCountByPrize.get(w.prizeTitle) ?? 1,
      })),
    },
  });
}
