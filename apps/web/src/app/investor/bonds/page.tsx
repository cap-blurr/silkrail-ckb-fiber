"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

export default function InvestorBondsRedirectPage() {
  const router = useRouter();
  useEffect(() => {
    router.replace("/investor");
  }, [router]);
  return (
    <div className="py-16 text-center text-xs text-[#92a099]">
      Redirecting to Pooled Working Capital Bonds…
    </div>
  );
}
