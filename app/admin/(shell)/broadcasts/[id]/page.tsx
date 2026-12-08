"use client";

import { useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";

type Recipient = { id: string; name: string | null; mobile: string; status: string; error: string | null };
type BroadcastDetail = {
  id: string;
  name: string;
  messageText: string;
  imageUrl: string | null;
  recipientCount: number;
  failedCount: number;
  costPaise: number | null;
  sentByName: string | null;
  createdAt: string;
  promotedCampaign: { id: string; name: string; code: string } | null;
  recipients: Recipient[];
};

function formatRupees(paise: number | null): string {
  return `₹${((paise || 0) / 100).toFixed(2)}`;
}

/** Per-recipient results for one Campaign broadcast — "who did this
 *  actually reach", per WhatsAppBroadcastRecipient's own doc comment. */
export default function BroadcastDetailPage() {
  const params = useParams<{ id: string }>();
  const [broadcast, setBroadcast] = useState<BroadcastDetail | null>(null);
  const [notFound, setNotFound] = useState(false);

  const load = useCallback(async () => {
    const res = await fetch(`/api/admin/broadcasts/${params.id}`);
    const data = await res.json().catch(() => null);
    if (!res.ok || !data?.broadcast) {
      setNotFound(true);
      return;
    }
    setBroadcast(data.broadcast);
  }, [params.id]);

  useEffect(() => {
    load();
  }, [load]);

  if (notFound) {
    return <p className="text-sm text-danger">Campaign not found, or you don't have access to it.</p>;
  }
  if (!broadcast) {
    return <p className="text-sm text-ink-500">Loading…</p>;
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <Link href="/admin/broadcasts" className="inline-flex items-center gap-1.5 text-sm text-ink-500 hover:text-ink-900">
        <ArrowLeft className="h-4 w-4" /> Back to Campaign
      </Link>

      <div>
        <h1 className="font-display text-xl font-semibold tracking-tight text-ink-900">{broadcast.name}</h1>
        <p className="mt-1 text-sm text-ink-500">
          Promotes <strong className="font-medium text-ink-700">{broadcast.promotedCampaign?.name || "—"}</strong> · sent by{" "}
          {broadcast.sentByName || "—"} on {new Date(broadcast.createdAt).toLocaleString("en-IN")}
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-xl border border-mist-200 bg-white p-4">
          <p className="text-xs text-ink-500">Sent</p>
          <p className="mt-1 text-lg font-semibold text-ink-900">{broadcast.recipientCount.toLocaleString("en-IN")}</p>
        </div>
        <div className="rounded-xl border border-mist-200 bg-white p-4">
          <p className="text-xs text-ink-500">Failed</p>
          <p className="mt-1 text-lg font-semibold text-ink-900">{broadcast.failedCount.toLocaleString("en-IN")}</p>
        </div>
        <div className="rounded-xl border border-mist-200 bg-white p-4 col-span-2 sm:col-span-2">
          <p className="text-xs text-ink-500">Total cost (incl. 18% GST)</p>
          <p className="mt-1 text-lg font-semibold text-ink-900">{formatRupees(broadcast.costPaise)}</p>
        </div>
      </div>

      <div className="rounded-xl border border-mist-200 bg-white p-4">
        <p className="text-xs font-medium uppercase tracking-wide text-ink-500">Message</p>
        <p className="mt-2 whitespace-pre-wrap text-sm text-ink-700">{broadcast.messageText}</p>
        {broadcast.imageUrl && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={broadcast.imageUrl} alt="" className="mt-3 h-32 w-32 rounded-lg border border-mist-200 object-cover" />
        )}
      </div>

      <div className="overflow-x-auto rounded-xl2 border border-mist-200 bg-white">
        <table className="w-full min-w-[480px] text-sm">
          <thead className="border-b border-mist-200 bg-mist-50 text-left text-xs font-medium uppercase tracking-wide text-ink-500">
            <tr>
              <th className="px-4 py-3">Name</th>
              <th className="px-4 py-3">Mobile</th>
              <th className="px-4 py-3">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-mist-100">
            {broadcast.recipients.map((r) => (
              <tr key={r.id}>
                <td className="px-4 py-3 text-ink-700">{r.name || "—"}</td>
                <td className="px-4 py-3 text-ink-500">{r.mobile}</td>
                <td className="px-4 py-3">
                  <span className={r.status === "SENT" ? "text-success" : "text-danger"}>{r.status}</span>
                  {r.error && <span className="ml-1.5 text-xs text-ink-400">({r.error})</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
