# Self-hosted fonts

Latin-subset WOFF2 files downloaded once from Google Fonts (the same files `next/font/google`
used to fetch at build time), loaded with `next/font/local` in `src/lib/theme/fonts.ts` and
`src/lib/theme/default-font.ts`. Keeping them here means a build never depends on Google Fonts.

All families (Poppins, Inter, Montserrat, Roboto, Open Sans, Lato, Nunito, Playfair Display,
Raleway, Work Sans) are licensed under the SIL Open Font License 1.1 (https://openfontlicense.org),
which allows self-hosting and redistribution with the software. `*-variable.woff2` files are
variable fonts covering the 400-700 weights used.
