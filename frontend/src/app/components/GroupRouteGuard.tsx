"use client";

import { ReactNode, useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useMounted } from "../lib/useMounted";
import { useGroupStore } from "../stores/groupStore";

const GROUP_REQUIRED_PATHS = ["/daily", "/rankings", "/teams", "/games"];

export default function GroupRouteGuard({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const mounted = useMounted();
  const selectedGroup = useGroupStore((state) => state.selectedGroup);
  const requiresGroup = GROUP_REQUIRED_PATHS.some(
    (path) => pathname === path || pathname.startsWith(`${path}/`),
  );

  useEffect(() => {
    if (mounted && requiresGroup && !selectedGroup) {
      router.replace("/");
    }
  }, [mounted, requiresGroup, selectedGroup, router]);

  if (requiresGroup && (!mounted || !selectedGroup)) {
    return null;
  }

  return children;
}
