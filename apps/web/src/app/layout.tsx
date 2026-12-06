/**
 * ARCHITECTURE:
 *   ROLE: Root Next.js App Router layout mounting global styles and CKB CCC wallet Providers.
 *   CALLED BY: Next.js runtime for all routes under apps/web/src/app/.
 *   CALLS: ./providers.tsx, ./globals.css.
 *   ASSETS & STATE: Provides document metadata and wraps children in Testnet CCC Provider.
 *   SECURITY INVARIANT: Keeps root layout as a Server Component delegating wallet context strictly to "use client" Providers.
 */

import type { Metadata } from "next";
import React from "react";
import "./globals.css";
import { Providers } from "./providers";

export const metadata: Metadata = {
  title: "SilkRail — Trade Settlement, Audited Customs Ledger & Importer Bond Pools",
  description:
    "Kenya-to-China trade settlement powered by Nervos CKB Triple-Entry Accounting, Fiber Network Hold Invoices, and zero-contention UTXO Merchant Bond Baskets.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
