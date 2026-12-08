"use client";

import { Plus, Trash2, ChevronUp, ChevronDown } from "lucide-react";
import { Input } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";
import { Toggle } from "@/components/ui/Toggle";

/**
 * `type: "toggle"` renders an on/off switch instead of a text box. Rows are
 * still plain string maps (so every list here keeps one shared shape), so a
 * toggle stores "1" for on and "" for off — the same empty-string-is-unset
 * convention every other field in this editor already uses.
 */
type FieldConfig = {
  key: string;
  placeholder: string;
  multiline?: boolean;
  type?: "toggle";
  /** Small explanatory line under a toggle's label. */
  hint?: string;
};

/**
 * Generic add/remove list editor used for the landing page's repeatable
 * content blocks (prizes, rules, FAQ, footer links). Each row is a plain
 * object keyed by `fields[].key`; a single-field config (e.g. just
 * `{ key: "value", ... }`) makes it work for simple string lists too.
 *
 * `reorderable` adds up/down move buttons — off by default since most
 * lists here don't care about order, but the Spin Wheel's reward list does
 * (row order maps directly to slice position), where getting it wrong
 * silently awards the wrong prize for whatever the wheel visually lands
 * on.
 */
export function ListEditor<T extends Record<string, string>>({
  items,
  onChange,
  fields,
  addLabel,
  emptyItem,
  emptyState,
  reorderable = false,
}: {
  items: T[];
  onChange: (items: T[]) => void;
  fields: FieldConfig[];
  addLabel: string;
  emptyItem: T;
  emptyState: string;
  reorderable?: boolean;
}) {
  function updateItem(index: number, key: string, value: string) {
    const next = items.slice();
    next[index] = { ...next[index], [key]: value };
    onChange(next);
  }

  function removeItem(index: number) {
    onChange(items.filter((_, i) => i !== index));
  }

  function addItem() {
    onChange([...items, { ...emptyItem }]);
  }

  function moveItem(index: number, direction: -1 | 1) {
    const target = index + direction;
    if (target < 0 || target >= items.length) return;
    const next = items.slice();
    [next[index], next[target]] = [next[target], next[index]];
    onChange(next);
  }

  return (
    <div className="space-y-2.5">
      {items.length === 0 && (
        <p className="rounded-lg border border-dashed border-mist-300 px-3.5 py-3 text-xs text-ink-500">
          {emptyState}
        </p>
      )}

      {items.map((item, index) => (
        <div key={index} className="flex items-start gap-2 rounded-lg border border-mist-200 p-3">
          {reorderable && (
            <div className="mt-0.5 flex shrink-0 flex-col">
              <button
                type="button"
                onClick={() => moveItem(index, -1)}
                disabled={index === 0}
                title="Move up"
                className="flex h-4 w-6 items-center justify-center text-ink-500 transition-colors hover:text-ink-900 disabled:opacity-20"
              >
                <ChevronUp className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => moveItem(index, 1)}
                disabled={index === items.length - 1}
                title="Move down"
                className="flex h-4 w-6 items-center justify-center text-ink-500 transition-colors hover:text-ink-900 disabled:opacity-20"
              >
                <ChevronDown className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
          <div className="min-w-0 flex-1 space-y-2">
            {fields.map((field) =>
              field.type === "toggle" ? (
                <div
                  key={field.key}
                  className="flex items-start justify-between gap-3 rounded-lg border border-mist-200 bg-mist-50 px-3.5 py-2.5"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-ink-900">{field.placeholder}</p>
                    {field.hint && <p className="mt-0.5 text-[11px] leading-relaxed text-ink-500">{field.hint}</p>}
                  </div>
                  <Toggle
                    checked={item[field.key] === "1"}
                    onChange={(v) => updateItem(index, field.key, v ? "1" : "")}
                    label={field.placeholder}
                  />
                </div>
              ) : field.multiline ? (
                <textarea
                  key={field.key}
                  value={item[field.key] || ""}
                  onChange={(e) => updateItem(index, field.key, e.target.value)}
                  placeholder={field.placeholder}
                  rows={2}
                  className="w-full resize-none rounded-lg border border-mist-200 bg-white px-3.5 py-2 text-sm text-ink-900 placeholder:text-ink-500/50 transition-colors focus:border-brand-400 focus:outline-none focus:ring-2 focus:ring-brand-400/30"
                />
              ) : (
                <Input
                  key={field.key}
                  value={item[field.key] || ""}
                  onChange={(e) => updateItem(index, field.key, e.target.value)}
                  placeholder={field.placeholder}
                />
              )
            )}
          </div>
          <button
            type="button"
            onClick={() => removeItem(index)}
            title="Remove"
            className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-ink-500 transition-colors hover:bg-danger/10 hover:text-danger"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      ))}

      <Button type="button" variant="secondary" size="sm" onClick={addItem}>
        <Plus className="h-3.5 w-3.5" /> {addLabel}
      </Button>
    </div>
  );
}
