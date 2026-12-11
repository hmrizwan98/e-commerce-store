import type { CSSProperties } from "react";

/**
 * Fixed, neutral colours for the store admin sign-in / reset / "address not
 * correct" screens.
 *
 * These pages render inside the root layout, which injects the STORE's theme
 * variables (--text, --heading, --btn-bg, ...). A store can pick anything
 * there - e.g. a light palette with near-white text and a white button -
 * which made the admin sign-in heading and button invisible (white on white).
 * The admin panel itself never follows the shop's theme, so its doorway
 * shouldn't either: this resets every variable those screens read, plus the
 * inherited text colour and letter spacing, on the page wrapper.
 */
export const ADMIN_AUTH_STYLE = {
  "--text": "#111827",
  "--heading": "#111827",
  "--muted": "#6b7280",
  "--background": "#f9fafb",
  "--surface": "#ffffff",
  "--card": "#ffffff",
  "--border": "#e5e7eb",
  "--link": "#2563eb",
  "--link-hover": "#1d4ed8",
  "--btn-bg": "#111827",
  "--btn-hover-bg": "#1f2937",
  "--btn-text": "#ffffff",
  "--btn-radius": "9999px",
  "--btn-shadow": "none",
  "--btn-border": "none",
  "--letter-spacing": "normal",
  // Tailwind blue scale - "Forgot password?" link and input focus ring use primary-*.
  "--c-primary-50": "239, 246, 255",
  "--c-primary-100": "219, 234, 254",
  "--c-primary-200": "191, 219, 254",
  "--c-primary-300": "147, 197, 253",
  "--c-primary-400": "96, 165, 250",
  "--c-primary-500": "59, 130, 246",
  "--c-primary-600": "37, 99, 235",
  "--c-primary-700": "29, 78, 216",
  "--c-primary-800": "30, 64, 175",
  "--c-primary-900": "30, 58, 138",
  color: "#111827",
  letterSpacing: "normal",
  colorScheme: "light",
} as CSSProperties;
