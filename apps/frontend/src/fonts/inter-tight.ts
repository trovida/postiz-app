import localFont from 'next/font/local';

// Trovida: Inter Tight, Trovida's body font (ruling 3, 2026-10-17).
// Self-hosted, as in the Trovida web app (N11): on x86 Linux, Next 16.3's
// Turbopack fails to resolve the next/font/google loader
// ("Can't resolve '@vercel/turbopack-next/internal/font/google/font'"),
// so the image could not be built for production. The file is the same
// latin Inter Tight variable woff2 the web app ships (SIL OFL, see
// OFL-inter-tight.txt); weights 400-700 match the old Google request.
export const interTight = localFont({
  src: './inter-tight-latin.woff2',
  weight: '400 700',
  display: 'swap',
  variable: '--font-inter-tight',
});
