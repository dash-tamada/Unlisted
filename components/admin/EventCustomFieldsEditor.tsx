"use client";

import { Plus, Trash2 } from "lucide-react";
import { Input } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";
import { REGISTRATION_FIELD_TYPES, type RegistrationFieldType } from "@/lib/registration-form";

export type EventCustomField = { id: string; label: string; type: RegistrationFieldType; required: boolean };

function newFieldId() {
  return `f_${Math.random().toString(36).slice(2, 9)}`;
}

/** Lets the admin define extra fields collected at event registration,
 *  beyond the always-present Name/Contact and the optional Age toggle. */
export function EventCustomFieldsEditor({
  fields,
  onChange,
}: {
  fields: EventCustomField[];
  onChange: (fields: EventCustomField[]) => void;
}) {
  function update(index: number, patch: Partial<EventCustomField>) {
    const next = fields.slice();
    next[index] = { ...next[index], ...patch };
    onChange(next);
  }

  function remove(index: number) {
    onChange(fields.filter((_, i) => i !== index));
  }

  function add() {
    onChange([...fields, { id: newFieldId(), label: "", type: "TEXT", required: false }]);
  }

  return (
    <div className="space-y-2.5">
      {fields.length === 0 && (
        <p className="rounded-lg border border-dashed border-mist-300 px-3.5 py-3 text-xs text-ink-500">
          No extra fields — registration only asks for Name and Contact Number (plus Age, if enabled above).
        </p>
      )}

      {fields.map((field, index) => (
        <div key={field.id} className="flex flex-wrap items-center gap-2 rounded-lg border border-mist-200 p-3">
          <Input
            value={field.label}
            onChange={(e) => update(index, { label: e.target.value })}
            placeholder="Field label, e.g. Company Name"
            className="min-w-0 flex-1"
          />
          <select
            value={field.type}
            onChange={(e) => update(index, { type: e.target.value as RegistrationFieldType })}
            className="h-9 shrink-0 rounded-lg border border-mist-200 bg-white px-2 text-xs text-ink-800 focus:border-brand-400 focus:outline-none"
            title="Field type"
          >
            {REGISTRATION_FIELD_TYPES.map((t) => (
              <option key={t.key} value={t.key}>
                {t.label}
              </option>
            ))}
          </select>
          <label className="flex shrink-0 items-center gap-1.5 text-xs text-ink-600">
            <input
              type="checkbox"
              checked={field.required}
              onChange={(e) => update(index, { required: e.target.checked })}
              className="h-3.5 w-3.5 rounded border-mist-300 text-brand-600 focus:ring-brand-400"
            />
            Required
          </label>
          <button
            type="button"
            onClick={() => remove(index)}
            title="Remove"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-ink-500 transition-colors hover:bg-danger/10 hover:text-danger"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      ))}

      <Button type="button" variant="secondary" size="sm" onClick={add}>
        <Plus className="h-3.5 w-3.5" /> Add field
      </Button>
    </div>
  );
}
