/**
 * Builds a premium fallback background for campaigns that haven't uploaded a
 * landing image/video — two soft, low-opacity washes of the campaign's theme
 * color over a near-black base, so text always stays comfortably AA-contrast
 * regardless of what color the admin picks.
 */
export function themeGradient(hex?: string | null): string {
  const base = hex && /^#[0-9a-fA-F]{6}$/.test(hex) ? hex : "#B79663";
  const { r, g, b } = hexToRgb(base);
  return [
    `radial-gradient(circle at 20% 15%, rgba(${r},${g},${b},0.30) 0%, transparent 45%)`,
    `radial-gradient(circle at 85% 85%, rgba(${r},${g},${b},0.22) 0%, transparent 50%)`,
    "#1E0A12",
  ].join(", ");
}

/**
 * Ambient backdrop used behind the sections below the hero (How It Works,
 * Rewards/About/Rules/FAQ, footer). Three soft, off-center, low-opacity
 * glows in the campaign's theme color over a near-black base — so scrolling
 * past the hero feels like one continuous, lit space instead of a stack of
 * flat, disconnected bands.
 */
export function ambientPageBackground(hex?: string | null): string {
  const base = hex && /^#[0-9a-fA-F]{6}$/.test(hex) ? hex : "#B79663";
  const { r, g, b } = hexToRgb(base);
  return [
    `radial-gradient(ellipse 900px 520px at 12% 0%, rgba(${r},${g},${b},0.16) 0%, transparent 60%)`,
    `radial-gradient(ellipse 900px 620px at 88% 38%, rgba(${r},${g},${b},0.10) 0%, transparent 60%)`,
    `radial-gradient(ellipse 700px 520px at 15% 85%, rgba(${r},${g},${b},0.08) 0%, transparent 55%)`,
    "#1E0A12",
  ].join(", ");
}

/**
 * Light-theme counterpart to themeGradient(), used behind the Competition
 * (Quiz/Spin Wheel) landing screen's hero so it matches the rest of the
 * public storefront's warm cream look instead of sitting on its own
 * near-black page. Same idea — soft washes of the campaign's theme color —
 * just over a cream base instead of near-black, so ink-900/ink-500 text
 * stays comfortably readable instead of white-on-dark.
 */
export function lightThemeGradient(hex?: string | null): string {
  const base = hex && /^#[0-9a-fA-F]{6}$/.test(hex) ? hex : "#521B2D";
  const { r, g, b } = hexToRgb(base);
  return [
    `radial-gradient(circle at 20% 15%, rgba(${r},${g},${b},0.16) 0%, transparent 45%)`,
    `radial-gradient(circle at 85% 85%, rgba(${r},${g},${b},0.12) 0%, transparent 50%)`,
    "#FBF8F4",
  ].join(", ");
}

/** Light-theme counterpart to ambientPageBackground() — same three-glow
 *  layout, but over the storefront's cream base so the sections below the
 *  Competition landing hero read as one continuous warm space instead of a
 *  near-black one. */
export function lightAmbientPageBackground(hex?: string | null): string {
  const base = hex && /^#[0-9a-fA-F]{6}$/.test(hex) ? hex : "#521B2D";
  const { r, g, b } = hexToRgb(base);
  return [
    `radial-gradient(ellipse 900px 520px at 12% 0%, rgba(${r},${g},${b},0.08) 0%, transparent 60%)`,
    `radial-gradient(ellipse 900px 620px at 88% 38%, rgba(${r},${g},${b},0.06) 0%, transparent 60%)`,
    `radial-gradient(ellipse 700px 520px at 15% 85%, rgba(${r},${g},${b},0.05) 0%, transparent 55%)`,
    "#FBF8F4",
  ].join(", ");
}

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const clean = hex.replace("#", "");
  return {
    r: parseInt(clean.slice(0, 2), 16),
    g: parseInt(clean.slice(2, 4), 16),
    b: parseInt(clean.slice(4, 6), 16),
  };
}
