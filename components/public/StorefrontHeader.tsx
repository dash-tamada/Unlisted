"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import Link from "next/link";
import { Search, User, UserCircle, LogOut, ShieldCheck, Ticket, Briefcase } from "lucide-react";
import { cn } from "@/lib/cn";
import { isPortalRole } from "@/lib/permissions-constants";
import { LoginModal, type LoginResult } from "./LoginModal";
import { LocationSelector } from "./LocationSelector";
import { UnlisteddSymbol, UnlisteddWordmark } from "@/components/brand/UnlisteddLogo";
import { MazeMark } from "@/components/brand/MazeMark";
import { useScene, walkMaze } from "@/components/motion/scene";
import type { StorefrontLocation } from "@/lib/public-campaigns";

type Me = {
  signedIn: boolean;
  // Null for an email+password account (no phone); email is shown instead.
  mobile?: string | null;
  email?: string | null;
  name?: string | null;
  isAdmin?: boolean;
  isStaff?: boolean;
  /** Profile photo from /account — replaces the generic person icon in the
   *  avatar button once set. */
  photoUrl?: string | null;
  /** StaffUser.role when this number is also a staff account — decides
   *  whether the portal entry goes to /admin or /staff. */
  staffRole?: string | null;
};

/** Sticky glass nav bar for the storefront redesign — same behavior/data as
 *  before (controlled search when the page has an event list to filter,
 *  standalone "Enter routes to /events?q=" otherwise; optional location
 *  filter row; profile menu with My Bookings/Admin Panel/Staff Portal/Sign
 *  out), just restyled to match the current Stitch visual language. Uses
 *  the flat surface/on-surface/primary tokens from tailwind.config.ts,
 *  which /admin and /staff never reference. */
