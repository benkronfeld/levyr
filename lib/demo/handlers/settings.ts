/**
 * Settings routes over the tab's store: same schemas, shapes and error codes as
 * the real ones. Connecting and disconnecting a mailbox stay unavailable.
 */

import {
  mailboxUpdateSchema,
  settingsUpdateSchema,
} from "@/lib/settings/schema";

import { demoError, demoJson, type DemoRoute } from "../router";
import { getDemoState, updateDemoState } from "../store";


function fieldErrors(error: {
  issues: readonly { path: PropertyKey[]; message: string }[];
}): Record<string, string> {
  const result: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.length > 0 ? issue.path.join(".") : "body";
    result[key] ??= issue.message;
  }
  return result;
}

function invalid(errors: Record<string, string>): Response {
  return demoError("invalid_request", 400, { field_errors: errors });
}

export const settingsRoutes: DemoRoute[] = [
  {
    method: "GET",
    pattern: /^\/api\/mailboxes$/,
    handle: () => demoJson({ mailboxes: getDemoState().mailboxes }),
  },
  {
    method: "PATCH",
    pattern: new RegExp("^/api/mailboxes/(?<id>[^/]+)$"),
    handle: ({ params, body }) => {
      const parsed = mailboxUpdateSchema.safeParse(body);
      if (!parsed.success) return invalid(fieldErrors(parsed.error));

      const mailbox = updateDemoState((draft) => {
        const found = draft.mailboxes.find((row) => row.id === params.id);
        return found && Object.assign(found, parsed.data);
      });
      return mailbox
        ? demoJson({ mailbox })
        : demoError("mailbox_not_found", 404);
    },
  },
  {
    method: "DELETE",
    pattern: new RegExp("^/api/mailboxes/(?<id>[^/]+)$"),
    handle: () => demoError("demo_unavailable", 403),
  },
  {
    method: "GET",
    pattern: /^\/api\/settings$/,
    handle: () => demoJson({ settings: getDemoState().settings }),
  },
  {
    method: "PATCH",
    pattern: /^\/api\/settings$/,
    handle: ({ body }) => {
      const parsed = settingsUpdateSchema.safeParse(body);
      if (!parsed.success) return invalid(fieldErrors(parsed.error));

      // Checked against the merged row, as the real route does.
      const settings = { ...getDemoState().settings, ...parsed.data };
      const merged = settingsUpdateSchema.safeParse(settings);
      if (!merged.success) return invalid(fieldErrors(merged.error));

      updateDemoState((draft) => {
        draft.settings = settings;
      });
      return demoJson({ settings });
    },
  },
];
