import { useSyncExternalStore } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  authenticatedFetch,
  sessionSnapshot,
  subscribeSession,
} from "../auth/session";
import type { Overview } from "./navigation";

export function useOverview() {
  const session = useSyncExternalStore(subscribeSession, sessionSnapshot);
  return useQuery({
    queryKey: ["private", session.member?.id, "admin-overview"],
    queryFn: async ({ signal }): Promise<Overview> =>
      (await authenticatedFetch("/api/v1/admin/overview", { signal })).json(),
    enabled: session.member?.role === "ADMIN",
    retry: false,
  });
}
