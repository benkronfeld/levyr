/** Repeats in the tab what the chat changed, through the app's own routes. */

import { demoError, type DemoRoute } from "../router";
import type { DemoChatOp } from "../types";
import { networkRoutes } from "./network";
import { outreachRoutes } from "./outreach";

async function call(
  method: DemoRoute["method"],
  path: string,
  body?: unknown,
): Promise<Response> {
  const url = new URL(path, "http://demo.local");
  for (const route of [...networkRoutes, ...outreachRoutes]) {
    const match = route.method === method && route.pattern.exec(url.pathname);
    if (!match) continue;
    return route.handle({
      url,
      params: { ...match.groups },
      body: body ?? null,
      signal: undefined,
      serverFetch: () => Promise.reject(new Error("no server call here")),
    });
  }
  return demoError("demo_unavailable", 403);
}

/** The changes that could not be applied. */
export async function applyChatOps(
  ops: readonly DemoChatOp[],
): Promise<DemoChatOp[]> {
  /** The server's placeholder list ids, to the tab's real ones. */
  const listIds = new Map<string, string>();
  const listId = (id: string) => listIds.get(id) ?? id;
  /** A move whose add failed keeps the contact where it was. */
  const notAdded = new Set<string>();
  const failed: DemoChatOp[] = [];

  for (const op of ops) {
    if (
      op.op === "remove_member" &&
      notAdded.has(`${op.group}:${op.lead_id}`)
    ) {
      // Skipped, so this half of the move did not happen either.
      failed.push(op);
      continue;
    }
    let response: Response;
    switch (op.op) {
      case "create_list": {
        response = await call("POST", "/api/lists", {
          name: op.name,
          type: op.type,
        });
        const made = (await response.clone().json()) as {
          list?: { id: string };
        };
        if (made.list) listIds.set(op.id, made.list.id);
        break;
      }
      case "add_member":
        response = await call(
          "POST",
          `/api/lists/${listId(op.list_id)}/members`,
          { member_id: op.lead_id },
        );
        break;
      case "remove_member":
        response = await call("POST", "/api/leads/bulk", {
          action: "set_lists",
          ids: [op.lead_id],
          add_list_ids: [],
          remove_list_ids: [listId(op.list_id)],
        });
        break;
      case "set_priority":
        response = await call("PATCH", `/api/leads/${op.lead_id}`, {
          priority: op.priority,
        });
        break;
      case "tag_company": {
        const made = await call("POST", "/api/tags", { name: op.tag });
        const { tag } = (await made.json()) as { tag?: { id: string } };
        response = await call("POST", `/api/companies/${op.company_id}/tags`, {
          tag_id: tag?.id,
        });
        break;
      }
      case "create_template":
        response = await call("POST", "/api/templates", op.input);
        break;
      case "pause_sequence":
        response = await call("POST", `/api/sequences/${op.id}/pause`);
        break;
    }
    if (!response.ok) {
      if (op.op === "add_member") notAdded.add(`${op.group}:${op.lead_id}`);
      failed.push(op);
    }
  }
  return failed;
}