export function StorefrontHeader({
  query: controlledQuery,
  onQueryChange,
  locations,
  selectedLocation,
  onLocationChange,
}: {
  query?: string;
  onQueryChange?: (value: string) => void;
  locations?: StorefrontLocation[];
  selectedLocation?: string | null;
  onLocationChange?: (name: string | null) => void;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const headerRef = useRef<HTMLElement | null>(null);
  // The symbol fills in along its own walls as the page is read.
  const brandRef = useScene<HTMLAnchorElement>("page", walkMaze);
  const [me, setMe] = useState<Me>({ signedIn: false });
  const [loginOpen, setLoginOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [standaloneQuery, setStandaloneQuery] = useState("");

  const standalone = onQueryChange === undefined;
  const query = standalone ? standaloneQuery : controlledQuery || "";
  const setQuery = standalone ? setStandaloneQuery : onQueryChange!;

  async function loadMe() {
    try {
      const res = await fetch("/api/public/auth/me");
      const data = await res.json();
      setMe(data);
    } catch {
      setMe({ signedIn: false });
    }
  }

  useEffect(() => {
    loadMe();
  }, []);

  // Steps aside on the way down so pinned scenes get the whole screen, and is
  // back the moment someone scrolls up. An open menu keeps it in place.
  useEffect(() => {
    const el = headerRef.current;
    if (!el) return;
    const root = document.documentElement;
    // Where the current direction of travel began. The header only answers to
    // a deliberate move, not the wobble of a trackpad or a thumb at rest.
    let turn = window.scrollY;
    let isAway = false;
    root.toggleAttribute("data-store", true);
    function set(away: boolean) {
      if (away === isAway) return;
      isAway = away;
      el!.toggleAttribute("data-away", away);
      root.toggleAttribute("data-header-away", away);
    }
    function onScroll() {
      const y = window.scrollY;
      if (menuOpen || y < 160) {
        set(false);
        turn = y;
      } else if (isAway ? y > turn : y < turn) turn = y;
      else if (Math.abs(y - turn) > (isAway ? 48 : 16)) {
        set(!isAway);
        turn = y;
      }
    }
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      set(false);
      root.removeAttribute("data-store");
    };
  }, [menuOpen]);

  async function handleSignOut() {
    await fetch("/api/public/auth/logout", { method: "POST" });
    setMenuOpen(false);
    setMe({ signedIn: false });
    router.push("/");
    router.refresh();
  }

  function handleProfileClick() {
    if (me.signedIn) {
      setMenuOpen((v) => !v);
    } else {
      setLoginOpen(true);
    }
  }

  // Signing in on the storefront and coming through here used to land
  // everyone on /staff, so a platform Admin added by mobile number saw only
  // the per-campaign staff portal — an empty "no events assigned" screen —
  // and had no route into /admin at all, since the "Admin Panel" entry above
  // keys off Customer.isAdmin, which those accounts don't have. The bridge
  // now returns the role and this routes on it, matching what
  // /staff/login already did.
  async function handleStaffPortal() {
    setMenuOpen(false);
    try {
      const res = await fetch("/api/public/auth/staff-bridge", { method: "POST" });
      if (!res.ok) {
        router.push("/staff/login");
        return;
      }
      const data = await res.json().catch(() => ({}) as { role?: string });
      // Falls back to the role from /me if the bridge response is unreadable,
      // then to /staff — never worse than the old behaviour.
      const role = data.role ?? me.staffRole;
      router.push(isPortalRole(role) ? "/admin/dashboard" : "/staff");
      router.refresh();
    } catch {
      router.push("/staff/login");
    }
  }

  // A staff account whose home is /admin gets the entry labelled for where
  // it actually goes; anyone else still sees "Staff Portal".
  const portalAccount = isPortalRole(me.staffRole);

  function renderSearchInput(size: "compact" | "full") {
    return (
      <div className={cn("relative w-full", size === "full" ? "max-w-[420px]" : "")}>
        <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-on-surface-variant" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (standalone && e.key === "Enter" && query.trim()) {
              router.push(`/events?q=${encodeURIComponent(query.trim())}`);
            }
          }}
          placeholder="Search events, artists, venues…"
          className="h-11 w-full rounded-sm border border-glass-stroke bg-surface-container-lowest/40 py-2 pl-10 pr-4 font-ui text-body-sm text-on-surface placeholder:text-on-surface-variant/50 transition-colors duration-quick focus:border-primary/70 focus:bg-surface-container-lowest/70 focus:outline-none"
        />
      </div>
    );
  }

  function renderProfileButton() {
    return (
      <div className="relative shrink-0">
        <button
          onClick={handleProfileClick}
          aria-label={me.signedIn ? me.name || "Account" : "Sign In"}
          className={cn(
            "flex items-center justify-center overflow-hidden rounded-full transition-transform active:scale-95",
            me.signedIn
              ? "h-11 w-11 bg-surface-container-high text-primary border border-glass-stroke"
              : "h-11 gap-2 rounded-sm border border-primary/60 px-5 text-primary eyebrow !tracking-[0.28em] transition-colors duration-quick hover:bg-primary hover:text-on-primary"
          )}
        >
          {me.signedIn ? (
            me.photoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={me.photoUrl} alt="" className="h-full w-full object-cover" />
            ) : (
              <User className="h-5 w-5" />
            )
          ) : (
            "Sign In"
          )}
        </button>

        {menuOpen && me.signedIn && (
          <div className="glass-panel absolute right-0 top-14 z-50 w-56 rounded-xl p-2 text-on-surface shadow-2xl">
            <div className="px-3 py-2 text-xs text-on-surface-variant">
              {me.name ? (
                <>
                  <span className="block truncate font-medium text-on-surface">{me.name}</span>
                  <span className="block truncate">{me.mobile ? `+91 ${me.mobile}` : me.email}</span>
                </>
              ) : (
                <>
                  Signed in as{" "}
                  <span className="font-medium text-on-surface">
                    {me.mobile ? `+91 ${me.mobile}` : me.email ?? "your account"}
                  </span>
                </>
              )}
            </div>
            <button
              onClick={() => {
                setMenuOpen(false);
                router.push("/account");
              }}
              className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-on-surface hover:bg-white/[0.06]"
            >
              <UserCircle className="h-4 w-4" /> My Profile
            </button>
            <button
              onClick={() => {
                setMenuOpen(false);
                router.push("/bookings");
              }}
              className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-on-surface hover:bg-white/[0.06]"
            >
              <Ticket className="h-4 w-4" /> My Bookings
            </button>
            {me.isAdmin && (
              <button
                onClick={() => {
                  setMenuOpen(false);
                  router.push("/admin/dashboard");
                }}
                className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-on-surface hover:bg-white/[0.06]"
              >
                <ShieldCheck className="h-4 w-4" /> Admin Panel
              </button>
            )}
            {me.isStaff && !(me.isAdmin && portalAccount) && (
              <button
                onClick={handleStaffPortal}
                className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-on-surface hover:bg-white/[0.06]"
              >
                {portalAccount ? (
                  <>
                    <ShieldCheck className="h-4 w-4" /> Admin Panel
                  </>
                ) : (
                  <>
                    <Briefcase className="h-4 w-4" /> Staff Portal
                  </>
                )}
              </button>
            )}
            <button
              onClick={handleSignOut}
              className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-error hover:bg-error/10"
            >
              <LogOut className="h-4 w-4" /> Sign out
            </button>
          </div>
        )}
      </div>
    );
  }

  const hasLocations = !!locations && locations.length > 0;

  return (
    <>
      <header ref={headerRef} className="site-header sticky top-0 z-40 border-b border-glass-stroke bg-background">
        {/* Phone gutter is px-4, matching every content section below
            (EventRail, BrowseByVibe, the search grid). It used to be
            px-margin-mobile — a 24px token — against 16px sections, so the
            search bar and location sat 8px inboard of every heading and card
            on the page. That reads as the whole page being slightly out of
            true with its own header. */}
        <div className="mx-auto flex h-20 max-w-7xl items-center gap-3 px-4 md:gap-4 md:px-6">
          {/* The mark leads the row at every width. On a phone only the icon
              shows — the wordmark beside it would take a third of the row
              away from the location picker to repeat what the icon already
              says. It doubles as the home link, which is the one navigation
              affordance people look for in the top-left without being told. */}
          {/* UNLISTEDD maze symbol (the brand book's secondary identity
              unit, for tight spaces), with the wordmark beside it from sm
              up, both in ivory. Gold then walks through the symbol with
              scroll progress, and on hover. */}
          <Link ref={brandRef} href="/" className="brand-link flex shrink-0 items-center gap-2.5" aria-label="UNLISTEDD home">
            <span className="relative block">
              <UnlisteddSymbol className="h-10 w-auto md:h-11" />
              <MazeMark mode="progress" className="brand-link__fill h-full w-full" />
            </span>
            <UnlisteddWordmark className="hidden h-[18px] w-auto sm:block" />
          </Link>

          {/* Phones: location on the top row, account beside it. */}
          {hasLocations && (
            <div className="min-w-0 flex-1 md:hidden">
              <LocationSelector
                locations={locations!}
                selected={selectedLocation ?? null}
                onChange={onLocationChange ?? (() => {})}
                variant="onGlass"
              />
            </div>
          )}

          <nav className="hidden items-center gap-7 pl-4 md:flex">
            {(
              [
                ["/", "Discover"],
                ["/events", "All Events"],
              ] as const
            ).map(([href, label]) => (
              <Link
                key={href}
                href={href}
                aria-current={pathname === href ? "page" : undefined}
                className={cn(
                  "eyebrow whitespace-nowrap border-b pb-1 transition-colors",
                  pathname === href
                    ? "border-primary text-primary"
                    : "border-transparent text-on-surface-variant hover:text-primary"
                )}
              >
                {label}
              </Link>
            ))}
          </nav>

          <div className="ml-auto hidden flex-1 items-center justify-end gap-4 md:flex">
            {hasLocations && (
              <div className="w-56 shrink-0">
                <LocationSelector
                  locations={locations!}
                  selected={selectedLocation ?? null}
                  onChange={onLocationChange ?? (() => {})}
                  variant="onGlass"
                />
              </div>
            )}
            {renderSearchInput("full")}
          </div>

          <div className="ml-auto flex items-center gap-2 md:ml-0">
            {renderProfileButton()}
            {/* No hamburger on phones any more: its only two entries,
                Discover and All Events, are now permanent destinations in
                the bottom tab bar. A menu button that duplicates the nav
                sitting two inches below it is just another thing to tap. */}
          </div>
        </div>

        {/* Mobile: search gets the whole second row now that location has
            moved up beside the account button. Same state and handlers as
            desktop — this is placement, not a second implementation. */}
        <div className="border-t border-glass-stroke px-4 pb-3 pt-3 md:hidden">
          {renderSearchInput("compact")}
        </div>
      </header>

      <LoginModal
        open={loginOpen}
        onClose={() => setLoginOpen(false)}
        onSignedIn={(result: LoginResult) => {
          setLoginOpen(false);
          // Optimistic, so the menu updates the instant the modal closes...
          setMe({ signedIn: true, ...result });
          // ...then reconciled against the server, which is the only place
          // staffRole comes from. Without this the portal entry would be
          // mislabelled and mis-routed until the next full page load.
          loadMe();
        }}
      />
    </>
  );
}
