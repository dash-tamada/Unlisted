/**
 * The browser's native BarcodeDetector API, used by the staff QR Scanner and
 * Gift Counter pages to read codes off the camera without pulling in a
 * decoding library. Chrome/Edge/Android ship it; iOS Safari doesn't, which is
 * why both pages treat it as a progressive enhancement over manual entry and
 * feature-detect it before use.
 *
 * Declared once here rather than in each page: `declare global` inside a
 * module augments the global scope project-wide, so two copies would be two
 * competing declarations of the same Window member.
 */
declare global {
  interface Window {
    BarcodeDetector?: new (options: { formats: string[] }) => {
      detect(source: CanvasImageSource): Promise<{ rawValue: string }[]>;
    };
  }
}

export {};
