import { useEffect, useState } from "react";

/**
 * Two-way debounced search box for the server-fetched Master Data lists.
 *
 * The Master Data pages refetch from the server whenever their `q` filter
 * changes, and the customer/booking/etc. aggregation behind that is expensive.
 * Binding the input straight to the filter meant every keystroke fired a
 * request (measured: typing 5 characters = 5 overlapping requests, ~430ms
 * each). This keeps the typing instant (local `text`) and only commits the
 * value into the filter — triggering ONE fetch — `delay`ms after the user
 * stops. It also mirrors the external value, so a Reset button or a URL-restore
 * that clears/sets the server-side query still repopulates the box.
 *
 *   const [text, setText] = useDebouncedSearch(filters.q, (q) => updateFilters({ q }));
 *   <Input value={text} onChange={(e) => setText(e.target.value)} />
 */
export function useDebouncedSearch(
  external: string,
  commit: (value: string) => void,
  delay = 350
): readonly [string, (value: string) => void] {
  const [text, setText] = useState(external);

  // Follow the source of truth when it changes for a reason other than typing
  // (Reset, URL restore). When our own debounce commits, external converges to
  // text, so this is a no-op rather than a loop.
  useEffect(() => {
    setText(external);
  }, [external]);

  useEffect(() => {
    if (text === external) return;
    const t = setTimeout(() => commit(text), delay);
    return () => clearTimeout(t);
    // commit/external intentionally omitted — we debounce on `text` only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text]);

  return [text, setText] as const;
}
