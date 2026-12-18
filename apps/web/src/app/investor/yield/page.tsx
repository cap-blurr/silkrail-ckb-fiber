"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

export default function InvestorYieldRedirectPage() {
  const router = useRouter();
  useEffect(() => {
    router.replace("/investor/history");
  }, [router]);
  return (
    <div className="py-16 text-center text-xs text-[#92a099]">
      Redirecting to History &amp; Performance…
    </div>
  );
}
