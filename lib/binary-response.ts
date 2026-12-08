/**
 * Node's Buffer type doesn't reliably structurally satisfy the DOM `BodyInit`
 * type that NextResponse/Response expect under strict TypeScript settings —
 * the exact shape depends on which @types/node / TypeScript lib version is in
 * play. Wrapping in a Blob sidesteps that mismatch entirely since Blob is
 * unambiguously part of BodyInit, with no semantic change to the response.
 */
export function toResponseBody(buffer: Buffer): Blob {
  // Copy into a plain, non-generic Uint8Array so its `.buffer` is a concrete
  // ArrayBuffer rather than Buffer's `ArrayBufferLike` (which can include
  // SharedArrayBuffer at the type level and trips up strict BlobPart checks).
  const bytes = new Uint8Array(buffer.byteLength);
  bytes.set(buffer);
  return new Blob([bytes]);
}
