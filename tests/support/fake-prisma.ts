/* Minimal in-memory Prisma double for QA harness.
 * Goal: execute the app's REAL route handlers and REAL guard code without a
 * Prisma engine binary. Supports the query subset the auth/authorization
 * paths use. Unsupported query shapes throw UNSUPPORTED_QUERY, which the
 * harness treats as "authorization already passed".
 */

export type Row = Record<string, any>;
const g = globalThis as any;
if (!g.__QA_STORE) g.__QA_STORE = {};
/** Shared across duplicate module instances (tsx loads .ts through both the
 *  ESM and CJS registries) so seeding and querying always hit one store. */
export const store: Record<string, Row[]> = g.__QA_STORE;

// model -> field -> { model, from, to, list }
const REL: Record<string, Record<string, { model: string; from: string; to: string; list?: boolean }>> = {
  campaign: {
    organization: { model: "organization", from: "organizationId", to: "id" },
    tickets: { model: "ticket", from: "id", to: "campaignId", list: true },
    participants: { model: "participant", from: "id", to: "campaignId", list: true },
    ticketTypes: { model: "ticketType", from: "id", to: "campaignId", list: true },
  },
  order: {
    campaign: { model: "campaign", from: "campaignId", to: "id" },
    ticketPhase: { model: "ticketPhase", from: "ticketPhaseId", to: "id" },
    tickets: { model: "ticket", from: "id", to: "orderId", list: true },
  },
  ticketPhase: {
    ticketType: { model: "ticketType", from: "ticketTypeId", to: "id" },
    campaign: { model: "campaign", from: "campaignId", to: "id" },
  },
  ticketType: { campaign: { model: "campaign", from: "campaignId", to: "id" } },
  ticket: {
    campaign: { model: "campaign", from: "campaignId", to: "id" },
    gate: { model: "gate", from: "gateId", to: "id" },
    order: { model: "order", from: "orderId", to: "id" },
  },
  gate: { campaign: { model: "campaign", from: "campaignId", to: "id" } },
  eventRegistration: { campaign: { model: "campaign", from: "campaignId", to: "id" } },
  staffUser: { organization: { model: "organization", from: "organizationId", to: "id" } },
  registrationForm: { organization: { model: "organization", from: "organizationId", to: "id" } },
  luckyDraw: {
    organization: { model: "organization", from: "organizationId", to: "id" },
    form: { model: "registrationForm", from: "formId", to: "id" },
  },
  coupon: { campaign: { model: "campaign", from: "campaignId", to: "id" } },
  advertisement: {},
  refund: { order: { model: "order", from: "orderId", to: "id" }, campaign: { model: "campaign", from: "campaignId", to: "id" } },
};

class Unsupported extends Error {
  constructor(msg: string) {
    super("UNSUPPORTED_QUERY: " + msg);
  }
}

function matchValue(actual: any, cond: any): boolean {
  if (cond === null) return actual === null || actual === undefined;
  if (cond instanceof Date) return actual instanceof Date && actual.getTime() === cond.getTime();
  if (typeof cond !== "object") return actual === cond;
  if (Array.isArray(cond)) return actual === cond;
  // Prisma JSON filters used to remove a customer's saved photo searches.
  if (Array.isArray(cond.path)) {
    const nested = cond.path.reduce((value: any, key: string) => value?.[key], actual);
    return matchValue(nested, { equals: cond.equals });
  }
  for (const [op, val] of Object.entries(cond)) {
    switch (op) {
      case "equals":
        if (!matchValue(actual, val)) return false;
        break;
      case "in":
        if (!(val as any[]).some((v) => matchValue(actual, v))) return false;
        break;
      case "notIn":
        if ((val as any[]).some((v) => matchValue(actual, v))) return false;
        break;
      case "not":
        if (matchValue(actual, val)) return false;
        break;
      case "gt":
        if (!(actual > (val as any))) return false;
        break;
      case "gte":
        if (!(actual >= (val as any))) return false;
        break;
      case "lt":
        if (!(actual < (val as any))) return false;
        break;
      case "lte":
        if (!(actual <= (val as any))) return false;
        break;
      case "contains":
        if (typeof actual !== "string" || !actual.toLowerCase().includes(String(val).toLowerCase())) return false;
        break;
      case "endsWith":
        if (typeof actual !== "string" || !actual.endsWith(String(val))) return false;
        break;
      case "mode":
        break;
      default:
        throw new Unsupported("operator " + op);
    }
  }
  return true;
}

