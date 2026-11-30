import localFont from "next/font/local";

/**
 * Self-hosted (src/assets/fonts) instead of next/font/google: the build no longer downloads
 * fonts from Google, so a Google Fonts change or outage can't fail a deploy.
 */
export const poppins = localFont({
  src: [
    { path: "../../assets/fonts/poppins-latin-300.woff2", weight: "300", style: "normal" },
    { path: "../../assets/fonts/poppins-latin-400.woff2", weight: "400", style: "normal" },
    { path: "../../assets/fonts/poppins-latin-500.woff2", weight: "500", style: "normal" },
    { path: "../../assets/fonts/poppins-latin-600.woff2", weight: "600", style: "normal" },
    { path: "../../assets/fonts/poppins-latin-700.woff2", weight: "700", style: "normal" },
  ],
  display: "swap",
  variable: "--font-poppins",
});
