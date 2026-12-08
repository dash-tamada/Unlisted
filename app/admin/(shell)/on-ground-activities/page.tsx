"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Search, Sparkles, HelpCircle, Disc3, ChevronRight, PlusCircle, CalendarPlus, Zap, SlidersHorizontal, ClipboardList, Gift, Users, Trash2 } from "lucide-react";
import { formatDateIST } from "@/lib/ist-time";
import { Input } from "@/components/ui/Input";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { Toggle } from "@/components/ui/Toggle";
import { ACTIVITY_CATEGORIES, DEFAULT_ACTIVITY_CATEGORY, type ActivityCategoryKey } from "@/lib/activity-categories";

// On Ground Activities lists ONLY the activities that have been set up —
// events someone added via "Add to Event", plus standalone activities that
// belong to no event at all. It is deliberately not a mirror of the Events
// list: an event with no activity never appears here until it is added.
type Activity = {
  id: string;
  name: string;
  code: string;
  status: "DRAFT" | "LIVE";
  type: "QUIZ" | "SPIN_WHEEL" | null;
  competitionEnabled: boolean;
  standaloneActivity: boolean;
  activityCategory: string;
  activityEnabled: boolean;
  venue: string | null;
  city: string | null;
  participantCount: number;
  questionCount: number;
};

type AvailableEvent = {
  id: string;
  name: string;
  code: string;
  status: "DRAFT" | "LIVE";
  venue: string | null;
  city: string | null;
};

type DrawRow = {
  id: string;
  name: string;
  code: string;
  status: "SCHEDULED" | "DRAWN" | "STOPPED";
  drawAt: string;
  formId: string;
  formName: string;
  entrantCount: number;
  prizeCount: number;
  winnerSlots: number;
  winnerCount: number;
};

type RegistrationFormRow = {
  id: string;
  name: string;
  code: string;
  expiresAt: string | null;
  createdAt: string;
  submissionCount: number;
};

const TYPE_LABEL: Record<"QUIZ" | "SPIN_WHEEL", string> = {
  QUIZ: "Quiz",
  SPIN_WHEEL: "Spin the Wheel",
};

