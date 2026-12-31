"use client";

import { useEffect, useState } from "react";

import { AiLogo } from "@/components/common/ai-logo";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { CLIENT_NAMES, connectUrl } from "@/lib/chat/models";
import type { ConnectionsResponse, McpProvider } from "@/lib/mcp/types";

/** How often the pop-up looks for the approval given in the other tab. */
const POLL_MS = 3_000;

type DialogProps = {
  provider: McpProvider | null;
  data: ConnectionsResponse | null;
  refresh: () => Promise<void>;
  onClose: () => void;
};

const STEPS: Record<McpProvider, string> = {
  claude: "Claude opens with Levyr filled in. Press Add, then Allow.",
};

/**
 * Connects Claude without leaving the page. Open while `provider` is
 * set; closes itself once that client is connected.
 */
export function ConnectDialog({ provider, ...props }: DialogProps) {
  // Unmounted while closed, so the next opening starts fresh.
  return provider === null ? null : (
    <Connect key={provider} provider={provider} {...props} />
  );
}

function Connect({
  provider,
  data,
  refresh,
  onClose,
}: DialogProps & { provider: McpProvider }) {
  const [opened, setOpened] = useState(false);
  const connected = data?.connections.some(
    (connection) => connection.provider === provider && connection.connected,
  );

  useEffect(() => {
    const timer = setInterval(() => void refresh(), POLL_MS);
    return () => clearInterval(timer);
  }, [refresh]);

  useEffect(() => {
    if (connected) onClose();
  }, [connected, onClose]);
  const name = CLIENT_NAMES[provider];
  // Null while the connections are still being read.
  const failed = data !== null && (!data.configured || data.address === null);
  const address = data === null || failed ? null : data.address;

  function connect() {
    if (address === null) return;
    window.open(connectUrl(address), "_blank", "noopener,noreferrer");
    setOpened(true);
  }

  return (
    <Dialog open onOpenChange={(open) => (open ? null : onClose())}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader className="items-center text-center">
          <AiLogo provider={provider} className="size-10" />
          <DialogTitle>Connect {name}</DialogTitle>
          <DialogDescription>
            {failed ? "AI connection failed." : STEPS[provider]}
          </DialogDescription>
        </DialogHeader>
        {address === null ? null : (
          <>
            <Button type="button" onClick={connect}>
              {opened ? `Open ${name} again` : `Connect ${name}`}
            </Button>
            {opened ? (
              <p
                role="status"
                className="text-center text-sm text-muted-foreground"
              >
                Waiting for {name}…
              </p>
            ) : null}
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
