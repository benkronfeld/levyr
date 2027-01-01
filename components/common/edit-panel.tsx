"use client";

import {
  useId,
  useRef,
  useState,
  type FormEvent,
  type RefObject,
} from "react";

import {
  PANEL_BODY,
  PANEL_FORMS,
  PanelField,
  PanelHeader,
  SidePanel,
  type PanelFieldSpec,
} from "@/components/common/add-panel";
import { Button } from "@/components/ui/button";
import {
  friendlyApiErrorPayload,
  friendlyApiErrorResponse,
} from "@/lib/api/error-copy";
import { companyUpdateSchema } from "@/lib/companies/schema";
import { tagNameKey } from "@/lib/companies/tags";
import { typedTagNames } from "@/lib/companies/typed-tags";
import type { CompanyRow } from "@/lib/companies/types";
import { sanitizeInput } from "@/lib/leads/format-input";
import { leadUpdateSchema } from "@/lib/leads/schema";
import type { LeadRow } from "@/lib/leads/types";
import { tagCreateSchema } from "@/lib/tags/schema";
import type { Tag } from "@/lib/tags/types";

const GENERIC_ERROR = "Something went wrong. Try again.";
const DUPLICATE_EMAIL = "A contact with this email already exists.";
const TAGS_NOT_SAVED = "The company was saved, but its tags were not.";
/** The panel's slide out, after which its owner may drop it. */
const SLIDE_OUT_MS = 200;

type Target =
  | { kind: "leads"; record: LeadRow; onSaved: (lead: LeadRow) => void }
  | { kind: "companies"; record: CompanyRow; onSaved: () => void };

type EditPanelProps = Target & { onClose: () => void };

/** The Add panel's boxes for what is stored. A contact has no website. */
function editFields(kind: Target["kind"]): PanelFieldSpec[] {
  const form = PANEL_FORMS[kind];
  const identifiers = form.identifiers.flatMap((field) => {
    if (field.key !== "domain") return [field];
    return kind === "companies" ? [{ ...field, key: "website" }] : [];
  });
  return [form.name, ...identifiers, ...form.rest];
}

function storedValues(target: Target): Record<string, string> {
  const record = target.record as unknown as Record<string, unknown>;
  return Object.fromEntries(
    editFields(target.kind).map(({ key }) => {
      if (key === "tags" && target.kind === "companies") {
        return [key, target.record.tags.map((tag) => tag.name).join(", ")];
      }
      return [key, typeof record[key] === "string" ? record[key] : ""];
    }),
  );
}

