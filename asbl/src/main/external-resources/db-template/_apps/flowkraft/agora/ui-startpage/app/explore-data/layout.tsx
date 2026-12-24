"use client";

import { useDpSession } from "@/components/layout/DpSession";

/**
 * Explore Data asks DataPallas as soon as it is on the screen. For somebody who is not signed in yet that is refused, and a link to a
 * canvas would end at the list. So it waits the moment it takes to know who is there; the sign-in form then comes instead, and the page
 * the person came for after it.
 */
export default function ExploreDataLayout({ children }: { children: React.ReactNode }) {
  const { resolved } = useDpSession();
  if (resolved) return <>{children}</>;
  return <div role="status" className="flex h-[calc(100vh-4rem)] items-center justify-center text-sm text-base-content/60">Loading…</div>;
}
