/**
 * ARCHITECTURE:
 *   ROLE: Client-side React provider wrapping SilkRail UI in @ckb-ccc/connector-react <ccc.Provider>.
 *   CALLED BY: apps/web/src/app/layout.tsx.
 *   CALLS: @ckb-ccc/connector-react (ccc.Provider, ccc.ClientPublicTestnet).
 *   ASSETS & STATE: Manages connected JoyID / MetaMask / UniSat / UTXO Global Testnet wallet signer state.
 *   SECURITY INVARIANT: Marked "use client" per Next.js App Router & AGENTS.md rules; targets CKB Public Testnet.
 */

"use client";

import React, { useMemo } from "react";
import { ccc } from "@ckb-ccc/connector-react";

export function Providers({ children }: { children: React.ReactNode }) {
  const clientOptions = useMemo(
    () => [
      {
        name: "CKB Testnet",
        client: new ccc.ClientPublicTestnet(),
      },
    ],
    [],
  );

  return (
    <ccc.Provider
      name="SilkRail Trade & Credit"
      icon="/icon.svg"
      defaultClient={clientOptions[0].client}
      clientOptions={clientOptions}
    >
      {children}
    </ccc.Provider>
  );
}
