"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import { formatEventDateIST } from "@/lib/ist-time";
import {
  ArrowRight,
  Clock,
  HelpCircle,
  Trophy,
  Calendar,
  UserPlus,
  ListChecks,
  Award,
  Gift,
  Check,
} from "lucide-react";
import { useMusic } from "./MusicProvider";
import { MusicControl } from "./MusicControl";
import { Accordion } from "./Accordion";
import { AutoplayVideo } from "./AutoplayVideo";
import { ReadMore } from "./ReadMore";
import { RewardCard } from "./RewardCard";
import { ContentCard, CardTitle } from "./ContentCard";
import { lightThemeGradient, lightAmbientPageBackground } from "@/lib/theme-gradient";

type Prize = { title: string; description?: string };
type FaqItem = { question: string; answer: string };
type FooterLink = { label: string; url: string };

const focusRing =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#521B2D]/50 focus-visible:ring-offset-2 focus-visible:ring-offset-[#FBF8F4]";

export function LandingScreen({
  code,
  name,
  logoUrl,
  organizerName,
  subtitle,
  description,
  themeColor,
  ctaText,
  estimatedMinutes,
  startDate,
  endDate,
  prizes,
  rules,
  faq,
  footerLinks,
  questionCount,
  campaignType = "QUIZ",
  mediaUrl,
  mediaType,
  musicUrl,
  musicDurationSeconds,
}: {
  code: string;
  name: string;
  logoUrl?: string | null;
  organizerName?: string | null;
  subtitle?: string | null;
  description?: string | null;
  themeColor?: string | null;
  ctaText?: string | null;
  estimatedMinutes?: number | null;
  startDate?: string | null;
  endDate?: string | null;
  prizes?: Prize[] | null;
  rules?: string[] | null;
  faq?: FaqItem[] | null;
  footerLinks?: FooterLink[] | null;
  questionCount?: number;
  campaignType?: "QUIZ" | "SPIN_WHEEL";
  mediaUrl: string | null;
  mediaType: "IMAGE" | "VIDEO" | null;
  musicUrl: string | null;
  musicDurationSeconds?: number | null;
}) {
  const router = useRouter();
  const music = useMusic();
  const heroCtaRef = useRef<HTMLDivElement | null>(null);
  const finalCtaRef = useRef<HTMLElement | null>(null);
  const [heroCtaVisible, setHeroCtaVisible] = useState(true);
  const [finalCtaVisible, setFinalCtaVisible] = useState(false);
  // Only show the floating mobile CTA while neither the hero's own button
  // nor the page's final "Ready to Participate?" button (right above the
  // footer) is on screen — otherwise it duplicates whichever one is visible.
  const showStickyCta = !heroCtaVisible && !finalCtaVisible;

  useEffect(() => {
    if (musicUrl) music.play(musicUrl, musicDurationSeconds);
    // Music intentionally keeps playing across landing + registration (or
    // stops on its own after musicDurationSeconds if one was set); it is
    // also stopped explicitly right before the quiz begins.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [musicUrl, musicDurationSeconds]);

  // The persistent mobile CTA bar is only useful while neither the hero's
  // nor the final section's own button is on screen — otherwise it just
  // duplicates whichever one is already visible.
  useEffect(() => {
    const heroEl = heroCtaRef.current;
    const finalEl = finalCtaRef.current;
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (entry.target === heroEl) setHeroCtaVisible(entry.isIntersecting);
        if (entry.target === finalEl) setFinalCtaVisible(entry.isIntersecting);
      }
    }, { threshold: 0 });
    if (heroEl) observer.observe(heroEl);
    if (finalEl) observer.observe(finalEl);
    return () => observer.disconnect();
  }, []);

  const hasPrizes = !!prizes && prizes.length > 0;
  const hasRules = !!rules && rules.length > 0;
  const hasFaq = !!faq && faq.length > 0;
  const hasFooterLinks = !!footerLinks && footerLinks.length > 0;
  const hasDescription = !!description && description.trim().length > 0;
  const cta = ctaText || "Start Participation";
  const dateLabel = formatDateRange(startDate, endDate);
  const isWheel = campaignType === "SPIN_WHEEL";

  const highlights = [
    estimatedMinutes ? { icon: Clock, label: "Duration", value: `${estimatedMinutes} min` } : null,
    // Question count only means anything for a quiz — a spin-wheel campaign
    // has no questions, so this card is left out for that type entirely
    // rather than showing a stray "0".
    !isWheel && questionCount ? { icon: HelpCircle, label: "Questions", value: `${questionCount}` } : null,
    hasPrizes
      ? { icon: Trophy, label: "Rewards", value: `${prizes!.length} ${prizes!.length === 1 ? "Prize" : "Prizes"}` }
      : null,
    { icon: Calendar, label: "Campaign Dates", value: dateLabel || "Ongoing" },
  ].filter(Boolean) as { icon: typeof Clock; label: string; value: string }[];

  const howItWorksSteps = isWheel
    ? [
        { icon: UserPlus, label: "Register" },
        { icon: ListChecks, label: "Spin the Wheel" },
        { icon: Award, label: "See Your Reward" },
      ]
    : [
        { icon: UserPlus, label: "Register" },
        { icon: ListChecks, label: "Take Quiz" },
        { icon: Award, label: "View Score" },
        ...(hasPrizes ? [{ icon: Gift, label: "Lucky Draw" }] : []),
      ];

  // Every module below the timeline is optional. Only the ones with real
  // content are added here, in the order the bento grid should show them —
  // so the grid naturally reflows instead of leaving gaps for missing data.
  const bentoModules: { key: string; id?: string; node: React.ReactNode }[] = [];
  if (hasDescription) {
    bentoModules.push({
      key: "about",
      node: (
        <AboutCard
          logoUrl={logoUrl}
          organizerName={organizerName}
          estimatedMinutes={estimatedMinutes}
          dateLabel={dateLabel}
          description={description!}
          mediaUrl={mediaUrl}
          mediaType={mediaType}
        />
      ),
    });
  }
  if (hasPrizes) {
    bentoModules.push({ key: "rewards", node: <RewardsCard prizes={prizes!} /> });
  }
  if (hasRules) {
    bentoModules.push({ key: "rules", id: "rules", node: <RulesCard rules={rules!} /> });
  }
  if (hasFaq) {
    bentoModules.push({ key: "faq", node: <FaqCard faq={faq!} /> });
  }

  function goToRegister() {
    // Dual-Screen Spin Wheel — carries `?display=<sessionId>&token=<joinToken>`
    // through to the register page when this visit started from a QR scan
    // (both params travel together — see StartScreen.tsx's fuller comment on
    // why `token` matters). Read off window.location rather than
    // useSearchParams for the same Suspense-boundary reason used elsewhere
    // in this app; a no-op for the overwhelming majority of visits, which
    // have no display param at all.
    const search = typeof window !== "undefined" ? new URLSearchParams(window.location.search) : null;
    const display = search?.get("display") || null;
    if (!display) {
      router.push(`/campaign/${code}/register`);
      return;
    }
    const token = search?.get("token");
    const qs = new URLSearchParams({ display, ...(token ? { token } : {}) });
    router.push(`/campaign/${code}/register?${qs.toString()}`);
  }

  function scrollToRules() {
    document.getElementById("rules")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  return (
    <div className="min-h-dvh bg-[#FBF8F4]">
      <div className="pointer-events-none fixed inset-x-0 top-0 z-30 flex justify-end p-4">
        <MusicControl />
      </div>

      {/* HERO — the uploaded artwork is laid out as a normal block above the
          text (not an absolutely-positioned background the text overlays),
          so the two can never collide regardless of the image's own baked-in
          composition or the length of the campaign name/subtitle. */}
      <section className="relative flex h-dvh w-full flex-col items-center justify-center overflow-hidden px-6 py-8 sm:py-10">
        <div className="absolute inset-0" style={{ background: lightThemeGradient(themeColor) }} />

        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
          className="relative z-10 mx-auto flex w-full max-w-5xl flex-col items-center text-center"
        >
          {mediaUrl && mediaType && (
            <div className="mb-4 flex w-full min-h-0 items-center justify-center sm:mb-5">
              {mediaType === "IMAGE" ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={mediaUrl}
                  alt={name}
                  className="max-h-[36vh] w-auto max-w-full rounded-2xl object-contain shadow-[0_26px_50px_-18px_rgba(150,55,10,0.35)] sm:max-h-[44vh]"
                />
              ) : (
                <AutoplayVideo
                  src={mediaUrl}
                  className="max-h-[36vh] w-auto max-w-full rounded-2xl object-contain shadow-[0_26px_50px_-18px_rgba(150,55,10,0.35)] sm:max-h-[44vh]"
                />
              )}
            </div>
          )}

          {logoUrl && (
            <div className="mb-3 h-7 w-7 overflow-hidden rounded-lg border border-mist-200 bg-white shadow-soft">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={logoUrl}
                alt={organizerName ? `${organizerName} logo` : "Campaign logo"}
                className="h-full w-full object-contain p-1"
              />
            </div>
          )}
          {/* The campaign name isn't rendered visibly here — when a
              logo/artwork is uploaded it already carries the campaign's
              full title, so a second rendered heading just duplicates it.
              Kept as a visually-hidden <h1> so the page still has a real,
              accessible/SEO heading. */}
          <h1 className="sr-only">{name}</h1>
          {subtitle && <p className="mt-2 max-w-sm text-balance text-sm text-ink-500 sm:text-base">{subtitle}</p>}

          {highlights.length > 0 && (
            <div className="mt-4 flex w-full max-w-sm flex-wrap justify-center gap-2.5 sm:max-w-none sm:gap-3">
              {highlights.map((h, i) => (
                <div
                  key={i}
                  className="flex w-[calc(50%-0.3125rem)] items-center gap-2.5 rounded-lg border border-mist-200 bg-white px-3 py-2.5 text-left shadow-soft sm:w-40"
                >
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-[#521B2D]/10 text-[#521B2D]">
                    <h.icon className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-[13px] font-semibold text-ink-900">{h.value}</p>
                    <p className="truncate text-[10.5px] text-ink-500">{h.label}</p>
                  </div>
                </div>
              ))}
            </div>
          )}

          <div ref={heroCtaRef} className="mt-5 flex flex-col items-center gap-2.5 sm:flex-row">
            <button
              onClick={goToRegister}
              className={`group flex min-h-[52px] items-center gap-2.5 rounded-full bg-[#521B2D] px-8 py-3.5 text-[15px] font-semibold text-white shadow-[0_14px_28px_-10px_rgba(226,80,46,0.55)] transition-all duration-150 hover:bg-[#3d1321] active:scale-[0.98] ${focusRing}`}
            >
              {cta}
              <ArrowRight className="h-4 w-4 transition-transform duration-150 group-hover:translate-x-0.5" />
            </button>
            {hasRules && (
              <button
                onClick={scrollToRules}
                className={`rounded-md px-3 py-2 text-sm font-medium text-ink-500 transition-colors hover:text-ink-900 ${focusRing}`}
              >
                Campaign Rules
              </button>
            )}
          </div>
        </motion.div>
      </section>

      {/* Everything below the hero shares one continuous, gently lit backdrop
          (soft theme-color glows over near-black) instead of alternating
          flat bands, so the page reads as one connected space while
          scrolling rather than a stack of disconnected sections. */}
      <div style={{ background: lightAmbientPageBackground(themeColor) }}>
        {/* HOW IT WORKS — horizontal timeline with connecting lines. */}
        <section className="border-t border-mist-200 px-6 py-14 sm:py-16">
          <div className="mx-auto max-w-2xl">
            <h2 className="text-center font-editorial text-lg font-bold uppercase tracking-wide text-ink-900 sm:text-xl">
              How It Works
            </h2>
            <div className="mt-9 flex items-start">
              {howItWorksSteps.map((step, i) => (
                <div key={step.label} className="flex flex-1 items-start last:flex-none">
                  <div className="flex flex-col items-center text-center">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#521B2D]/10 text-[#521B2D] sm:h-11 sm:w-11">
                      <step.icon className="h-4.5 w-4.5 sm:h-5 sm:w-5" />
                    </div>
                    <p className="mt-2.5 max-w-[72px] text-[12.5px] font-medium leading-tight text-ink-900 sm:max-w-none sm:text-sm">
                      {step.label}
                    </p>
                  </div>
                  {i < howItWorksSteps.length - 1 && (
                    <div className="mx-1.5 mt-5 h-px flex-1 bg-mist-200 sm:mx-2 sm:mt-[22px]" />
                  )}
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* ABOUT / REWARDS / RULES / FAQ — one bento grid built from the same
            card component, instead of a vertical stack of differently-styled
            sections. Missing modules are simply left out of the array below,
            and if that leaves an odd one out, it spans the full row instead
            of leaving an empty cell beside it. */}
        {bentoModules.length > 0 && (
          <section className="border-t border-mist-200 px-6 py-16 sm:py-20">
            <div className="mx-auto grid max-w-5xl grid-cols-1 gap-5 sm:grid-cols-2">
              {bentoModules.map((m, i) => {
                const spanFull = bentoModules.length % 2 === 1 && i === bentoModules.length - 1;
                return (
                  <div key={m.key} id={m.id} className={spanFull ? "scroll-mt-6 sm:col-span-2" : "scroll-mt-6"}>
                    {m.node}
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* FINAL CTA — a dedicated conversion moment instead of the page
            just trailing off after FAQ, built from the same card shape as
            everything above it. */}
        <section ref={finalCtaRef} className="border-t border-mist-200 px-6 py-16 sm:py-20">
          <ContentCard className="mx-auto max-w-2xl text-center">
            <h2 className="font-editorial text-xl font-bold uppercase tracking-wide text-ink-900 sm:text-2xl">
              Ready to Participate?
            </h2>
            <p className="mx-auto mt-3 max-w-sm text-sm text-ink-500 sm:text-base">
              {isWheel
                ? estimatedMinutes
                  ? `Spin the wheel in less than ${estimatedMinutes} minutes and reveal your reward.`
                  : "Spin the wheel and reveal your reward."
                : estimatedMinutes
                  ? `Complete the quiz in less than ${estimatedMinutes} minutes${hasPrizes ? " and enter the lucky draw." : "."}`
                  : `Complete the quiz${hasPrizes ? " and enter the lucky draw." : "."}`}
            </p>
            <button
              onClick={goToRegister}
              className={`group mx-auto mt-6 flex min-h-[52px] items-center gap-2.5 rounded-full bg-[#521B2D] px-8 py-3.5 text-[15px] font-semibold text-white shadow-[0_14px_28px_-10px_rgba(226,80,46,0.55)] transition-all duration-150 hover:bg-[#3d1321] active:scale-[0.98] ${focusRing}`}
            >
              {cta}
              <ArrowRight className="h-4 w-4 transition-transform duration-150 group-hover:translate-x-0.5" />
            </button>
          </ContentCard>
        </section>

        {/* FOOTER */}
        <footer className="border-t border-mist-200 px-6 py-10 pb-24 sm:pb-10">
          <div className="mx-auto flex max-w-2xl flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2.5">
              {logoUrl && (
                <div className="h-6 w-6 shrink-0 overflow-hidden rounded-md border border-mist-200 bg-white">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={logoUrl} alt="" className="h-full w-full object-contain p-0.5" />
                </div>
              )}
              <span className="text-sm font-medium text-ink-900/80">{name}</span>
            </div>

            {hasFooterLinks && (
              <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
                {footerLinks!.map((link, i) => (
                  <a
                    key={i}
                    href={link.url}
                    target="_blank"
                    rel="noreferrer noopener"
                    className={`rounded text-xs font-medium text-ink-500 transition-colors hover:text-[#521B2D] ${focusRing}`}
                  >
                    {link.label}
                  </a>
                ))}
              </div>
            )}
          </div>
          <div className="mx-auto mt-6 max-w-2xl border-t border-mist-200 pt-5">
            <p className="text-xs text-ink-500/70">© UNLISTEDD</p>
          </div>
        </footer>
      </div>

      {/* Persistent mobile CTA so the primary action stays reachable while
          scrolling — only slides in once the hero's own button has scrolled
          out of view, so the two never show on screen at the same time. */}
      <div
        aria-hidden={!showStickyCta}
        className={`fixed inset-x-0 bottom-0 z-20 border-t border-mist-200 bg-white/95 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur-sm transition-transform duration-200 sm:hidden ${
          showStickyCta ? "translate-y-0" : "pointer-events-none translate-y-full"
        }`}
      >
        <button
          onClick={goToRegister}
          tabIndex={showStickyCta ? 0 : -1}
          className={`flex min-h-[48px] w-full items-center justify-center gap-2 rounded-full bg-[#521B2D] px-6 text-sm font-semibold text-white active:scale-[0.98] ${focusRing}`}
        >
          {cta}
          <ArrowRight className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}

/** Rich "About" card — summary, organizer, duration, logo, optional image. */
function AboutCard({
  logoUrl,
  organizerName,
  estimatedMinutes,
  dateLabel,
  description,
  mediaUrl,
  mediaType,
}: {
  logoUrl?: string | null;
  organizerName?: string | null;
  estimatedMinutes?: number | null;
  dateLabel: string | null;
  description: string;
  mediaUrl: string | null;
  mediaType: "IMAGE" | "VIDEO" | null;
}) {
  const meta = [
    organizerName ? { label: "Organizer", value: organizerName } : null,
    estimatedMinutes ? { label: "Duration", value: `${estimatedMinutes} min` } : null,
    dateLabel ? { label: "Dates", value: dateLabel } : null,
  ].filter(Boolean) as { label: string; value: string }[];

  return (
    <ContentCard>
      <div className="flex items-center gap-3">
        {logoUrl && (
          <div className="h-9 w-9 shrink-0 overflow-hidden rounded-lg border border-mist-200 bg-white">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={logoUrl} alt="" className="h-full w-full object-contain p-1" />
          </div>
        )}
        <CardTitle>About This Campaign</CardTitle>
      </div>

      {meta.length > 0 && (
        <div className="mt-4 flex flex-wrap gap-x-5 gap-y-1.5">
          {meta.map((m) => (
            <p key={m.label} className="text-xs text-ink-500">
              {m.label} <span className="text-ink-900">{m.value}</span>
            </p>
          ))}
        </div>
      )}

      <div className={mediaUrl && mediaType === "IMAGE" ? "mt-6 flex-1 sm:flex sm:items-start sm:gap-5" : "mt-6 flex-1"}>
        {mediaUrl && mediaType === "IMAGE" && (
          <div className="mb-4 hidden h-28 w-28 shrink-0 overflow-hidden rounded-xl border border-mist-200 sm:mb-0 sm:block">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={mediaUrl} alt="" className="h-full w-full object-cover" />
          </div>
        )}
        <ReadMore text={description} />
      </div>
    </ContentCard>
  );
}

/** Reward tiles inside a single card; the first prize gets a "Grand Prize" badge. */
function RewardsCard({ prizes }: { prizes: { title: string; description?: string }[] }) {
  return (
    <ContentCard>
      <CardTitle>Rewards</CardTitle>
      <div className="mt-5 flex flex-1 flex-col justify-center">
        <div className={prizes.length > 1 ? "grid grid-cols-1 gap-3 sm:grid-cols-2" : ""}>
          {prizes.map((p, i) => (
            <RewardCard key={i} title={p.title} description={p.description} badge={i === 0 ? "Grand Prize" : undefined} />
          ))}
        </div>
      </div>
    </ContentCard>
  );
}

/** First 3 rules shown directly; "View All Rules" only appears if there are more. */
function RulesCard({ rules }: { rules: string[] }) {
  const [expanded, setExpanded] = useState(false);
  const visible = expanded ? rules : rules.slice(0, 3);
  const hasMore = rules.length > 3;

  return (
    <ContentCard>
      <CardTitle>Rules</CardTitle>
      <div className="flex flex-1 flex-col justify-center">
        <ul className="mt-5 space-y-3">
          {visible.map((r, i) => (
            <li key={i} className="flex gap-2.5 text-sm leading-relaxed text-ink-700">
              <Check className="mt-0.5 h-4 w-4 shrink-0 text-success" />
              {r}
            </li>
          ))}
        </ul>
        {hasMore && (
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className={`mt-4 self-start rounded text-sm font-medium text-ink-500 transition-colors hover:text-ink-900 ${focusRing}`}
          >
            {expanded ? "Show fewer rules" : `View All Rules (${rules.length})`}
          </button>
        )}
      </div>
    </ContentCard>
  );
}

/** FAQ inside its own card — single-open accordion. */
function FaqCard({ faq }: { faq: { question: string; answer: string }[] }) {
  return (
    <ContentCard>
      <CardTitle>Frequently Asked Questions</CardTitle>
      <div className="mt-2 flex flex-1 flex-col justify-center">
        <Accordion items={faq.map((f) => ({ title: f.question, content: f.answer }))} />
      </div>
    </ContentCard>
  );
}

function formatDateRange(start?: string | null, end?: string | null): string | null {
  if (!start && !end) return null;
  const fmt = (iso: string) => formatEventDateIST(iso, "MMM d");
  if (start && end) return `${fmt(start)} – ${fmt(end)}`;
  return fmt(start || end!);
}