export default function OnGroundActivitiesPage() {
  const router = useRouter();
  const [activities, setActivities] = useState<Activity[] | null>(null);
  const [category, setCategory] = useState<ActivityCategoryKey>(DEFAULT_ACTIVITY_CATEGORY);
  const [query, setQuery] = useState("");
  const [error, setError] = useState<string | null>(null);

  // Soft-delete an activity/competition. Requires the admin to type the
  // DELETE keyword to confirm — the collected participant data stays in
  // Master Data (which reads through participant.campaign, not the listing
  // scope that filters out deletedAt rows).
  const [pendingActivityDelete, setPendingActivityDelete] = useState<Activity | null>(null);
  const [deleteKeyword, setDeleteKeyword] = useState("");
  const [deletingActivity, setDeletingActivity] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const DELETE_KEYWORD = "DELETE";

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/activities");
      // Parse defensively — an unhandled 500 can come back as a non-JSON
      // error page, which would otherwise leave this stuck on "Loading…".
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(data?.error || "Could not load on ground activities.");
        setActivities([]);
        return;
      }
      setError(null);
      setActivities(data?.activities || []);
    } catch {
      setError("Could not load activities — check your connection and try again.");
      setActivities([]);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function confirmActivityDelete() {
    if (!pendingActivityDelete) return;
    if (deleteKeyword.trim().toUpperCase() !== DELETE_KEYWORD) {
      setDeleteError(`Type ${DELETE_KEYWORD} to confirm.`);
      return;
    }
    setDeletingActivity(true);
    setDeleteError(null);
    try {
      const res = await fetch(`/api/campaigns/${pendingActivityDelete.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ softDelete: true }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setDeleteError(data?.error || "Could not delete this activity.");
        return;
      }
      setPendingActivityDelete(null);
      setDeleteKeyword("");
      await load();
    } catch {
      setDeleteError("Could not delete — check your connection and try again.");
    } finally {
      setDeletingActivity(false);
    }
  }

  // ---- Registrations: named, shareable forms ----
  const [forms, setForms] = useState<RegistrationFormRow[] | null>(null);

  const loadForms = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/registration-forms");
      const d = await res.json().catch(() => null);
      setForms(d?.forms || []);
    } catch {
      setForms([]);
    }
  }, []);

  useEffect(() => {
    loadForms();
  }, [loadForms]);

  // ---- Lucky Draw ----
  const [draws, setDraws] = useState<DrawRow[] | null>(null);

  const loadDraws = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/lucky-draws");
      const d = await res.json().catch(() => null);
      setDraws(d?.draws || []);
    } catch {
      setDraws([]);
    }
  }, []);

  useEffect(() => {
    loadDraws();
  }, [loadDraws]);

  // ---- New lucky draw ----
  const [drawModalOpen, setDrawModalOpen] = useState(false);
  const [drawFormId, setDrawFormId] = useState("");
  const [drawName, setDrawName] = useState("");
  const [drawAt, setDrawAt] = useState("");
  const [creatingDraw, setCreatingDraw] = useState(false);
  const [drawError, setDrawError] = useState<string | null>(null);

  // A form can only back one draw, so the picker offers the ones that
  // don't already have one.
  const drawableForms = useMemo(
    () => (forms ?? []).filter((f) => !(draws ?? []).some((d) => d.formId === f.id)),
    [forms, draws]
  );

  async function createDraw() {
    setCreatingDraw(true);
    setDrawError(null);
    try {
      const res = await fetch("/api/admin/lucky-draws", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          formId: drawFormId,
          name: drawName.trim(),
          drawAt: drawAt ? `${drawAt}:00+05:30` : "",
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setDrawError(data.error || "Could not create this draw.");
        return;
      }
      setDrawModalOpen(false);
      setDrawFormId("");
      setDrawName("");
      setDrawAt("");
      router.push(`/admin/on-ground-activities/draws/${data.draw.id}`);
    } finally {
      setCreatingDraw(false);
    }
  }

  // Activities are fetched once and grouped here rather than re-fetched per
  // tab, so the counts on the tabs stay honest without N requests.
  const inCategory = useMemo(
    () => (activities ?? []).filter((a) => a.activityCategory === category),
    [activities, category]
  );

  const countByCategory = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const a of activities ?? []) counts[a.activityCategory] = (counts[a.activityCategory] ?? 0) + 1;
    return counts;
  }, [activities]);

  const filtered = useMemo(() => {
    const q = query.toLowerCase();
    return inCategory.filter((a) => a.name.toLowerCase().includes(q) || a.code.toLowerCase().includes(q));
  }, [inCategory, query]);

  const activeCategory = ACTIVITY_CATEGORIES.find((c) => c.key === category) ?? ACTIVITY_CATEGORIES[0];


  // ---- New registration form ----
  const [formModalOpen, setFormModalOpen] = useState(false);
  const [formName, setFormName] = useState("");
  const [formExpiry, setFormExpiry] = useState("");
  const [creatingForm, setCreatingForm] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [luckyDrawEnabled, setLuckyDrawEnabled] = useState(false);
  const [luckyDrawAt, setLuckyDrawAt] = useState("");

  async function createForm() {
    setCreatingForm(true);
    setFormError(null);
    try {
      const res = await fetch("/api/admin/registration-forms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        // The picker is IST wall-clock; +05:30 says so explicitly rather
        // than letting the server infer the browser's zone.
        body: JSON.stringify({
          name: formName.trim(),
          expiresAt: formExpiry ? `${formExpiry}:00+05:30` : null,
          luckyDrawEnabled,
          luckyDrawAt: luckyDrawAt ? `${luckyDrawAt}:00+05:30` : null,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setFormError(data.error || "Could not create this form.");
        return;
      }
      setFormModalOpen(false);
      setFormName("");
      setFormExpiry("");
      setLuckyDrawEnabled(false);
      setLuckyDrawAt("");
      loadDraws();
      router.push(`/admin/on-ground-activities/forms/${data.form.id}`);
    } finally {
      setCreatingForm(false);
    }
  }

  // ---- Add to Event: search real events that don't have an activity yet ----
  const [addOpen, setAddOpen] = useState(false);
  const [eventQuery, setEventQuery] = useState("");
  const [eventResults, setEventResults] = useState<AvailableEvent[] | null>(null);
  const [attaching, setAttaching] = useState<string | null>(null);
  const [addError, setAddError] = useState<string | null>(null);

  useEffect(() => {
    if (!addOpen) return;
    let cancelled = false;
    // Debounced so typing doesn't fire a request per keystroke.
    const t = setTimeout(async () => {
      try {
        const res = await fetch(`/api/activities/available?q=${encodeURIComponent(eventQuery)}`);
        const data = await res.json().catch(() => null);
        if (cancelled) return;
        setEventResults(res.ok ? data?.campaigns || [] : []);
        if (!res.ok) setAddError(data?.error || "Could not search events.");
      } catch {
        if (!cancelled) setEventResults([]);
      }
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [addOpen, eventQuery]);

  async function attachToEvent(id: string) {
    setAttaching(id);
    setAddError(null);
    try {
      // Adding an event here is exactly "switch this event's activity on" —
      // the same field the setup screen toggles, so nothing about the event
      // itself changes.
      const res = await fetch(`/api/campaigns/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          activityEnabled: true,
          activityCategory: category,
          // Competition's own switch — only meaningful for that category.
          ...(category === "COMPETITION" ? { competitionEnabled: true } : {}),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setAddError(data.error || "Could not add this event.");
        return;
      }
      setAddOpen(false);
      router.push(`/admin/on-ground-activities/${id}`);
    } finally {
      setAttaching(null);
    }
  }

  // ---- New standalone activity ----
  const [newOpen, setNewOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [creating, setCreating] = useState(false);
  const [newError, setNewError] = useState<string | null>(null);

  async function createStandalone() {
    setCreating(true);
    setNewError(null);
    try {
      const res = await fetch("/api/activities", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: newName.trim(), category }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setNewError(data.error || "Could not create this activity.");
        return;
      }
      setNewOpen(false);
      setNewName("");
      router.push(`/admin/on-ground-activities/${data.activity.id}`);
    } finally {
      setCreating(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-ink-900">On Ground Activities</h1>
          <p className="mt-1 text-sm text-ink-500">
            Experiences run at the venue — attached to an event, or standing on their own.
          </p>
        </div>
        <Link
          href="/admin/on-ground-activities/walk-ins"
          className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-mist-200 px-3.5 py-2 text-xs font-semibold text-ink-700 hover:bg-mist-50"
        >
          <Users className="h-3.5 w-3.5" /> Walk-ins
        </Link>
        {/* Each category gets the action that means something for it: a
            Competition is added to an event or created standalone, a
            Registration form is built from scratch. */}
        {activeCategory.mode === "FORMS" && (
          <Button onClick={() => { setFormModalOpen(true); setFormError(null); }}>
            <SlidersHorizontal className="h-4 w-4" /> Custom
          </Button>
        )}
        {activeCategory.mode === "DRAWS" && (
          <Button onClick={() => { setDrawModalOpen(true); setDrawError(null); }}>
            <Gift className="h-4 w-4" /> New Draw
          </Button>
        )}
        {activeCategory.mode === "LIST" && (
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" onClick={() => { setAddOpen(true); setEventQuery(""); setAddError(null); }}>
              <CalendarPlus className="h-4 w-4" /> Add to Event
            </Button>
            <Button onClick={() => { setNewOpen(true); setNewError(null); }}>
              <PlusCircle className="h-4 w-4" /> New Activity
            </Button>
          </div>
        )}
      </div>

      {error && <div className="rounded-xl bg-danger/10 px-4 py-3 text-sm text-danger">{error}</div>}

      {/* Activity categories. Driven entirely by ACTIVITY_CATEGORIES — adding
          a type there adds a tab here, with no change to this file. */}
      <div className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
        <div className="flex w-fit gap-1 rounded-xl bg-mist-100 p-1">
          {ACTIVITY_CATEGORIES.map((c) => (
            <button
              key={c.key}
              onClick={() => { setCategory(c.key); setQuery(""); }}
              className={`flex shrink-0 items-center gap-2 whitespace-nowrap rounded-lg px-4 py-2 text-sm font-medium transition-colors ${
                category === c.key ? "bg-white text-ink-900 shadow-soft" : "text-ink-500 hover:text-ink-800"
              }`}
            >
              {c.label}
              {activities && c.mode === "LIST" && (
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[11px] font-semibold ${
                    category === c.key ? "bg-mist-100 text-ink-600" : "bg-white/70 text-ink-500"
                  }`}
                >
                  {countByCategory[c.key] ?? 0}
                </span>
              )}
            </button>
          ))}
        </div>
      </div>

      {activeCategory.mode === "DRAWS" ? (
        draws === null ? (
          <div className="py-20 text-center text-sm text-ink-500">Loading…</div>
        ) : draws.length === 0 ? (
          <div className="rounded-xl2 border border-dashed border-mist-300 bg-white px-6 py-16 text-center">
            <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-mist-100 text-ink-500">
              <Gift className="h-5 w-5" />
            </span>
            <p className="mt-4 text-sm font-semibold text-ink-900">No lucky draws yet</p>
            <p className="mx-auto mt-1 max-w-md text-sm text-ink-500">{activeCategory.blurb}</p>
            <div className="mt-5 flex justify-center">
              <Button onClick={() => { setDrawModalOpen(true); setDrawError(null); }}>
                <Gift className="h-4 w-4" /> New Draw
              </Button>
            </div>
          </div>
        ) : (
          <div className="overflow-hidden rounded-xl2 border border-mist-200 bg-white">
            {draws.map((d, i) => (
              <Link
                key={d.id}
                href={`/admin/on-ground-activities/draws/${d.id}`}
                className={`flex items-center gap-4 px-5 py-4 transition-colors hover:bg-mist-50 ${
                  i > 0 ? "border-t border-mist-200" : ""
                }`}
              >
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-brand-500 text-white">
                  <Gift className="h-4.5 w-4.5" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="truncate text-sm font-semibold text-ink-900">{d.name}</p>
                    <Badge tone={d.status === "STOPPED" ? "danger" : d.status === "DRAWN" ? "live" : "gold"}>
                      {d.status === "STOPPED" ? "Stopped" : d.status === "DRAWN" ? "Drawn" : "Scheduled"}
                    </Badge>
                  </div>
                  <p className="mt-0.5 truncate text-[11px] text-ink-500">
                    From {d.formName} · {formatDateIST(d.drawAt)}
                  </p>
                </div>
                <div className="hidden shrink-0 gap-6 sm:flex">
                  <div className="text-center">
                    <p className="text-[11px] text-ink-500">Entrants</p>
                    <p className="text-sm font-semibold text-ink-900">{d.entrantCount}</p>
                  </div>
                  <div className="text-center">
                    <p className="text-[11px] text-ink-500">Winners</p>
                    <p className="text-sm font-semibold text-ink-900">
                      {d.status === "DRAWN" ? d.winnerCount : d.winnerSlots}
                    </p>
                  </div>
                </div>
                <ChevronRight className="h-4 w-4 shrink-0 text-ink-500/60" />
              </Link>
            ))}
          </div>
        )
      ) : activeCategory.mode === "FORMS" ? (
        forms === null ? (
          <div className="py-20 text-center text-sm text-ink-500">Loading…</div>
        ) : forms.length === 0 ? (
          <div className="rounded-xl2 border border-dashed border-mist-300 bg-white px-6 py-16 text-center">
            <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-mist-100 text-ink-500">
              <Zap className="h-5 w-5" />
            </span>
            <p className="mt-4 text-sm font-semibold text-ink-900">No {activeCategory.label.toLowerCase()} yet</p>
            <p className="mx-auto mt-1 max-w-md text-sm text-ink-500">{activeCategory.blurb}</p>
            <div className="mt-5 flex justify-center">
              <Button onClick={() => { setFormModalOpen(true); setFormError(null); }}>
                <SlidersHorizontal className="h-4 w-4" /> Custom
              </Button>
            </div>
          </div>
        ) : (
          <div className="overflow-hidden rounded-xl2 border border-mist-200 bg-white">
            {forms.map((f, i) => {
              const expired = !!f.expiresAt && new Date(f.expiresAt).getTime() <= Date.now();
              return (
                <Link
                  key={f.id}
                  href={`/admin/on-ground-activities/forms/${f.id}`}
                  className={`flex items-center gap-4 px-5 py-4 transition-colors hover:bg-mist-50 ${
                    i > 0 ? "border-t border-mist-200" : ""
                  }`}
                >
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-brand-500 text-white">
                    <ClipboardList className="h-4.5 w-4.5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="truncate text-sm font-semibold text-ink-900">{f.name}</p>
                      <Badge tone={expired ? "danger" : "live"}>{expired ? "Closed" : "Open"}</Badge>
                    </div>
                    <p className="mt-0.5 truncate font-mono text-[11px] text-ink-500">
                      {f.code}
                      {f.expiresAt
                        ? ` · ${expired ? "closed" : "closes"} ${formatDateIST(f.expiresAt)}`
                        : " · no expiry"}
                    </p>
                  </div>
                  <div className="hidden shrink-0 text-center sm:block">
                    <p className="text-[11px] text-ink-500">Responses</p>
                    <p className="text-sm font-semibold text-ink-900">{f.submissionCount}</p>
                  </div>
                  <ChevronRight className="h-4 w-4 shrink-0 text-ink-500/60" />
                </Link>
              );
            })}
          </div>
        )
      ) : (
      <>
      {inCategory.length > 0 && (
        <div className="relative">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-500/50" />
          <Input
            placeholder="Search activities by name or code…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="pl-10"
          />
        </div>
      )}

      {!activities ? (
        <div className="py-20 text-center text-sm text-ink-500">Loading activities…</div>
      ) : inCategory.length === 0 ? (
        <div className="rounded-xl2 border border-dashed border-mist-300 bg-white px-6 py-16 text-center">
          <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-mist-100 text-ink-500">
            <Zap className="h-5 w-5" />
          </span>
          <p className="mt-4 text-sm font-semibold text-ink-900">No {activeCategory.label.toLowerCase()} yet</p>
          <p className="mx-auto mt-1 max-w-md text-sm text-ink-500">{activeCategory.blurb}</p>
          <p className="mx-auto mt-2 max-w-md text-xs text-ink-500">{activeCategory.setupHint}</p>
          <div className="mt-5 flex flex-wrap justify-center gap-2">
            <Button variant="secondary" onClick={() => { setAddOpen(true); setEventQuery(""); }}>
              <CalendarPlus className="h-4 w-4" /> Add to Event
            </Button>
            <Button onClick={() => setNewOpen(true)}>
              <PlusCircle className="h-4 w-4" /> New Activity
            </Button>
          </div>
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-xl2 border border-dashed border-mist-300 bg-white py-20 text-center">
          <p className="text-sm text-ink-500">No activities match your search.</p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl2 border border-mist-200 bg-white">
          {filtered.map((a, i) => {
            const TypeIcon = a.type === "SPIN_WHEEL" ? Disc3 : a.type === "QUIZ" ? HelpCircle : Sparkles;
            return (
              <div
                key={a.id}
                className={`flex items-center gap-4 px-5 py-4 transition-colors hover:bg-mist-50 ${
                  i > 0 ? "border-t border-mist-200" : ""
                }`}
              >
                <Link
                  href={`/admin/on-ground-activities/${a.id}`}
                  className="flex min-w-0 flex-1 items-center gap-4"
                >
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-brand-500 text-white">
                  <TypeIcon className="h-4.5 w-4.5" />
                </span>

                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="truncate text-sm font-semibold text-ink-900">{a.name}</p>
                    <Badge tone={a.status === "LIVE" ? "live" : "draft"}>{a.status === "LIVE" ? "Live" : "Draft"}</Badge>
                    {a.type ? <Badge tone="neutral">{TYPE_LABEL[a.type]}</Badge> : <Badge tone="gold">Type not chosen</Badge>}
                    {a.standaloneActivity && <Badge tone="draft">Standalone</Badge>}
                  </div>
                  <p className="mt-0.5 truncate font-mono text-[11px] text-ink-500">
                    {a.code}
                    {a.venue ? ` · ${a.venue}` : ""}
                    {a.city ? `, ${a.city}` : ""}
                  </p>
                </div>

                <div className="hidden shrink-0 gap-6 sm:flex">
                  <div className="text-center">
                    <p className="text-[11px] text-ink-500">Participants</p>
                    <p className="text-sm font-semibold text-ink-900">{a.participantCount}</p>
                  </div>
                  <div className="text-center">
                    <p className="text-[11px] text-ink-500">Questions</p>
                    <p className="text-sm font-semibold text-ink-900">{a.questionCount}</p>
                  </div>
                </div>
                </Link>

                <button
                  type="button"
                  onClick={() => { setPendingActivityDelete(a); setDeleteKeyword(""); setDeleteError(null); }}
                  title="Delete"
                  className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-ink-500 hover:bg-danger/10 hover:text-danger"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
                <ChevronRight className="h-4 w-4 shrink-0 text-ink-500/60" />
              </div>
            );
          })}
        </div>
      )}

      </>
      )}

      <Modal open={drawModalOpen} onClose={() => setDrawModalOpen(false)} title="New Lucky Draw">
        <p className="text-sm text-ink-600">
          Pick the registration form whose responses go into the draw, then set when it happens.
        </p>
        <div className="mt-4 space-y-3">
          <div>
            <label className="text-xs font-medium text-ink-600">Registration Form</label>
            <select
              value={drawFormId}
              onChange={(e) => setDrawFormId(e.target.value)}
              className="mt-1.5 h-10 w-full rounded-lg border border-mist-200 bg-white px-3 text-sm focus:border-ink-400 focus:outline-none"
            >
              <option value="">Select a form…</option>
              {drawableForms.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name} ({f.submissionCount} response{f.submissionCount === 1 ? "" : "s"})
                </option>
              ))}
            </select>
            {drawableForms.length === 0 && (
              <p className="mt-1 text-[11px] text-ink-500">
                Every form already has a draw — build a new registration form first.
              </p>
            )}
          </div>
          <div>
            <label className="text-xs font-medium text-ink-600">Draw Name — optional</label>
            <Input
              placeholder="Defaults to the form name"
              value={drawName}
              onChange={(e) => setDrawName(e.target.value)}
              className="mt-1.5"
            />
          </div>
          <div>
            <label className="text-xs font-medium text-ink-600">Draw Date &amp; Time (IST)</label>
            <input
              type="datetime-local"
              value={drawAt}
              onChange={(e) => setDrawAt(e.target.value)}
              className="mt-1.5 h-10 w-full rounded-lg border border-mist-200 px-3.5 text-sm focus:border-ink-400 focus:outline-none"
            />
          </div>
        </div>
        {drawError && <p className="mt-3 text-xs text-danger">{drawError}</p>}
        <div className="mt-6 flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setDrawModalOpen(false)}>Cancel</Button>
          <Button onClick={createDraw} loading={creatingDraw} disabled={!drawFormId || !drawAt}>
            Create Draw
          </Button>
        </div>
      </Modal>

      <Modal
        open={!!pendingActivityDelete}
        onClose={() => { if (!deletingActivity) { setPendingActivityDelete(null); setDeleteKeyword(""); setDeleteError(null); } }}
        title="Delete activity"
      >
        <p className="text-sm text-ink-600">
          This removes <span className="font-semibold text-ink-900">{pendingActivityDelete?.name}</span> from
          On Ground Activities and the events list. The participant and walk-in data it collected stays
          in Master Data.
        </p>
        <div className="mt-4">
          <label className="text-xs font-medium text-ink-600">
            Type <span className="font-mono font-semibold text-ink-900">{DELETE_KEYWORD}</span> to confirm
          </label>
          <Input
            autoFocus
            placeholder={DELETE_KEYWORD}
            value={deleteKeyword}
            onChange={(e) => { setDeleteKeyword(e.target.value); setDeleteError(null); }}
            className="mt-1.5"
          />
        </div>
        {deleteError && <p className="mt-3 text-xs text-danger">{deleteError}</p>}
        <div className="mt-6 flex justify-end gap-2">
          <Button
            variant="secondary"
            onClick={() => { setPendingActivityDelete(null); setDeleteKeyword(""); setDeleteError(null); }}
            disabled={deletingActivity}
          >
            Cancel
          </Button>
          <Button
            variant="danger"
            onClick={confirmActivityDelete}
            loading={deletingActivity}
            disabled={deleteKeyword.trim().toUpperCase() !== DELETE_KEYWORD}
          >
            Delete
          </Button>
        </div>
      </Modal>

      <Modal open={formModalOpen} onClose={() => setFormModalOpen(false)} title="New Registration Form">
        <p className="text-sm text-ink-600">
          Name it and set when it should close. You&apos;ll build the fields next, then share the link and QR.
        </p>
        <div className="mt-4 space-y-3">
          <div>
            <label className="text-xs font-medium text-ink-600">Form Name</label>
            <Input
              autoFocus
              placeholder="e.g. Forum Mall Sign-ups"
              value={formName}
              onChange={(e) => setFormName(e.target.value)}
              className="mt-1.5"
            />
          </div>
          <div>
            <label className="text-xs font-medium text-ink-600">Expires On (IST) — optional</label>
            <input
              type="datetime-local"
              value={formExpiry}
              onChange={(e) => setFormExpiry(e.target.value)}
              className="mt-1.5 h-10 w-full rounded-lg border border-mist-200 px-3.5 text-sm focus:border-ink-400 focus:outline-none"
            />
            <p className="mt-1 text-[11px] text-ink-500">Leave blank to keep the form open indefinitely.</p>
          </div>

          {/* Opted into here rather than later, because the draw's link has
              to exist before the first confirmation message goes out. */}
          <div className="rounded-xl border border-mist-200 p-4">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="flex items-center gap-2 text-sm font-medium text-ink-800">
                  <Gift className="h-4 w-4 text-ink-500" /> Lucky Draw
                </p>
                <p className="mt-0.5 text-xs text-ink-500">
                  Everyone who fills this form gets a link to the draw page with their confirmation.
                </p>
              </div>
              <Toggle checked={luckyDrawEnabled} onChange={setLuckyDrawEnabled} />
            </div>
            {luckyDrawEnabled && (
              <div className="mt-3">
                <label className="text-xs font-medium text-ink-600">Lucky Draw Date &amp; Time (IST)</label>
                <input
                  type="datetime-local"
                  value={luckyDrawAt}
                  onChange={(e) => setLuckyDrawAt(e.target.value)}
                  className="mt-1.5 h-10 w-full rounded-lg border border-mist-200 px-3.5 text-sm focus:border-ink-400 focus:outline-none"
                />
                <p className="mt-1 text-[11px] text-ink-500">
                  The draw link itself never expires — you stop it by hand when you&apos;re done.
                </p>
              </div>
            )}
          </div>
        </div>
        {formError && <p className="mt-3 text-xs text-danger">{formError}</p>}
        <div className="mt-6 flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setFormModalOpen(false)}>Cancel</Button>
          <Button onClick={createForm} loading={creatingForm} disabled={!formName.trim()}>
            Create Form
          </Button>
        </div>
      </Modal>

      <Modal open={addOpen} onClose={() => setAddOpen(false)} title={`Add ${activeCategory.label} to an Event`}>
        <p className="text-sm text-ink-600">
          Search your existing events. Picking one adds it to {activeCategory.label} and opens the setup.
        </p>
        <div className="relative mt-4">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-500/50" />
          <Input
            autoFocus
            placeholder="Search events by name or code…"
            value={eventQuery}
            onChange={(e) => setEventQuery(e.target.value)}
            className="pl-10"
          />
        </div>
        {addError && <p className="mt-3 text-xs text-danger">{addError}</p>}
        <div className="mt-3 max-h-72 overflow-y-auto rounded-xl border border-mist-200">
          {!eventResults ? (
            <p className="px-4 py-6 text-center text-sm text-ink-500">Searching…</p>
          ) : eventResults.length === 0 ? (
            <p className="px-4 py-6 text-center text-sm text-ink-500">
              No events without an activity match that search.
            </p>
          ) : (
            eventResults.map((e, i) => (
              <button
                key={e.id}
                type="button"
                disabled={!!attaching}
                onClick={() => attachToEvent(e.id)}
                className={`flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-mist-50 disabled:opacity-50 ${
                  i > 0 ? "border-t border-mist-200" : ""
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <p className="truncate text-sm font-medium text-ink-900">{e.name}</p>
                    <Badge tone={e.status === "LIVE" ? "live" : "draft"}>{e.status === "LIVE" ? "Live" : "Draft"}</Badge>
                  </div>
                  <p className="mt-0.5 truncate font-mono text-[11px] text-ink-500">
                    {e.code}
                    {e.venue ? ` · ${e.venue}` : ""}
                    {e.city ? `, ${e.city}` : ""}
                  </p>
                </div>
                <span className="shrink-0 text-xs font-semibold text-brand-600">
                  {attaching === e.id ? "Adding…" : "Add"}
                </span>
              </button>
            ))
          )}
        </div>
      </Modal>

      <Modal open={newOpen} onClose={() => setNewOpen(false)} title={`New ${activeCategory.label}`}>
        <p className="text-sm text-ink-600">
          For an activation that doesn&apos;t belong to any event — a mall roadshow, a stall at someone else&apos;s
          festival. It gets its own participant link and never appears as an event.
        </p>
        <div className="mt-4">
          <label className="text-xs font-medium text-ink-600">Activity Name</label>
          <Input
            autoFocus
            placeholder="e.g. Forum Mall Spin Wheel"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && newName.trim()) createStandalone();
            }}
            className="mt-1.5"
          />
        </div>
        {newError && <p className="mt-3 text-xs text-danger">{newError}</p>}
        <div className="mt-6 flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setNewOpen(false)}>
            Cancel
          </Button>
          <Button onClick={createStandalone} loading={creating} disabled={!newName.trim()}>
            Create Activity
          </Button>
        </div>
      </Modal>
    </div>
  );
}