function matchWhere(model: string, row: Row, where: any): boolean {
  if (!where) return true;
  for (const [key, cond] of Object.entries(where)) {
    if (key === "AND") {
      if (!(cond as any[]).every((c) => matchWhere(model, row, c))) return false;
      continue;
    }
    if (key === "OR") {
      if (!(cond as any[]).some((c) => matchWhere(model, row, c))) return false;
      continue;
    }
    if (key === "NOT") {
      if (matchWhere(model, row, cond)) return false;
      continue;
    }
    const rel = REL[model]?.[key];
    if (rel) {
      if (rel.list) {
        const kids = (store[rel.model] || []).filter((r) => r[rel.to] === row[rel.from]);
        const sub = cond as any;
        if (sub.some && !kids.some((k) => matchWhere(rel.model, k, sub.some))) return false;
        if (sub.none && kids.some((k) => matchWhere(rel.model, k, sub.none))) return false;
        if (!sub.some && !sub.none) throw new Unsupported("list relation filter");
      } else {
        const parent = (store[rel.model] || []).find((r) => r[rel.to] === row[rel.from]);
        if (!parent) return false;
        if (!matchWhere(rel.model, parent, cond)) return false;
      }
      continue;
    }
    // compound unique key e.g. staffId_campaignId
    if (key.includes("_") && row[key] === undefined && typeof cond === "object" && cond !== null) {
      if (!matchWhere(model, row, cond)) return false;
      continue;
    }
    if (!matchValue(row[key], cond)) return false;
  }
  return true;
}

function project(model: string, row: Row, select: any, include: any): Row {
  let out: Row;
  if (select) {
    out = {};
    for (const [k, v] of Object.entries(select)) {
      if (!v) continue;
      const rel = REL[model]?.[k];
      if (rel) out[k] = hydrate(model, row, k, v === true ? {} : (v as any));
      else out[k] = row[k];
    }
  } else {
    out = { ...row };
  }
  if (include) {
    for (const [k, v] of Object.entries(include)) {
      if (!v) continue;
      if (k === "_count") {
        const counts: Row = {};
        for (const ck of Object.keys((v as any).select || {})) {
          const rel = REL[model]?.[ck];
          counts[ck] = rel && rel.list ? (store[rel.model] || []).filter((r) => r[rel.to] === row[rel.from]).length : 0;
        }
        out._count = counts;
        continue;
      }
      out[k] = hydrate(model, row, k, v === true ? {} : (v as any));
    }
  }
  return out;
}

function hydrate(model: string, row: Row, key: string, opts: any): any {
  const rel = REL[model]?.[key];
  if (!rel) throw new Unsupported(`relation ${model}.${key}`);
  if (rel.list) {
    const kids = (store[rel.model] || []).filter((r) => r[rel.to] === row[rel.from]);
    return kids.map((k) => project(rel.model, k, opts.select, opts.include));
  }
  const parent = (store[rel.model] || []).find((r) => r[rel.to] === row[rel.from]);
  return parent ? project(rel.model, parent, opts.select, opts.include) : null;
}

function rows(model: string): Row[] {
  if (!store[model]) store[model] = [];
  return store[model];
}

function cuid() {
  return "c" + Math.random().toString(36).slice(2, 12) + Date.now().toString(36);
}

