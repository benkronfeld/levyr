"use client";

import { useCallback, useState, useSyncExternalStore } from "react";

import { AiLogo } from "@/components/common/ai-logo";
import { ConfirmDialog } from "@/components/common/confirm-dialog";
import { ConnectDialog } from "@/components/common/connect-dialog";
import { useConnections } from "@/components/common/use-connections";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { friendlyApiErrorResponse } from "@/lib/api/error-copy";
import {
  CLAUDE_MODELS,
  CLIENT_NAMES,
  parseClaudeModel,
  readClaudeModel,
  saveClaudeModel,
} from "@/lib/chat/models";
import { MCP_PROVIDERS, type McpProvider } from "@/lib/mcp/types";

const GENERIC_ERROR = "Something went wrong. Try again.";

const modelListeners = new Set<() => void>();

function subscribeModel(listener: () => void): () => void {
  modelListeners.add(listener);
  return () => void modelListeners.delete(listener);
}

/** Claude on the Connections page, where it is connected and disconnected. */
export function ConnectionsSection({ timeZone }: { timeZone: string }) {
  const { data, refresh } = useConnections(true);
  const [connecting, setConnecting] = useState<McpProvider | null>(null);
  const [confirming, setConfirming] = useState<McpProvider | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const closeConnect = useCallback(() => setConnecting(null), []);
  const model = useSyncExternalStore(subscribeModel, readClaudeModel, () =>
    parseClaudeModel(null),
  );

  function chooseModel(id: string) {
    saveClaudeModel(id);
    for (const listener of modelListeners) listener();
  }

  async function disconnect(provider: McpProvider) {
    setPending(true);
    setError(null);
    try {
      const response = await fetch(`/api/connections/${provider}`, {
        method: "DELETE",
      });
      if (response.ok) await refresh();
      else setError(await friendlyApiErrorResponse(response));
    } catch {
      setError(GENERIC_ERROR);
    } finally {
      setPending(false);
      setConfirming(null);
    }
  }

  const when = (value: string) =>
    new Intl.DateTimeFormat("en-US", {
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
      timeZone,
    }).format(new Date(value));

  const confirmingName = confirming === null ? "" : CLIENT_NAMES[confirming];

  return (
    <section aria-labelledby="connections-heading" className="flex flex-col gap-3">
      <h2 id="connections-heading" className="text-sm font-medium">
        AI connections
      </h2>
      <ul className="divide-y divide-border rounded-lg border border-border bg-card">
        {MCP_PROVIDERS.map((provider) => {
          const connection = data?.connections.find(
            (item) => item.provider === provider,
          );
          const name = CLIENT_NAMES[provider];
          return (
            <li key={provider} className="flex flex-wrap items-center gap-3 p-3">
              <AiLogo provider={provider} className="size-5" />
              <div className="min-w-0 flex-1">
                <p className="text-sm">{name}</p>
                {connection?.connected ? (
                  <p className="text-xs text-muted-foreground">
                    {connection.last_used_at === null
                      ? "Connected"
                      : `Connected, last used ${when(connection.last_used_at)}`}
                  </p>
                ) : null}
              </div>
              {data === null ? null : connection?.connected ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={pending}
                  aria-label={`Disconnect ${name}`}
                  onClick={() => setConfirming(provider)}
                >
                  Disconnect
                </Button>
              ) : (
                <Button
                  type="button"
                  size="sm"
                  aria-label={`Connect ${name}`}
                  onClick={() => setConnecting(provider)}
                >
                  Connect
                </Button>
              )}
              {/* On its own line, under the name. */}
              <div className="flex basis-full items-center justify-between gap-3 pl-8">
                <span id="claude-model" className="text-xs text-muted-foreground">
                  Model
                </span>
                <Select value={model} onValueChange={chooseModel}>
                  <SelectTrigger size="sm" aria-labelledby="claude-model">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {CLAUDE_MODELS.map((option) => (
                      <SelectItem key={option.id} value={option.id}>
                        {option.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </li>
          );
        })}
      </ul>
      {error === null ? null : (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <ConnectDialog
        provider={connecting}
        data={data}
        refresh={refresh}
        onClose={closeConnect}
      />
      <ConfirmDialog
        open={confirming !== null}
        onOpenChange={(open) => {
          if (!open && !pending) setConfirming(null);
        }}
        title={`Disconnect ${confirmingName}?`}
        description={`${confirmingName} loses access to Levyr right away.`}
        confirmLabel="Disconnect"
        destructive
        pending={pending}
        onConfirm={() => {
          if (confirming !== null) void disconnect(confirming);
        }}
      />
    </section>
  );
}
