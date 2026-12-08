/** Races a promise against a timer so a hung request (e.g. a database
 *  connection that never responds — a paused/sleeping Supabase project
 *  waking up, a dropped connection, etc.) fails fast with a clear error
 *  instead of leaving a server-rendered page stuck on its loading.tsx
 *  forever with nothing the user can do about it. */
export function withTimeout<T>(promise: Promise<T>, ms: number, message = "Request timed out"): Promise<T> {
  return Promise.race([
    promise,
    new Promise<T>((_, reject) => {
      setTimeout(() => reject(new Error(message)), ms);
    }),
  ]);
}
