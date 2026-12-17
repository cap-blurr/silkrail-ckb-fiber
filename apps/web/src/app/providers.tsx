/**
 * ARCHITECTURE:
 *   ROLE: Client-side React provider stack wrapping SilkRail UI in @ckb-ccc/connector-react <ccc.Provider>, SilkRailProvider, and the global On-Chain Proof X-Ray Drawer.
 *   CALLED BY: apps/web/src/app/layout.tsx.
 *   CALLS: @ckb-ccc/connector-react (ccc.Provider, ccc.ClientPublicTestnet), SilkRailContext.tsx, ProtocolXRayDrawer.tsx.
 *   ASSETS & STATE: Manages Testnet CCC wallet signer state, bilingual & role session state, and live protocol X-Ray drawer across all routes.
 *   SECURITY INVARIANT: Marked "use client" per Next.js App Router & AGENTS.md rules; explicitly passes clientOptions to <ccc.Provider>.
 */

"use client";

import React, { useEffect, useState } from "react";
import { ccc } from "@ckb-ccc/connector-react";
import { ProtocolXRayDrawer } from "../components/ProtocolXRayDrawer";
import { SilkRailProvider, useSilkRail } from "../context/SilkRailContext";

function GlobalXRayMount() {
  const { xrayOpen, setXrayOpen, xrayEvents, health } = useSilkRail();
  return (
    <ProtocolXRayDrawer
      open={xrayOpen}
      onClose={() => setXrayOpen(false)}
      events={xrayEvents}
      health={health}
    />
  );
}

export function Providers({ children }: { children: React.ReactNode }) {
  const [clientOptions, setClientOptions] = useState<
    Array<{ name: string; client: ccc.Client }> | undefined
  >(undefined);

  useEffect(() => {
    const owner = ccc.ClientPublicTestnet.open();
    setClientOptions([{ name: "CKB Testnet", client: owner.value }]);
    return () => {
      void owner.dispose().catch(() => {});
    };
  }, []);

  return (
    <ccc.Provider
      name="SilkRail 丝路轨"
      icon="/icon.svg"
      defaultClient={clientOptions?.[0]?.client}
      clientOptions={clientOptions}
    >
      <SilkRailProvider>
        {children}
        <GlobalXRayMount />
      </SilkRailProvider>
    </ccc.Provider>
  );
}
