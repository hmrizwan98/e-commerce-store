import localFont from "next/font/local";
import { poppins } from "./default-font";
import type { FontKey } from "@/types/theme";

export { poppins };

/**
 * Curated font list, self-hosted from src/assets/fonts (latin subset, same files Google Fonts
 * serves) via next/font/local - no runtime network request, no FOUT/CLS, and no build-time
 * download from Google (a Google Fonts URL change once broke every Vercel build). Admins pick
 * from this list rather than typing an arbitrary font name, which would require a runtime
 * <link> tag and undermine the Lighthouse performance goal.
 * Variable fonts are one file covering the 400-700 weights used here.
 */
export const inter = localFont({ src: "../../assets/fonts/inter-latin-variable.woff2", weight: "400 700", display: "swap", variable: "--font-inter" });
export const montserrat = localFont({ src: "../../assets/fonts/montserrat-latin-variable.woff2", weight: "400 700", display: "swap", variable: "--font-montserrat" });
export const roboto = localFont({ src: "../../assets/fonts/roboto-latin-variable.woff2", weight: "400 700", display: "swap", variable: "--font-roboto" });
export const openSans = localFont({ src: "../../assets/fonts/open-sans-latin-variable.woff2", weight: "400 700", display: "swap", variable: "--font-open-sans" });
export const lato = localFont({
  src: [
    { path: "../../assets/fonts/lato-latin-400.woff2", weight: "400", style: "normal" },
    { path: "../../assets/fonts/lato-latin-700.woff2", weight: "700", style: "normal" },
  ],
  display: "swap",
  variable: "--font-lato",
});
export const nunito = localFont({ src: "../../assets/fonts/nunito-latin-variable.woff2", weight: "400 700", display: "swap", variable: "--font-nunito" });
export const playfairDisplay = localFont({
  src: "../../assets/fonts/playfair-display-latin-variable.woff2",
  weight: "400 700",
  display: "swap",
  variable: "--font-playfair-display",
  adjustFontFallback: "Times New Roman",
});
export const raleway = localFont({ src: "../../assets/fonts/raleway-latin-variable.woff2", weight: "400 700", display: "swap", variable: "--font-raleway" });
export const workSans = localFont({ src: "../../assets/fonts/work-sans-latin-variable.woff2", weight: "400 700", display: "swap", variable: "--font-work-sans" });

/**
 * `variable` is next/font's generated CLASS name (e.g. "__variable_8b3a0b") - adding it to an
 * element defines the font's CSS custom property. `cssVar` is that custom property's NAME
 * (e.g. "--font-inter"), which is what `var(...)` must reference.
 */
export const FONT_PRESETS: Record<FontKey, { label: string; className: string; variable: string; cssVar: string }> = {
  poppins: { label: "Poppins", className: poppins.className, variable: poppins.variable, cssVar: "--font-poppins" },
  inter: { label: "Inter", className: inter.className, variable: inter.variable, cssVar: "--font-inter" },
  montserrat: { label: "Montserrat", className: montserrat.className, variable: montserrat.variable, cssVar: "--font-montserrat" },
  roboto: { label: "Roboto", className: roboto.className, variable: roboto.variable, cssVar: "--font-roboto" },
  openSans: { label: "Open Sans", className: openSans.className, variable: openSans.variable, cssVar: "--font-open-sans" },
  lato: { label: "Lato", className: lato.className, variable: lato.variable, cssVar: "--font-lato" },
  nunito: { label: "Nunito", className: nunito.className, variable: nunito.variable, cssVar: "--font-nunito" },
  playfairDisplay: { label: "Playfair Display", className: playfairDisplay.className, variable: playfairDisplay.variable, cssVar: "--font-playfair-display" },
  raleway: { label: "Raleway", className: raleway.className, variable: raleway.variable, cssVar: "--font-raleway" },
  workSans: { label: "Work Sans", className: workSans.className, variable: workSans.variable, cssVar: "--font-work-sans" },
};

export const ALL_FONT_VARIABLES = Object.values(FONT_PRESETS)
  .map((f) => f.variable)
  .join(" ");

export const FONT_KEYS = Object.keys(FONT_PRESETS) as FontKey[];
