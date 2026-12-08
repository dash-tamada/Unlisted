/* Test bootstrap. Installs test doubles WITHOUT modifying application source,
 * by pre-seeding require.cache for two modules:
 *   @prisma/client -> a PrismaClient that returns the in-memory double, so
 *                     the app's own lib/prisma.ts runs unchanged (and works
 *                     for both its static and dynamic imports)
 *   next/headers   -> a cookie/header stub driven by globalThis.__QA_COOKIES
 * Loaded via NODE_OPTIONS=--require ./tests/support/register.cjs */
const Module = require("module");
const path = require("path");
const ROOT = path.resolve(__dirname, "../..");

function seedCache(realPath, exports) {
  const m = new Module(realPath, null);
  m.filename = realPath;
  m.loaded = true;
  m.exports = exports;
  require.cache[realPath] = m;
}

try {
  seedCache(require.resolve("next/headers", { paths: [ROOT] }), require(path.join(__dirname, "next-headers.js")));
} catch (e) {
  console.error("[test bootstrap] could not stub next/headers:", e.message);
}

try {
  const real = require.resolve("@prisma/client", { paths: [ROOT] });
  seedCache(real, {
    PrismaClient: function PrismaClient() {
      return require(path.join(__dirname, "fake-prisma.ts")).prisma;
    },
    Prisma: { PrismaClientKnownRequestError: class extends Error {}, Decimal: Number },
  });
} catch (e) {
  console.error("[test bootstrap] could not stub @prisma/client:", e.message);
}
