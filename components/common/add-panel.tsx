"use client";

import {
  useEffect,
  useId,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
  type RefObject,
} from "react";
import { ChevronDownIcon, XIcon } from "lucide-react";
import { Dialog as DialogPrimitive } from "radix-ui";

import {
  RocketProgress,
  useRocketFall,
} from "@/components/common/rocket-progress";
import { CsvImportMenu } from "@/components/import/csv-import-menu";
import {
  PRIORITY_BADGE_CLASS,
  PRIORITY_DOT_CLASS,
  PRIORITY_LABELS,
} from "@/components/leads/priority-cell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogPortal,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { friendlyApiErrorPayload } from "@/lib/api/error-copy";
import {
  COMPANY_NOTHING_FOUND,
  companyFindSchema,
} from "@/lib/companies/find-schema";
import { leadAutoCreateSchema } from "@/lib/leads/auto-create";
import { sanitizeInput } from "@/lib/leads/format-input";
import { LEAD_PRIORITIES } from "@/lib/leads/types";
import {
  COMPANY_STAGES,
  CONTACT_STAGES,
  DONE_STAGE,
  FIND_LIMIT_MS,
  FIND_TIMED_OUT,
  type ProgressStage,
} from "@/lib/progress/stages";
import { PROGRESS_TYPE, readProgressResponse } from "@/lib/progress/stream";
import { cn } from "@/lib/utils";

export interface PanelFieldSpec {
  /** The request body's key. */
  key: string;
  label: string;
  maxLength: number;
  /** For the priority menu, the words shown while nothing is picked. */
  placeholder: string;
  type?: "tel";
  inputMode?: "email" | "url";
  /** Picked from the colored menu rather than typed. */
  priority?: boolean;
  /** Takes the whole row. */
  wide?: boolean;
}

const PRIORITY_FIELD: PanelFieldSpec = {
  key: "priority",
  label: "Priority",
  maxLength: 6,
  placeholder: "Select priority",
  priority: true,
};

/** One of these two is needed beside the name. */
const identifierFields = (linkedin: string): PanelFieldSpec[] => [
  {
    key: "domain",
    label: "Website",
    maxLength: 500,
    inputMode: "url",
    placeholder: "acme.com",
    wide: true,
  },
  {
    key: "linkedin_url",
    label: "LinkedIn",
    maxLength: 500,
    inputMode: "url",
    placeholder: linkedin,
    wide: true,
  },
];

export const PANEL_FORMS = {
  leads: {
    title: "Add contact",
    url: "/api/leads",
    schema: leadAutoCreateSchema,
    stages: CONTACT_STAGES,
    nameKey: "full_name",
    nothingFound:
      "The contact was added, but nothing was found about them. Check the spelling of the name and the website.",
    name: {
      key: "full_name",
      label: "Full name",
      maxLength: 200,
      placeholder: "Jane Doe",
      wide: true,
    },
    identifiers: identifierFields("linkedin.com/in/name"),
    rest: [
      {
        key: "email",
        label: "Email",
        maxLength: 320,
        inputMode: "email",
        placeholder: "jane@acme.com",
      },
      {
        key: "phone",
        label: "Phone number",
        maxLength: 40,
        type: "tel",
        placeholder: "(555) 123-4567",
      },
      {
        key: "company",
        label: "Company",
        maxLength: 200,
        placeholder: "Acme",
      },
      {
        key: "job_title",
        label: "Job title",
        maxLength: 200,
        placeholder: "e.g. Recruiter",
      },
      {
        key: "location",
        label: "Location",
        maxLength: 200,
        placeholder: "City, State",
      },
      PRIORITY_FIELD,
    ] satisfies PanelFieldSpec[] as PanelFieldSpec[],
  },
  companies: {
    title: "Add company",
    url: "/api/companies/find",
    schema: companyFindSchema,
    stages: COMPANY_STAGES,
    nameKey: "name",
    nothingFound: COMPANY_NOTHING_FOUND,
    name: {
      key: "name",
      label: "Company name",
      maxLength: 200,
      placeholder: "Acme",
      wide: true,
    },
    identifiers: identifierFields("linkedin.com/company/name"),
    rest: [
      {
        key: "location",
        label: "Location",
        maxLength: 200,
        placeholder: "City, State",
      },
      {
        key: "industry",
        label: "Industry",
        maxLength: 100,
        placeholder: "e.g. Fintech",
      },
      {
        key: "size",
        label: "Size",
        maxLength: 100,
        placeholder: "e.g. 51-200",
      },
      PRIORITY_FIELD,
      {
        key: "tags",
        label: "Tags",
        maxLength: 500,
        placeholder: "Separate with commas",
        wide: true,
      },
    ] satisfies PanelFieldSpec[] as PanelFieldSpec[],
  },
};

