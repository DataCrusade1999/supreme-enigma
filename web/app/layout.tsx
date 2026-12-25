import type { Metadata } from "next";
import { Analytics } from "@vercel/analytics/next";
import { SpeedInsights } from "@vercel/speed-insights/next";
import { SITE_URL } from "@/lib/site/identity";
import { THEME_INIT_SCRIPT } from "@/lib/theme-script";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Ashutosh Pandey", template: "%s · Ashutosh Pandey" },
  description: "I build small tools, check every change and keep them running.",
  metadataBase: new URL(SITE_URL),
  // "./" is the page being shown. A page that sets its own openGraph or
  // alternates replaces these whole, and loses the share image with them.
  alternates: { canonical: "./" },
  openGraph: { type: "website", siteName: "Ashutosh Pandey", locale: "en_GB", url: "./" },
  twitter: { card: "summary_large_image" },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    // Dark is what a visitor without JavaScript gets; the script below corrects it.
    <html lang="en" className="dark" data-theme="dark" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="min-h-screen">
        {children}
        {/* In the root layout rather than the (site) group, so the gated /tools
          * routes are counted too. Analytics is cookie-free — a visitor is a
          * per-day hash of the request — so neither needs a consent banner.
          *
          * Both pick their script from NODE_ENV, not VERCEL_ENV, so they are
          * not inert off Vercel: `npm run dev` and Vitest load the debug script
          * from va.vercel-scripts.com, and a local production build requests
          * /_vercel/insights/script.js, which only Vercel serves and which 404s
          * harmlessly under Playwright. Either way no data leaves a local run,
          * and no test asserts on console or network errors. */}
        <Analytics />
        <SpeedInsights />
      </body>
    </html>
  );
}
