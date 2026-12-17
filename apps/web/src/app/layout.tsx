/**
 * ARCHITECTURE:
 *   ROLE: Root Next.js App Router layout loading SilkRail Google Fonts (Outfit, IBM Plex Sans, JetBrains Mono, Noto Sans SC) and mounting Providers.
 *   CALLED BY: Next.js runtime for all routes under apps/web/src/app/.
 *   CALLS: ./providers.tsx, ./globals.css, next/font/google.
 *   ASSETS & STATE: Configures bilingual dark obsidian HTML shell and mounts CKB CCC + SilkRail global context.
 *   SECURITY INVARIANT: Keeps root layout as a Server Component delegating wallet & browser state strictly to "use client" Providers.
 */

import type { Metadata } from "next";
import { IBM_Plex_Sans, JetBrains_Mono, Noto_Sans_SC, Outfit } from "next/font/google";
import React from "react";
import "./globals.css";
import { Providers } from "./providers";

const outfit = Outfit({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-outfit",
  display: "swap",
});

const ibmPlexSans = IBM_Plex_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-ibm-plex",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-jetbrains-mono",
  display: "swap",
});

const notoSansSc = Noto_Sans_SC({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-noto-sc",
  display: "swap",
});

export const metadata: Metadata = {
  title: "SilkRail 丝路轨 — Africa–China Settlement, Sales-Backed Loans & Trade Bonds",
  description:
    "Closed-loop Africa–China trade settlement, digital counter checkout, sales-backed working-capital loans, and short-term trade bond pools on Nervos CKB & Fiber Network.",
  icons: {
    icon: "/icon.svg",
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      className={`${outfit.variable} ${ibmPlexSans.variable} ${jetbrainsMono.variable} ${notoSansSc.variable}`}
    >
      <body className="min-h-screen antialiased">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