function delegate(model: string) {
  const find = (where: any) => rows(model).filter((r) => matchWhere(model, r, where));
  return {
    findUnique: async ({ where, select, include }: any) => {
      const r = find(where)[0];
      return r ? project(model, r, select, include) : null;
    },
    findUniqueOrThrow: async ({ where, select, include }: any) => {
      const r = find(where)[0];
      if (!r) throw new Error("NotFound");
      return project(model, r, select, include);
    },
    findFirst: async ({ where, select, include, orderBy }: any = {}) => {
      let res = find(where);
      if (orderBy) res = sortRows(res, orderBy);
      return res[0] ? project(model, res[0], select, include) : null;
    },
    findMany: async ({ where, select, include, orderBy, take, skip, distinct }: any = {}) => {
      let res = find(where);
      if (orderBy) res = sortRows(res, orderBy);
      if (distinct) {
        const seen = new Set();
        res = res.filter((r) => {
          const k = (Array.isArray(distinct) ? distinct : [distinct]).map((d: string) => r[d]).join("|");
          if (seen.has(k)) return false;
          seen.add(k);
          return true;
        });
      }
      if (skip) res = res.slice(skip);
      if (take) res = res.slice(0, take);
      return res.map((r) => project(model, r, select, include));
    },
    count: async ({ where }: any = {}) => find(where).length,
    aggregate: async ({ where, _sum, _count, _max, _min }: any = {}) => {
      const res = find(where);
      const out: Row = {};
      if (_sum) {
        out._sum = {};
        for (const k of Object.keys(_sum)) out._sum[k] = res.reduce((a, r) => a + (r[k] ?? 0), 0);
      }
      if (_max) {
        out._max = {};
        for (const k of Object.keys(_max)) out._max[k] = res.reduce((a: any, r) => (a === null || r[k] > a ? r[k] : a), null);
      }
      if (_min) {
        out._min = {};
        for (const k of Object.keys(_min)) out._min[k] = res.reduce((a: any, r) => (a === null || r[k] < a ? r[k] : a), null);
      }
      if (_count) out._count = res.length;
      return out;
    },
    groupBy: async () => {
      throw new Unsupported("groupBy");
    },
    create: async ({ data, select, include }: any) => {
      const row: Row = { id: data.id ?? cuid(), createdAt: new Date(), updatedAt: new Date(), ...data };
      rows(model).push(row);
      return project(model, row, select, include);
    },
    createMany: async ({ data }: any) => {
      for (const d of data) rows(model).push({ id: d.id ?? cuid(), createdAt: new Date(), updatedAt: new Date(), ...d });
      return { count: data.length };
    },
    update: async ({ where, data, select, include }: any) => {
      const r = find(where)[0];
      if (!r) throw new Error("RecordNotFound");
      applyUpdate(r, data);
      return project(model, r, select, include);
    },
    updateMany: async ({ where, data }: any) => {
      const res = find(where);
      res.forEach((r) => applyUpdate(r, data));
      return { count: res.length };
    },
    upsert: async ({ where, create, update, select, include }: any) => {
      const r = find(where)[0];
      if (r) {
        applyUpdate(r, update);
        return project(model, r, select, include);
      }
      const row: Row = { id: create.id ?? cuid(), createdAt: new Date(), updatedAt: new Date(), ...create };
      rows(model).push(row);
      return project(model, row, select, include);
    },
    delete: async ({ where }: any) => {
      const r = find(where)[0];
      if (!r) throw new Error("RecordNotFound");
      store[model] = rows(model).filter((x) => x !== r);
      return r;
    },
    deleteMany: async ({ where }: any = {}) => {
      const res = find(where);
      store[model] = rows(model).filter((x) => !res.includes(x));
      return { count: res.length };
    },
  };
}

function applyUpdate(row: Row, data: any) {
  for (const [k, v] of Object.entries(data)) {
    if (v && typeof v === "object" && !(v instanceof Date) && ("increment" in (v as any) || "decrement" in (v as any))) {
      const o = v as any;
      row[k] = (row[k] ?? 0) + (o.increment ?? 0) - (o.decrement ?? 0);
    } else row[k] = v;
  }
  row.updatedAt = new Date();
}

function sortRows(res: Row[], orderBy: any): Row[] {
  const list = Array.isArray(orderBy) ? orderBy : [orderBy];
  return [...res].sort((a, b) => {
    for (const o of list) {
      const [k, dir] = Object.entries(o)[0] as [string, string];
      const av = a[k],
        bv = b[k];
      if (av === bv) continue;
      const cmp = av > bv ? 1 : -1;
      return dir === "desc" ? -cmp : cmp;
    }
    return 0;
  });
}

const buildPrisma = (): any => new Proxy(
  {
    $transaction: async (arg: any) => (typeof arg === "function" ? arg(prisma) : Promise.all(arg)),
    $queryRaw: async () => {
      throw new Unsupported("$queryRaw");
    },
    $executeRaw: async () => {
      throw new Unsupported("$executeRaw");
    },
    $connect: async () => {},
    $disconnect: async () => {},
  } as any,
  {
    get(target: any, prop: string) {
      if (prop in target) return target[prop];
      if (typeof prop !== "string" || prop.startsWith("$") || prop === "then") return undefined;
      if (!target["__d_" + prop]) target["__d_" + prop] = delegate(prop);
      return target["__d_" + prop];
    },
  }
);

export const prisma: any = (globalThis as any).__QA_PRISMA ?? ((globalThis as any).__QA_PRISMA = buildPrisma());
