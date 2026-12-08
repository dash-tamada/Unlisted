"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, Upload, Download, Image as ImageIcon, X, Search, Users, Send, Check } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";

type EventOption = {
  id: string;
  name: string;
  code: string;
  status: string;
  startDate: string | null;
  organizationName: string | null;
  imageUrl: string | null;
};
type PickedContact = { name: string; mobile: string; source: string };
type PickerContact = { id: string; fullName: string; mobile: string; source: string };

const MESSAGE_MAX_LENGTH = 700;

type MessageKind = "EVENT_PROMO" | "PAYMENT_INFO";

/**
 * The "Run Campaign" flow — see prisma/schema.prisma's WhatsAppBroadcast doc
 * comment and app/api/admin/broadcasts/route.ts for the backend this posts
 * to. Assembles an audience from up to three sources (fresh upload, past-
 * event buyers, existing Master Data / own-org contacts), lets the
 * partner/admin pick which event the "Book Now" button promotes, and sends
 * immediately on submit — there's no separate "save as draft" step.
 */
export default function NewBroadcastPage() {
  const router = useRouter();

  const [name, setName] = useState("");
  // EVENT_PROMO: free-text message + Book Now button. PAYMENT_INFO: fixed
  // template wording, the uploaded poster carries the details, no button.
  const [kind, setKind] = useState<MessageKind>("EVENT_PROMO");
  const [events, setEvents] = useState<EventOption[] | null>(null);
  const [promotedCampaignId, setPromotedCampaignId] = useState("");
  const [messageText, setMessageText] = useState("");
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [imageUploading, setImageUploading] = useState(false);
  // True once the partner/admin has uploaded their own image for THIS
  // compose session — until then, the header image auto-follows whichever
  // event is picked as promotedCampaignId ("for image use event image").
  // Switching events while a custom image is in place leaves that custom
  // choice alone rather than silently swapping it out from under them.
  const [imageManuallySet, setImageManuallySet] = useState(false);

  const [audience, setAudience] = useState<Map<string, PickedContact>>(new Map());

  // Upload-a-sheet source
  const [uploading, setUploading] = useState(false);
  const [uploadMessage, setUploadMessage] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Past-events source
  const [selectedEventIds, setSelectedEventIds] = useState<Set<string>>(new Set());
  const [pullingBuyers, setPullingBuyers] = useState(false);

  // Existing / Master Data contacts source
  const [pickerQuery, setPickerQuery] = useState("");
  const [pickerResults, setPickerResults] = useState<PickerContact[] | null>(null);
  const [pickerSearching, setPickerSearching] = useState(false);
  const [pickerSelected, setPickerSelected] = useState<Set<string>>(new Set());

  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadEvents = useCallback(async () => {
    const res = await fetch("/api/admin/broadcasts/events");
    const data = await res.json().catch(() => null);
    if (res.ok) setEvents(data.events || []);
  }, []);

  useEffect(() => {
    loadEvents();
  }, [loadEvents]);

  // "For image use event image": whenever the promoted event changes (and
  // no one has manually uploaded their own image this session), the header
  // image follows that event's own poster automatically — including
  // clearing back to null if the newly-picked event has no image of its
  // own. Once a custom image is uploaded, this stops touching imageUrl
  // until "Use event image instead" is clicked (see handleImageChange /
  // the Remove button below).
  useEffect(() => {
    if (imageManuallySet) return;
    // Payment information needs its own poster — never auto-fill the event's.
    if (kind === "PAYMENT_INFO") {
      setImageUrl(null);
      return;
    }
    const event = (events || []).find((e) => e.id === promotedCampaignId);
    setImageUrl(event?.imageUrl ?? null);
  }, [promotedCampaignId, events, imageManuallySet, kind]);

  function addContacts(rows: { fullName?: string; name?: string; mobile: string; source: string }[]) {
    setAudience((prev) => {
      const next = new Map(prev);
      for (const r of rows) {
        const name = (r.fullName ?? r.name ?? "").trim();
        if (!next.has(r.mobile) || name) next.set(r.mobile, { mobile: r.mobile, name, source: r.source });
      }
      return next;
    });
  }

  function removeContact(mobile: string) {
    setAudience((prev) => {
      const next = new Map(prev);
      next.delete(mobile);
      return next;
    });
  }

  async function handleImageChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setImageUploading(true);
    setError(null);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const res = await fetch("/api/admin/broadcasts/upload-image", { method: "POST", body: formData });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Could not upload the image.");
        return;
      }
      setImageUrl(data.url);
      setImageManuallySet(true);
    } finally {
      setImageUploading(false);
    }
  }

  /** "Use event image instead" — drops the manual override so the header
   *  image goes back to following the promoted event's own poster (see the
   *  sync effect above). Distinct from just clearing imageUrl to null,
   *  which would leave the campaign with no image at all even if the
   *  selected event has a perfectly good one. */
  function useEventImageInstead() {
    setImageManuallySet(false);
  }

  async function handleSheetUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setUploadMessage(null);
    setError(null);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const res = await fetch("/api/admin/broadcasts/contacts/import", { method: "POST", body: formData });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || (data.details ? data.details.join(" ") : "Could not import that file."));
        return;
      }
      addContacts((data.rows || []).map((r: { fullName: string; mobile: string }) => ({ ...r, source: "Uploaded" })));
      setUploadMessage(`Added ${data.count} contact${data.count === 1 ? "" : "s"} from the file.`);
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  function toggleEventSelected(id: string) {
    setSelectedEventIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function pullBuyersFromSelectedEvents() {
    if (selectedEventIds.size === 0) return;
    setPullingBuyers(true);
    setError(null);
    try {
      const res = await fetch(`/api/admin/broadcasts/events/buyers?ids=${Array.from(selectedEventIds).join(",")}`);
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Could not load buyers for the selected events.");
        return;
      }
      addContacts(data.contacts || []);
    } finally {
      setPullingBuyers(false);
    }
  }

  async function searchExistingContacts() {
    setPickerSearching(true);
    setError(null);
    try {
      const res = await fetch(`/api/admin/broadcasts/contacts?q=${encodeURIComponent(pickerQuery)}`);
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Could not load contacts.");
        return;
      }
      setPickerResults(data.contacts || []);
    } finally {
      setPickerSearching(false);
    }
  }

  function togglePicked(id: string) {
    setPickerSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function addPickedContacts() {
    if (!pickerResults) return;
    const rows = pickerResults.filter((c) => pickerSelected.has(c.id));
    addContacts(rows);
    setPickerSelected(new Set());
  }

  async function send() {
    setError(null);
    if (!promotedCampaignId) {
      setError(kind === "PAYMENT_INFO" ? "Select the related event." : "Select which event this campaign should promote.");
      return;
    }
    if (kind === "EVENT_PROMO" && !messageText.trim()) {
      setError("Write a message first.");
      return;
    }
    if (kind === "PAYMENT_INFO" && !imageUrl) {
      setError("Upload the payment-information image first — it carries the details.");
      return;
    }
    if (audience.size === 0) {
      setError("Add at least one recipient — upload a sheet, or pick from past events / Master Data.");
      return;
    }
    setSending(true);
    try {
      const res = await fetch("/api/admin/broadcasts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim() || undefined,
          kind,
          promotedCampaignId,
          messageText: kind === "EVENT_PROMO" ? messageText.trim() : undefined,
          imageUrl,
          recipients: Array.from(audience.values()),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Could not send this campaign.");
        return;
      }
      router.push(`/admin/broadcasts/${data.broadcast.id}`);
    } finally {
      setSending(false);
    }
  }

  const audienceList = Array.from(audience.values());

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <Link href="/admin/broadcasts" className="inline-flex items-center gap-1.5 text-sm text-ink-500 hover:text-ink-900">
        <ArrowLeft className="h-4 w-4" /> Back to Campaign
      </Link>

      <div>
        <h1 className="font-display text-xl font-semibold tracking-tight text-ink-900">Run Campaign</h1>
        <p className="mt-1 text-sm text-ink-500">
          {kind === "PAYMENT_INFO"
            ? "Send the fixed payment-information message with your poster image to a contact list."
            : "Send a WhatsApp broadcast with a Book Now link to one of your events."}
        </p>
      </div>

      <section className="space-y-3 rounded-xl2 border border-mist-200 bg-white p-5">
        <h2 className="text-sm font-semibold text-ink-900">1. Campaign details</h2>
        <div>
          <label className="mb-1.5 block text-xs font-medium text-ink-600">Message type</label>
          <div className="flex flex-wrap gap-2">
            {([
              ["EVENT_PROMO", "Event promotion (Book Now)"],
              ["PAYMENT_INFO", "Payment information (image + fixed text)"],
            ] as [MessageKind, string][]).map(([value, label]) => (
              <button
                key={value}
                type="button"
                onClick={() => {
                  if (value === kind) return;
                  setKind(value);
                  // Don't carry one kind's image over to the other.
                  setImageManuallySet(false);
                  setImageUrl(null);
                }}
                className={`rounded-xl border px-3.5 py-2 text-sm ${
                  kind === value ? "border-brand-400 bg-brand-50 text-ink-900" : "border-mist-200 text-ink-600 hover:border-ink-900/30"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        <div>
          <label className="mb-1.5 block text-xs font-medium text-ink-600">Campaign name (internal, optional)</label>
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Diwali Fest — first push" />
        </div>
        <div>
          <label className="mb-1.5 block text-xs font-medium text-ink-600">
            {kind === "PAYMENT_INFO" ? "Related event (for your records — not shown in the message)" : "Event to promote (Book Now link)"}
          </label>
          <select
            value={promotedCampaignId}
            onChange={(e) => setPromotedCampaignId(e.target.value)}
            className="w-full rounded-xl border border-mist-200 bg-white px-4 py-2.5 text-sm text-ink-900 focus:outline-none focus:ring-2 focus:ring-brand-400/40 focus:border-brand-400"
          >
            <option value="">Select an event…</option>
            {(events || []).map((e) => (
              <option key={e.id} value={e.id}>
                {e.name}
                {e.organizationName ? ` — ${e.organizationName}` : ""}
              </option>
            ))}
          </select>
        </div>
        {kind === "EVENT_PROMO" ? (
        <div>
          <label className="mb-1.5 block text-xs font-medium text-ink-600">Message</label>
          <textarea
            value={messageText}
            onChange={(e) => setMessageText(e.target.value.slice(0, MESSAGE_MAX_LENGTH))}
            rows={4}
            placeholder="e.g. Tickets are selling fast for Diwali Fest 2026! Tap below to book yours before prices go up."
            className="w-full rounded-xl border border-mist-200 bg-white px-4 py-2.5 text-sm text-ink-900 placeholder:text-ink-500/50 focus:outline-none focus:ring-2 focus:ring-brand-400/40 focus:border-brand-400"
          />
          <p className="mt-1 text-right text-[11px] text-ink-400">{messageText.length}/{MESSAGE_MAX_LENGTH}</p>
        </div>
        ) : (
          <div className="rounded-xl border border-mist-200 bg-mist-50 p-3 text-xs text-ink-600">
            <p className="font-medium text-ink-700">Fixed message (sent as approved)</p>
            <p className="mt-1">
              Hi &lt;name&gt;, <b>ASBL LEGACY - Payment Information</b> — The <b>One-Time Payment (OTP)</b> option is available for <b>ASBL LEGACY.</b>{" "}
              The relevant payment information is provided below for your reference. — Team ASBL
            </p>
          </div>
        )}
        <div>
          <label className="mb-1.5 block text-xs font-medium text-ink-600">{kind === "PAYMENT_INFO" ? "Payment-information image (required)" : "Image"}</label>
          <p className="mb-2 text-[11px] text-ink-400">
            {kind === "PAYMENT_INFO"
              ? "Upload the poster with the payment details — it's the only place they appear, so double-check it. JPG or PNG."
              : "Defaults to the promoted event's own image — upload a different one if you'd rather use something else."}
          </p>
          {imageUrl ? (
            <div className="flex items-center gap-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={imageUrl} alt="" className="h-16 w-16 rounded-lg border border-mist-200 object-cover" />
              <span className="text-xs text-ink-400">{imageManuallySet || kind === "PAYMENT_INFO" ? "Custom image" : "Using this event's image"}</span>
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-mist-200 px-3 py-1.5 text-xs text-ink-700 hover:border-ink-900/30">
                <ImageIcon className="h-3.5 w-3.5" />
                {imageUploading ? "Uploading…" : "Upload different image"}
                <input type="file" accept="image/jpeg,image/png" className="hidden" onChange={handleImageChange} disabled={imageUploading} />
              </label>
              {kind === "EVENT_PROMO" && imageManuallySet && (events || []).some((e) => e.id === promotedCampaignId && e.imageUrl) && (
                <Button size="sm" variant="secondary" onClick={useEventImageInstead}>
                  Use event image instead
                </Button>
              )}
              <Button size="sm" variant="secondary" onClick={() => { setImageUrl(null); setImageManuallySet(true); }}>
                <X className="h-3.5 w-3.5" /> Remove
              </Button>
            </div>
          ) : (
            <div className="flex items-center gap-3">
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-dashed border-mist-300 px-4 py-2.5 text-sm text-ink-600 hover:border-ink-900/30">
                <ImageIcon className="h-4 w-4" />
                {imageUploading ? "Uploading…" : "Upload image"}
                <input type="file" accept="image/jpeg,image/png" className="hidden" onChange={handleImageChange} disabled={imageUploading} />
              </label>
              {kind === "EVENT_PROMO" && imageManuallySet && (events || []).some((e) => e.id === promotedCampaignId && e.imageUrl) && (
                <Button size="sm" variant="secondary" onClick={useEventImageInstead}>
                  Use event image instead
                </Button>
              )}
            </div>
          )}
        </div>
      </section>

      <section className="space-y-4 rounded-xl2 border border-mist-200 bg-white p-5">
        <h2 className="text-sm font-semibold text-ink-900">2. Build your audience</h2>

        <div className="rounded-xl border border-mist-200 p-4">
          <p className="text-xs font-medium uppercase tracking-wide text-ink-500">Upload a contact list</p>
          <div className="mt-2 flex flex-wrap items-center gap-3">
            <a href="/api/admin/broadcasts/contacts/sample" className="inline-flex items-center gap-1.5 text-sm text-brand-600 hover:underline">
              <Download className="h-3.5 w-3.5" /> Download sample sheet
            </a>
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-mist-200 px-3.5 py-2 text-sm text-ink-700 hover:border-ink-900/30">
              <Upload className="h-3.5 w-3.5" />
              {uploading ? "Uploading…" : "Upload sheet (.xlsx / .csv)"}
              <input ref={fileInputRef} type="file" accept=".xlsx,.csv,.xls" className="hidden" onChange={handleSheetUpload} disabled={uploading} />
            </label>
          </div>
          {uploadMessage && <p className="mt-2 text-xs text-success">{uploadMessage}</p>}
        </div>

        <div className="rounded-xl border border-mist-200 p-4">
          <p className="text-xs font-medium uppercase tracking-wide text-ink-500">Pick contacts from previous events</p>
          <div className="mt-2 max-h-48 space-y-1 overflow-y-auto">
            {(events || []).length === 0 ? (
              <p className="text-sm text-ink-400">No past events yet.</p>
            ) : (
              (events || []).map((e) => (
                <label key={e.id} className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm hover:bg-mist-50">
                  <input type="checkbox" checked={selectedEventIds.has(e.id)} onChange={() => toggleEventSelected(e.id)} />
                  <span className="text-ink-700">{e.name}</span>
                  {e.organizationName && <span className="text-xs text-ink-400">— {e.organizationName}</span>}
                </label>
              ))
            )}
          </div>
          <Button size="sm" variant="secondary" className="mt-2" loading={pullingBuyers} onClick={pullBuyersFromSelectedEvents} disabled={selectedEventIds.size === 0}>
            <Users className="h-3.5 w-3.5" /> Add buyers from selected events
          </Button>
        </div>

        <div className="rounded-xl border border-mist-200 p-4">
          <p className="text-xs font-medium uppercase tracking-wide text-ink-500">Pick from existing / Master Data contacts</p>
          <div className="mt-2 flex gap-2">
            <Input value={pickerQuery} onChange={(e) => setPickerQuery(e.target.value)} placeholder="Search by name or mobile…" />
            <Button size="sm" variant="secondary" loading={pickerSearching} onClick={searchExistingContacts}>
              <Search className="h-3.5 w-3.5" /> Search
            </Button>
          </div>
          {pickerResults !== null && (
            <>
              <div className="mt-2 max-h-48 space-y-1 overflow-y-auto">
                {pickerResults.length === 0 ? (
                  <p className="text-sm text-ink-400">No contacts found.</p>
                ) : (
                  pickerResults.map((c) => (
                    <label key={c.id} className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm hover:bg-mist-50">
                      <input type="checkbox" checked={pickerSelected.has(c.id)} onChange={() => togglePicked(c.id)} />
                      <span className="text-ink-700">{c.fullName || c.mobile}</span>
                      <span className="text-xs text-ink-400">{c.mobile} — {c.source}</span>
                    </label>
                  ))
                )}
              </div>
              {pickerResults.length > 0 && (
                <Button size="sm" variant="secondary" className="mt-2" onClick={addPickedContacts} disabled={pickerSelected.size === 0}>
                  Add {pickerSelected.size > 0 ? pickerSelected.size : ""} selected
                </Button>
              )}
            </>
          )}
        </div>
      </section>

      <section className="space-y-3 rounded-xl2 border border-mist-200 bg-white p-5">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-ink-900">3. Review audience</h2>
          <span className="text-sm text-ink-500">{audienceList.length.toLocaleString("en-IN")} recipient{audienceList.length === 1 ? "" : "s"}</span>
        </div>
        {audienceList.length === 0 ? (
          <p className="text-sm text-ink-400">No recipients added yet.</p>
        ) : (
          <div className="max-h-56 overflow-y-auto rounded-lg border border-mist-100">
            <table className="w-full text-sm">
              <tbody className="divide-y divide-mist-100">
                {audienceList.map((c) => (
                  <tr key={c.mobile}>
                    <td className="px-3 py-2 text-ink-700">{c.name || "—"}</td>
                    <td className="px-3 py-2 text-ink-500">{c.mobile}</td>
                    <td className="px-3 py-2 text-xs text-ink-400">{c.source}</td>
                    <td className="px-3 py-2 text-right">
                      <button onClick={() => removeContact(c.mobile)} className="text-ink-400 hover:text-danger">
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {error && <p className="text-sm text-danger">{error}</p>}

      <div className="flex items-center gap-3">
        <Button loading={sending} onClick={send}>
          <Send className="h-4 w-4" /> Send Campaign
        </Button>
        {!sending && audienceList.length > 0 && (
          <span className="flex items-center gap-1.5 text-sm text-ink-500">
            <Check className="h-4 w-4 text-success" /> Ready to send to {audienceList.length.toLocaleString("en-IN")} recipients
          </span>
        )}
      </div>
    </div>
  );
}
