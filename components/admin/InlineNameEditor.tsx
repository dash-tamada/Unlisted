"use client";

import { useState } from "react";
import { Check, Pencil, X } from "lucide-react";

/**
 * Click-to-edit name cell, shared by the Master Data tabs that can end up
 * holding a phone number with nobody's name against it.
 *
 * Imported lists routinely carry a number and nothing else, and until this
 * existed there was no way in the app to give one a name. Which table the
 * name is written to differs per tab — Company Data edits the contact row
 * itself, Customer Master writes an override keyed on the mobile — so the
 * save is the caller's job; this only owns the interaction.
 */
export function InlineNameEditor({
  value,
  onSave,
  emptyLabel = "Add name",
  note,
}: {
  value: string;
  /** Resolve with an error string to show it inline; resolve with nothing on success. */
  onSave: (name: string) => Promise<string | void>;
  emptyLabel?: string;
  /** Small label after the name, e.g. "edited". */
  note?: string;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function cancel() {
    setEditing(false);
    setDraft(value);
    setError(null);
  }

  async function save() {
    setSaving(true);
    setError(null);
    try {
      const err = await onSave(draft.trim());
      if (typeof err === "string" && err) {
        setError(err);
        return;
      }
      setEditing(false);
    } finally {
      setSaving(false);
    }
  }

  if (editing) {
    return (
      <div>
        <div className="flex items-center gap-1.5">
          <input
            autoFocus
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") save();
              if (e.key === "Escape") cancel();
            }}
            placeholder="Name"
            className="h-8 w-44 rounded-lg border border-mist-200 px-2.5 text-sm focus:border-ink-400 focus:outline-none"
          />
          <button
            onClick={save}
            disabled={saving}
            className="rounded-lg p-1.5 text-success hover:bg-success/10 disabled:opacity-50"
            aria-label="Save name"
          >
            <Check className="h-3.5 w-3.5" />
          </button>
          <button onClick={cancel} className="rounded-lg p-1.5 text-ink-500 hover:bg-mist-100" aria-label="Cancel">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
        {error && <p className="mt-1 text-[11px] text-danger">{error}</p>}
      </div>
    );
  }

  return (
    <button
      onClick={() => { setDraft(value); setEditing(true); }}
      className="group flex items-center gap-1.5 text-left"
      title="Click to edit this name"
    >
      {value ? (
        <span className="font-medium text-ink-900">{value}</span>
      ) : (
        <span className="text-sm text-ink-500/70">{emptyLabel}</span>
      )}
      {note && <span className="text-[10px] text-ink-500/60">{note}</span>}
      <Pencil className="h-3 w-3 shrink-0 text-transparent transition-colors group-hover:text-ink-500/70" />
    </button>
  );
}