/** Makes the company's tags match the typed, comma-separated names. */
async function saveTags(company: CompanyRow, typed: string): Promise<boolean> {
  const names = new Map<string, string>();
  const stored = company.tags.map((tag) => tag.name);
  for (const part of typedTagNames(typed, stored)) {
    const parsed = tagCreateSchema.safeParse({ name: part });
    if (!parsed.success) return false;
    names.set(tagNameKey(parsed.data.name), parsed.data.name);
  }
  const endpoint = `/api/companies/${company.id}/tags`;
  const send = (url: string, method: string, body?: unknown) =>
    fetch(url, {
      method,
      headers: { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });

  const applied = new Set(company.tags.map((tag) => tagNameKey(tag.name)));
  for (const [key, name] of names) {
    if (applied.has(key)) continue;
    const created = await send("/api/tags", "POST", { name });
    if (!created.ok) return false;
    const { tag } = (await created.json()) as { tag: Tag };
    if (!(await send(endpoint, "POST", { tag_id: tag.id })).ok) return false;
  }
  for (const tag of company.tags) {
    if (names.has(tagNameKey(tag.name))) continue;
    const removed = await send(
      `${endpoint}?tag_id=${encodeURIComponent(tag.id)}`,
      "DELETE",
    );
    if (!removed.ok && removed.status !== 404) return false;
  }
  return true;
}

/**
 * Edit contact or company: the Add panel, filled in. Lists are not changed
 * here.
 */
export function EditPanel(props: EditPanelProps) {
  const [open, setOpen] = useState(true);
  // While a save is in flight the panel stays, so its result is seen and never
  // lands on a panel opened after it.
  const savingRef = useRef(false);

  /** Slides out, then tells the owner, which unmounts the panel. */
  function leave(then: () => void) {
    setOpen(false);
    setTimeout(then, SLIDE_OUT_MS);
  }

  return (
    <SidePanel
      open={open}
      onOpenChange={(next) => {
        if (!next && !savingRef.current) leave(props.onClose);
      }}
    >
      <EditForm {...props} leave={leave} savingRef={savingRef} />
    </SidePanel>
  );
}

function EditForm(
  props: EditPanelProps & {
    leave: (then: () => void) => void;
    savingRef: RefObject<boolean>;
  },
) {
  const { kind, record, leave, savingRef, onClose } = props;
  const idBase = useId();
  const [values, setValues] = useState(() => storedValues(props));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const title = kind === "leads" ? "Edit contact" : "Edit company";
  const nameKey = PANEL_FORMS[kind].nameKey;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setFormError(null);

    const { tags, priority, linkedin_url, ...rest } = values;
    const body = {
      ...rest,
      priority: priority || null,
      // A contact's link is sent only when edited, so an older one never
      // blocks other edits.
      linkedin_url:
        kind === "leads" && linkedin_url === (record.linkedin_url ?? "")
          ? undefined
          : linkedin_url,
    };
    const parsed = (
      kind === "leads" ? leadUpdateSchema : companyUpdateSchema
    ).safeParse(body);
    if (!parsed.success) {
      const next: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        next[String(issue.path[0])] ??= issue.message;
      }
      setErrors(next);
      return;
    }

    setErrors({});
    setPending(true);
    savingRef.current = true;
    try {
      const path = kind === "leads" ? "leads" : "companies";
      const response = await fetch(`/api/${path}/${record.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(parsed.data),
      });
      if (!response.ok) {
        const payload = (await response
          .clone()
          .json()
          .catch(() => null)) as {
          error?: string;
          field_errors?: Record<string, string>;
        } | null;
        setErrors(payload?.field_errors ?? {});
        setFormError(
          payload?.error === "duplicate_email"
            ? DUPLICATE_EMAIL
            : payload
              ? friendlyApiErrorPayload(payload)
              : await friendlyApiErrorResponse(response),
        );
        return;
      }

      if (props.kind === "leads") {
        const { lead } = (await response.json()) as { lead: LeadRow };
        leave(() => props.onSaved(lead));
        return;
      }
      if (!(await saveTags(props.record, tags ?? "").catch(() => false))) {
        setFormError(TAGS_NOT_SAVED);
        return;
      }
      leave(props.onSaved);
    } catch {
      setFormError(GENERIC_ERROR);
    } finally {
      setPending(false);
      savingRef.current = false;
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="flex min-h-0 flex-1 flex-col"
      noValidate
    >
      <PanelHeader title={title} />

      <div className={PANEL_BODY}>
        {editFields(kind).map((field) => (
          <PanelField
            key={field.key}
            field={field}
            id={`${idBase}-${field.key}`}
            value={values[field.key] ?? ""}
            error={errors[field.key]}
            disabled={pending}
            autoFocus={field.key === nameKey}
            onChange={(value) => {
              setValues((current) => ({
                ...current,
                [field.key]: sanitizeInput(field.key, value),
              }));
              setErrors((current) => {
                const next = { ...current };
                delete next[field.key];
                return next;
              });
            }}
          />
        ))}
      </div>

      <div className="space-y-3 border-t border-border px-6 py-4 md:py-2.5">
        {formError !== null ? (
          <p role="alert" className="text-sm text-destructive">
            {formError}
          </p>
        ) : null}
        <div className="grid grid-cols-2 gap-2">
          <Button
            type="button"
            variant="outline"
            disabled={pending}
            onClick={() => leave(onClose)}
          >
            Cancel
          </Button>
          <Button
            type="submit"
            variant="brand"
            disabled={pending || (values[nameKey] ?? "").trim() === ""}
          >
            {pending ? "Saving..." : "Save"}
          </Button>
        </div>
      </div>
    </form>
  );
}
