export function attemptCookieName(code: string): string {
  return `atr_${code}`;
}

export const ATTEMPT_COOKIE_MAX_AGE = 60 * 60 * 4; // 4 hours, enough for one sitting
