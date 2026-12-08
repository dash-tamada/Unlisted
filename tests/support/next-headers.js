// QA HARNESS OVERRIDE
function cookies() {
  const jar = globalThis.__QA_COOKIES || {};
  const list = Object.entries(jar).map(([name, value]) => ({ name, value }));
  const api = {
    get(name) { const n = typeof name === 'object' ? name.name : name; return jar[n] !== undefined ? { name: n, value: jar[n] } : undefined; },
    getAll() { return list; },
    has(name) { return jar[name] !== undefined; },
    set() {}, delete() {}, clear() {},
    get size() { return list.length; },
    [Symbol.iterator]() { return list.map((c) => [c.name, c])[Symbol.iterator](); },
    entries() { return list.map((c) => [c.name, c])[Symbol.iterator](); },
    keys() { return list.map((c) => c.name)[Symbol.iterator](); },
    values() { return list[Symbol.iterator](); },
    forEach(fn) { list.forEach((c) => fn(c, c.name, api)); },
    toString() { return list.map((c) => `${c.name}=${c.value}`).join('; '); },
  };
  return api;
}
function headers() {
  const h = globalThis.__QA_HEADERS || {};
  const list = Object.entries(h);
  const api = {
    get(k) { return h[String(k).toLowerCase()] ?? null; },
    has(k) { return h[String(k).toLowerCase()] !== undefined; },
    forEach(fn) { list.forEach(([k, v]) => fn(v, k, api)); },
    [Symbol.iterator]() { return list[Symbol.iterator](); },
    entries() { return list[Symbol.iterator](); },
    keys() { return list.map(([k]) => k)[Symbol.iterator](); },
    values() { return list.map(([, v]) => v)[Symbol.iterator](); },
    append() {}, set() {}, delete() {},
  };
  return api;
}
module.exports = { cookies, headers, draftMode: () => ({ isEnabled: false }) };
