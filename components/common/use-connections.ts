"use client";

import { useCallback, useEffect, useState } from "react";

import type { ConnectionsResponse } from "@/lib/mcp/types";

const FAILED: ConnectionsResponse = {
  configured: false,
  address: null,
  connections: [],
};

/**
 * Both clients' connections, read again when the window regains focus or
 * `refresh` is called. Null until known; a failed read is `configured: false`.
 */
export function useConnections(enabled: boolean) {
  const [data, setData] = useState<ConnectionsResponse | null>(null);

  const refresh = useCallback(async () => {
    let next = FAILED;
    try {
      const response = await fetch("/api/connections");
      if (response.ok) {
        const body = (await response.json()) as ConnectionsResponse;
        if (Array.isArray(body.connections)) next = body;
      }
    } catch {
      // Shown as a failed connection.
    }
    setData(next);
  }, []);

  useEffect(() => {
    if (!enabled) return;
    const load = () => void refresh();
    load();
    window.addEventListener("focus", load);
    return () => window.removeEventListener("focus", load);
  }, [enabled, refresh]);

  return { data, refresh };
}