type Kind = keyof typeof PANEL_FORMS;

const GENERIC_ERROR = "Something went wrong. Try again.";
const PHONE_NOT_SAVED =
  "The contact was added, but the phone number did not save. Close this and double-click the phone cell to add it.";
/** Long enough to see the rocket arrive before the panel closes. */
const ARRIVAL_MS = 600;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

/** Whether the saved record came back with none of what research is for. */
function foundNothing(kind: Kind, payload: unknown): boolean {
  if (!isRecord(payload)) return false;
  if (kind === "companies") return payload.found === false;
  if (!isRecord(payload.lead)) return false;
  const { email, company, job_title } = payload.lead;
  return !email && !company && !job_title;
}

/**
 * Confirms the new contact really holds the typed number, and if not writes it
 * with the same request a table-cell edit sends. A number is never lost quietly.
 */
async function ensurePhoneSaved(
  created: unknown,
  phone: string,
): Promise<boolean> {
  const { lead } = created as { lead: { id: string; phone?: string | null } };
  if (lead.phone === phone) return true;

  const response = await fetch(`/api/leads/${lead.id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ phone }),
  });
  if (!response.ok) return false;
  const saved = (await response.json()) as { lead: { phone?: string | null } };
  return saved.lead.phone === phone;
}

interface AddPanelProps {
  kind: Kind;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The list the new record is added to. */
  listId: string;
  /** Refreshes the table after the record was, or may have been, created. */
  onAdded: () => void;
  /** Called after a CSV import, even a partial one. */
  onImported: () => void;
}

/**
 * The panel that slides in from the right to add a contact or company. A name
 * plus a website or LinkedIn page is enough: typed values are kept and the
 * server researches the blank ones.
 */
export function AddPanel(props: AddPanelProps) {
  const { open, onOpenChange } = props;
  // Held out here so a falling rocket outlives the panel.
  const rocket = useRocketFall();
  const cancel = useRef<() => void>(() => {});

  function handleOpenChange(next: boolean) {
    if (!next) cancel.current();
    onOpenChange(next);
  }

  return (
    <>
      {rocket.falling}
      <SidePanel open={open} onOpenChange={handleOpenChange}>
        <AddForm
          {...props}
          rocket={rocket}
          cancelRef={cancel}
          close={() => handleOpenChange(false)}
        />
      </SidePanel>
    </>
  );
}

/** The panel on the right, two fifths of the page, that Add, Edit and the profiles share. */
export function SidePanel({
  open,
  onOpenChange,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  children: ReactNode;
}) {
  // Following a link in the main nav leaves the panel, also when the link is
  // to the page already showing.
  useEffect(() => {
    if (!open) return;
    function handleClick(event: MouseEvent) {
      // A new-tab click leaves this page as it is.
      if (event.metaKey || event.ctrlKey || event.shiftKey) return;
      const target = event.target as Element;
      if (target.closest('aside[aria-label="Primary"] a')) onOpenChange(false);
    }
    document.addEventListener("click", handleClick, true);
    return () => document.removeEventListener("click", handleClick, true);
  }, [open, onOpenChange]);

  return (
    // Not modal, so the main nav and the account pop-out stay usable.
    <Dialog open={open} onOpenChange={onOpenChange} modal={false}>
      <DialogPortal>
        {/* Blocks the page, but not the nav rail to its left. */}
        <div aria-hidden="true" className="fixed inset-y-0 right-0 left-0 z-40 md:left-16" />
        {/* Unmounted once it has slid out, which clears the form. */}
        <DialogPrimitive.Content
          data-slot="dialog-content"
          aria-describedby={undefined}
          className="fixed inset-y-0 right-0 z-50 flex w-full flex-col border-l border-border bg-card text-foreground shadow-2xl outline-none ease-out data-[state=closed]:animate-out data-[state=closed]:duration-200 data-[state=closed]:slide-out-to-right data-[state=open]:animate-in data-[state=open]:duration-300 data-[state=open]:slide-in-from-right sm:w-2/5 sm:min-w-[26rem]"
          onInteractOutside={(event) => {
            // A stray click must not throw away typing or a running search.
            event.preventDefault();
          }}
        >
          {children}
        </DialogPrimitive.Content>
      </DialogPortal>
    </Dialog>
  );
}

export function PanelHeader({ title }: { title: string }) {
  return (
    // As tall as the page's top row, so title and line run level with it.
    <div className="flex shrink-0 items-center justify-between gap-4 border-b border-border px-6 py-4 md:h-16 md:py-0">
      <DialogTitle>{title}</DialogTitle>
      <DialogPrimitive.Close className="-mr-1 rounded-xs text-muted-foreground transition-colors outline-none hover:text-foreground focus-visible:text-foreground">
        <XIcon aria-hidden="true" className="size-4" />
        <span className="sr-only">Close</span>
      </DialogPrimitive.Close>
    </div>
  );
}

export const PANEL_BODY =
  "grid min-h-0 flex-1 grid-cols-2 content-start gap-x-4 gap-y-[19px] overflow-y-auto px-6 py-4";

/**
 * The priority menu, in the colors the tables use. Choosing the level already
 * set clears it, as in a table cell.
 */
function PriorityMenu({
  id,
  value,
  placeholder,
  disabled,
  onChange,
}: {
  id: string;
  value: string;
  placeholder: string;
  disabled: boolean;
  onChange: (value: string) => void;
}) {
  const current = LEAD_PRIORITIES.find((level) => level === value);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        id={id}
        disabled={disabled}
        className="flex h-10 w-full items-center justify-between gap-2 rounded-md border border-input bg-transparent px-3 text-base outline-none focus-visible:border-ring disabled:cursor-not-allowed disabled:opacity-50 md:text-sm dark:bg-input/30 data-[state=open]:rounded-b-none"
      >
        {current ? (
          <Badge
            variant="outline"
            className={cn("font-normal", PRIORITY_BADGE_CLASS[current])}
          >
            {PRIORITY_LABELS[current]}
          </Badge>
        ) : (
          <span className="text-muted-foreground">{placeholder}</span>
        )}
        <ChevronDownIcon
          aria-hidden="true"
          className="size-4 shrink-0 text-muted-foreground"
        />
      </DropdownMenuTrigger>
      {/* Always downwards. The rows are sized so the menu's bottom border lands
          on that of the box in the row below (Tags, on a company). */}
      <DropdownMenuContent
        align="start"
        side="bottom"
        sideOffset={-1}
        avoidCollisions={false}
        className="w-(--radix-dropdown-menu-trigger-width) rounded-t-none rounded-b-md border-input p-0"
      >
        {LEAD_PRIORITIES.map((level) => (
          <DropdownMenuItem
            key={level}
            role="menuitemradio"
            aria-checked={current === level}
            className={cn(
              "h-[26px] rounded-none py-0 focus:text-foreground",
              current === level ? "text-foreground" : "text-muted-foreground",
            )}
            onSelect={() => onChange(current === level ? "" : level)}
          >
            <span
              aria-hidden="true"
              className={cn(
                "size-2.5 shrink-0 rounded-full",
                PRIORITY_DOT_CLASS[level],
              )}
            />
            <span className="flex-1">{PRIORITY_LABELS[level]}</span>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** One labelled box or menu in a side panel. */
export function PanelField({
  field,
  id,
  value,
  error,
  disabled,
  autoFocus,
  required,
  onChange,
}: {
  field: PanelFieldSpec;
  id: string;
  value: string;
  error: string | undefined;
  disabled: boolean;
  autoFocus?: boolean;
  /** Marks the label with an asterisk. */
  required?: boolean;
  onChange: (value: string) => void;
}) {
  return (
    <div
      className={field.wide ? "col-span-2 space-y-1.5" : "min-w-0 space-y-1.5"}
    >
      <Label htmlFor={id}>
        {required ? `${field.label}*` : field.label}
      </Label>
      {field.priority ? (
        <PriorityMenu
          id={id}
          value={value}
          placeholder={field.placeholder}
          disabled={disabled}
          onChange={onChange}
        />
      ) : (
        <Input
          id={id}
          className="h-10"
          type={field.type ?? "text"}
          inputMode={field.inputMode}
          spellCheck={field.inputMode ? false : undefined}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          maxLength={field.maxLength}
          placeholder={field.placeholder}
          autoComplete="off"
          autoFocus={autoFocus}
          disabled={disabled}
          aria-invalid={error !== undefined}
          aria-describedby={error ? `${id}-error` : undefined}
        />
      )}
      {error ? (
        <p id={`${id}-error`} className="text-xs text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}

function AddForm({
  kind,
  listId,
  onAdded,
  onImported,
  rocket,
  cancelRef,
  close,
}: AddPanelProps & {
  rocket: ReturnType<typeof useRocketFall>;
  cancelRef: RefObject<() => void>;
  close: () => void;
}) {
  const form = PANEL_FORMS[kind];
  const idBase = useId();
  const [values, setValues] = useState<Record<string, string>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  // The record exists but something is left to report; it must not be resent.
  const [added, setAdded] = useState(false);
  const [stage, setStage] = useState<ProgressStage>(form.stages.search);
  const requestAbort = useRef<AbortController | null>(null);

  useEffect(() => {
    cancelRef.current = () => {
      if (requestAbort.current === null) return;
      // Before the bar goes, while the rocket still has a place to fall from.
      rocket.drop();
      requestAbort.current.abort();
      requestAbort.current = null;
      // A cancelled search may have saved just before.
      onAdded();
    };
  });

  useEffect(() => {
    return () => requestAbort.current?.abort();
  }, []);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || added || listId === "") return;

    // Blank fields are left out, so they are the ones researched.
    const filled = Object.fromEntries(
      Object.entries(values).filter(([, value]) => value.trim() !== ""),
    );
    const parsed = form.schema.safeParse(
      kind === "leads"
        ? { ...filled, list_ids: [listId] }
        : { ...filled, list_id: listId },
    );
    if (!parsed.success) {
      const next: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        next[String(issue.path[0])] ??= issue.message;
      }
      setErrors(next);
      return;
    }

    setErrors({});
    setFormError(null);
    setStage(form.stages.search);
    setPending(true);

    const controller = new AbortController();
    requestAbort.current = controller;
    let timedOut = false;
    const limit = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, FIND_LIMIT_MS);
    const current = () => requestAbort.current === controller;

    try {
      const request = await fetch(form.url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: PROGRESS_TYPE,
        },
        body: JSON.stringify(parsed.data),
        signal: controller.signal,
      });
      const response = await readProgressResponse(
        request,
        setStage,
        controller.signal,
      );
      clearTimeout(limit);
      const payload: unknown = await response.json().catch(() => null);
      if (!current()) return;

      if (!response.ok) {
        rocket.drop();
        const fields =
          isRecord(payload) && isRecord(payload.field_errors)
            ? (payload.field_errors as Record<string, string>)
            : null;
        setErrors(fields ?? {});
        setFormError(
          fields?.list_ids ??
            fields?.list_id ??
            friendlyApiErrorPayload(payload),
        );
        return;
      }

      setStage(DONE_STAGE);
      await new Promise((resolve) => setTimeout(resolve, ARRIVAL_MS));
      if (!current()) return;
      // Nothing left to cancel.
      requestAbort.current = null;
      onAdded();

      const phone = "phone" in parsed.data ? (parsed.data.phone ?? null) : null;
      // The contact exists from here on, so a failed check or write of the
      // number is reported as such and never as a failed add.
      if (
        phone &&
        !(await ensurePhoneSaved(payload, phone).catch(() => false))
      ) {
        setAdded(true);
        setPending(false);
        setFormError(PHONE_NOT_SAVED);
        return;
      }
      if (foundNothing(kind, payload)) {
        setAdded(true);
        setPending(false);
        setFormError(form.nothingFound);
        return;
      }
      close();
    } catch {
      // Closed or cancelled by the user: nothing to report.
      if (controller.signal.aborted && !timedOut) return;
      rocket.drop();
      setFormError(timedOut ? FIND_TIMED_OUT : GENERIC_ERROR);
      // In case it was saved as time ran out.
      if (timedOut) onAdded();
    } finally {
      clearTimeout(limit);
      if (current()) {
        requestAbort.current = null;
        setPending(false);
      }
    }
  }

  function renderField(field: PanelFieldSpec) {
    return (
      <PanelField
        key={field.key}
        field={field}
        id={`${idBase}-${field.key}`}
        value={values[field.key] ?? ""}
        error={errors[field.key]}
        disabled={pending || added}
        autoFocus={field.key === form.nameKey}
        required={
          field.key === form.nameKey ||
          form.identifiers.some((other) => other.key === field.key)
        }
        onChange={(value) => {
          setValues((current) => ({
            ...current,
            [field.key]: sanitizeInput(
              field.key === "domain" ? "identifier" : field.key,
              value,
            ),
          }));
          setErrors((current) => {
            const next = { ...current };
            delete next[field.key];
            if (field.inputMode === "url") delete next.identifiers;
            return next;
          });
        }}
      />
    );
  }

  const filledIn = (key: string) => (values[key] ?? "").trim() !== "";
  const ready =
    filledIn(form.nameKey) &&
    form.identifiers.some((field) => filledIn(field.key));

  return (
    <form
      onSubmit={handleSubmit}
      className="flex min-h-0 flex-1 flex-col"
      noValidate
    >
      <PanelHeader title={form.title} />

      <div className={PANEL_BODY}>
        {renderField(form.name)}
        {form.identifiers.map(renderField)}
        {errors.identifiers ? (
          <p
            role="alert"
            className="col-span-2 -mt-[13px] text-xs text-destructive"
          >
            {errors.identifiers}
          </p>
        ) : null}
        {form.rest.map(renderField)}
      </div>

      {/* Its line meets the one above the profile circle in the left nav. */}
      <div
        data-panel-footer
        className={cn(
          "space-y-3 border-t border-border px-6 py-4 md:py-2.5",
          // Twice the room above the search bar while it shows.
          pending && "pt-8 md:pt-5",
        )}
      >
        {pending ? (
          // And twice the room between its line and the buttons.
          <div className="mb-[31px]">
            <RocketProgress stage={stage} rocketRef={rocket.rocketRef} />
          </div>
        ) : null}
        {formError !== null ? (
          <p role="alert" className="text-sm text-destructive">
            {formError}
          </p>
        ) : null}
        <div className="grid grid-cols-2 gap-2">
          <CsvImportMenu
            kind={kind}
            listId={listId === "" ? null : listId}
            disabled={pending}
            onImported={onImported}
          />
          <Button
            type="submit"
            variant="brand"
            disabled={pending || added || listId === "" || !ready}
          >
            {form.title}
          </Button>
        </div>
      </div>
    </form>
  );
}
