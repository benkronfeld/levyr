"use client";

import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { CLIENT_NAMES, toolLabel } from "@/lib/chat/models";
import type {
  AgentActivity,
  AgentActivityResponse,
  AgentOutcome,
} from "@/lib/mcp/types";
import { cn } from "@/lib/utils";

const OUTCOMES: Record<AgentOutcome, string> = {
  ok: "Done",
  refused: "Refused",
  error: "Failed",
};

/**
 * What the connected Claude did: tool, time and outcome, never
 * message content. One button that opens the list, so the chatbox keeps its
 * place; nothing at all when there is no activity or it cannot be read.
 */
export function AgentActivityList({ timeZone }: { timeZone: string }) {
  const [activity, setActivity] = useState<AgentActivity[]>([]);

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      let next: AgentActivity[] = [];
      try {
        const response = await fetch("/api/agent-activity", {
          signal: controller.signal,
        });
        if (response.ok) {
          const data = (await response.json()) as AgentActivityResponse;
          if (Array.isArray(data.activity)) next = data.activity;
        }
      } catch {
        // No list.
      }
      if (!controller.signal.aborted) setActivity(next);
    }
    const refresh = () => void load();
    refresh();
    window.addEventListener("focus", refresh);
    return () => {
      controller.abort();
      window.removeEventListener("focus", refresh);
    };
  }, []);

  if (activity.length === 0) return null;

  const time = new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone,
  });

  return (
    <div className="flex justify-center">
      <Popover>
        <PopoverTrigger asChild>
          <Button type="button" variant="ghost" size="xs">
            Agent activity
          </Button>
        </PopoverTrigger>
        <PopoverContent
          side="top"
          aria-label="Agent activity"
          className="max-h-[min(20rem,60dvh)] w-[min(22rem,calc(100vw-2rem))] overflow-y-auto p-0"
        >
          <ul className="divide-y divide-border">
            {activity.map((entry) => (
              <li key={entry.id} className="space-y-0.5 px-3 py-2 text-sm">
                <p>{toolLabel(entry.tool)}</p>
                {entry.summary ? (
                  <p className="line-clamp-2 break-words text-muted-foreground">
                    {entry.summary}
                  </p>
                ) : null}
                <p className="text-xs text-muted-foreground">
                  {CLIENT_NAMES[entry.provider]}
                  {" · "}
                  <time dateTime={entry.occurred_at}>
                    {time.format(new Date(entry.occurred_at))}
                  </time>
                  {" · "}
                  <span
                    className={cn(entry.outcome !== "ok" && "text-destructive")}
                  >
                    {OUTCOMES[entry.outcome]}
                  </span>
                </p>
              </li>
            ))}
          </ul>
        </PopoverContent>
      </Popover>
    </div>
  );
}
