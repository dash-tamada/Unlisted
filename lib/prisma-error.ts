import { NextResponse } from "next/server";

/** Turns a thrown Prisma error into a specific, actionable JSON response
 *  instead of letting it bubble up as an unhandled 500 — which the client
 *  can't parse as JSON, so a fetch().then(res => res.json()) call throws
 *  and (if not caught) leaves the page stuck on its loading state forever.
 *  The most common cause in this project is a schema field that exists in
 *  code but whose migration hasn't been applied to the database yet —
 *  Postgres error 42703 "column does not exist", which Prisma wraps as
 *  P2022. */
export function prismaErrorResponse(
  err: unknown,
  fallbackMessage = "Something went wrong. Please try again.",
  options: { exposeDetail?: boolean } = {}
) {
  const code = (err as { code?: string } | null)?.code;
  const meta = (err as { meta?: { column?: string } } | null)?.meta;
  const message = err instanceof Error ? err.message : String(err);

  // GO-09: the detailed branches below name columns, fields, tables and raw
  // Postgres/Prisma error text. That's helpful in the authenticated admin
  // panel (schema-drift diagnostics), but on a PUBLIC, unauthenticated route
  // it discloses internal schema details to anyone. Public callers pass
  // { exposeDetail: false }: the real error is logged server-side and the
  // caller gets only the generic fallback. Defaults to detailed so every
  // existing admin call site is unchanged.
  if (options.exposeDetail === false) {
    console.error(err);
    return NextResponse.json({ error: fallbackMessage }, { status: 500 });
  }

  // Postgres 42703 "column does not exist" (missing migration) — Prisma
  // wraps this as P2022.
  if (code === "P2022") {
    return NextResponse.json(
      {
        error: `The database is missing a column (${meta?.column || "unknown"}) that this feature needs — a migration hasn't been applied yet.`,
      },
      { status: 500 }
    );
  }

  // A client-side validation error thrown by the generated Prisma Client
  // itself, before any database call happens: the schema was edited but
  // `npx prisma generate` was never re-run, so the installed client still
  // doesn't know the new field exists. These carry no .code, so the P2022
  // check above never catches them.
  //
  // Prisma words this differently depending on where the unknown name
  // appeared, and BOTH forms have to be matched — an earlier version only
  // handled "argument", so a stale field inside a `select` fell through to
  // the verbose fallback below and dumped Prisma's entire model listing into
  // the admin UI instead of a one-line instruction:
  //   data/where clause -> Unknown argument `gstEnabled`
  //   select/include    -> Unknown field `gstEnabled` for select statement on model `Campaign`
  //
  // The recovery steps deliberately live in the UI (see
  // components/admin/SchemaOutOfDateNotice.tsx) rather than being baked into
  // this string: they include a Windows-specific caveat about stopping the
  // dev server first, and duplicating that here would mean two copies to keep
  // in step. This message says WHAT is wrong; the UI says what to do about it.
  const unknownFieldMatch = message.match(/Unknown (?:argument|field) `([^`]+)`/);
  if (unknownFieldMatch) {
    return NextResponse.json(
      { error: `The Prisma Client is out of date — it doesn't know about the "${unknownFieldMatch[1]}" field yet.` },
      { status: 500 }
    );
  }

  // A whole MODEL missing from the generated client, rather than a field.
  // This one doesn't come from Prisma at all — `prisma.eventLayout` is plain
  // `undefined`, so the failure is a JavaScript TypeError from calling a
  // method on it, and none of the checks above can see it. Left unhandled it
  // surfaces as "Cannot read properties of undefined (reading 'findUnique')",
  // which tells an admin nothing about the actual cause (a migration and
  // regenerate that haven't been run).
  //
  // The property name in that message IS the Prisma operation, so the model
  // name is recovered from the call site instead — see modelHintFrom below.
  const missingModel = message.match(
    /Cannot read propert(?:y|ies) (?:'|of undefined \(reading ')(findUnique|findFirst|findMany|create|createMany|update|updateMany|upsert|delete|deleteMany|count|aggregate|groupBy)'/
  );
  if (missingModel) {
    const model = modelHintFrom(err);
    return NextResponse.json(
      {
        error: model
          ? `The Prisma Client is out of date — it doesn't know about the "${model}" table yet.`
          : "The Prisma Client is out of date — it doesn't know about one of the tables this feature needs yet.",
      },
      { status: 500 }
    );
  }

  console.error(err);
  // Surface the actual Prisma/Postgres error code + message in the response
  // itself — this is an authenticated admin-only endpoint, and without this
  // the only way to see what actually failed is server-side terminal logs,
  // which aren't visible to whoever's using the admin panel.
  const detail = [code, err instanceof Error ? err.message : null].filter(Boolean).join(": ");
  return NextResponse.json({ error: detail ? `${fallbackMessage} (${detail})` : fallbackMessage }, { status: 500 });
}

/** Recovers the model name from the stack of a "model is undefined" TypeError.
 *  The thrown message only names the Prisma method, so the accessor —
 *  `prisma.eventLayout.findUnique(...)` — is read out of the top stack frame
 *  instead. Best-effort: minified or missing stacks just yield null, and the
 *  caller falls back to a generic (still actionable) message. */
function modelHintFrom(err: unknown): string | null {
  const stack = err instanceof Error ? err.stack ?? "" : "";
  const match = stack.match(/prisma\.([A-Za-z0-9_]+)\./);
  return match ? match[1] : null;
}
