"use client";

import { LoadingWord } from "@/components/common/loading-word";
import { useId, useState, type FormEvent } from "react";
import { ChevronDownIcon, Loader2Icon, UploadIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { friendlyApiErrorPayload } from "@/lib/api/error-copy";
import { sanitizeInput } from "@/lib/leads/format-input";
import { leadCreateSchema } from "@/lib/leads/schema";
import { companyManualSchema } from "@/lib/companies/schema";

interface Field {
  key: string;
  label: string;
  maxLength: number;
  placeholder?: string;
  type?: "tel";
  inputMode?: "email";
  options?: readonly { value: string; label: string }[];
  /** Takes the whole row. */
  wide?: boolean;
}

const FORMS = {
  leads: {
    title: "Add contact",
    url: "/api/leads/manual",
    schema: leadCreateSchema,
    required: "full_name",
    fields: [
      { key: "full_name", label: "Full name", maxLength: 200, wide: true },
      { key: "email", label: "Email", maxLength: 320, inputMode: "email" },
      {
        key: "phone",
        label: "Phone number",
        maxLength: 40,
        type: "tel",
        placeholder: "(555) 123-4567",
      },
      { key: "company", label: "Company", maxLength: 200 },
      { key: "job_title", label: "Job title", maxLength: 200 },
      {
        key: "location",
        label: "Location",
        maxLength: 200,
        placeholder: "City, State",
      },
      {
        key: "linkedin_url",
        label: "LinkedIn URL",
        maxLength: 500,
        placeholder: "linkedin.com/in/name",
      },
      {
        key: "priority",
        label: "Priority",
        maxLength: 6,
        options: [
          { value: "low", label: "Low" },
          { value: "medium", label: "Medium" },
          { value: "high", label: "High" },
        ],
        wide: true,
      },
    ] satisfies Field[] as Field[],
  },
  companies: {
    title: "Add company",
    url: "/api/companies/manual",
    schema: companyManualSchema,
    required: "name",
    fields: [
      { key: "name", label: "Company name", maxLength: 200, wide: true },
      {
        key: "website",
        label: "Website",
        maxLength: 500,
        placeholder: "acme.com",
        wide: true,
      },
      { key: "location", label: "Location", maxLength: 200 },
      {
        key: "industry",
        label: "Industry",
        maxLength: 100,
        placeholder: "e.g. Fintech",
      },
      { key: "size", label: "Size", maxLength: 100 },
      {
        key: "linkedin_url",
        label: "LinkedIn URL",
        maxLength: 500,
        placeholder: "linkedin.com/company/name",
        wide: true,
      },
      {
        key: "tags",
        label: "Tags",
        maxLength: 500,
        placeholder: "Separate with commas",
        wide: true,
      },
    ] satisfies Field[] as Field[],
  },
};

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

interface ManualAddDialogProps {
  kind: keyof typeof FORMS;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The list the new record is added to. */
  listId: string;
  onAdded: () => void;
  onImportCsv: () => void;
}

/** Fills every column by hand; CSV import sits at the bottom. */
export function ManualAddDialog({
  kind,
  open,
  onOpenChange,
  listId,
  onAdded,
  onImportCsv,
}: ManualAddDialogProps) {
  const form = FORMS[kind];
  const idBase = useId();
  const [values, setValues] = useState<Record<string, string>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  // The record exists but something is left to report; it must not be resent.
  const [added, setAdded] = useState(false);

  function close() {
    setValues({});
    setErrors({});
    setFormError(null);
    setPending(false);
    setAdded(false);
    onOpenChange(false);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || added || listId === "") return;

    // Blank fields are left out, so the schema stores them as empty.
    const filled = Object.fromEntries(
      Object.entries(values).filter(([, value]) => value.trim() !== ""),
    );
    const body =
      kind === "leads"
        ? { ...filled, list_ids: [listId] }
        : { ...filled, list_id: listId };
    const parsed = form.schema.safeParse(body);
    if (!parsed.success) {
      setErrors(
        Object.fromEntries(
          parsed.error.issues.map((issue) => [
            String(issue.path[0]),
            issue.message,
          ]),
        ),
      );
      return;
    }

    setErrors({});
    setFormError(null);
    setPending(true);
    try {
      const response = await fetch(form.url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!response.ok) {
        const payload: unknown = await response.json().catch(() => null);
        setFormError(friendlyApiErrorPayload(payload));
        setPending(false);
        return;
      }
      const created: unknown = await response.json().catch(() => null);
      const notice = (created as { notice?: unknown } | null)?.notice;
      const phone = "phone" in parsed.data ? parsed.data.phone : null;
      // The contact exists from here on, so a failed check or write of the
      // number is reported as such and never as a failed add.
      const problems = typeof notice === "string" ? [notice] : [];
      if (
        phone &&
        !(await ensurePhoneSaved(created, phone).catch(() => false))
      ) {
        problems.push(
          "The contact was added, but the phone number did not save. Close this and double-click the phone cell to add it.",
        );
      }
      if (problems.length > 0) {
        setAdded(true);
        setPending(false);
        onAdded();
        setFormError(problems.join(" "));
        return;
      }
      close();
      onAdded();
    } catch {
      setFormError("Something went wrong. Try again.");
      setPending(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next && !pending) close();
      }}
    >
      <DialogContent
        className="max-h-[92vh] gap-6 overflow-y-auto p-8 sm:max-w-2xl"
        aria-describedby={undefined}
      >
        <DialogHeader>
          <DialogTitle>{form.title}</DialogTitle>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-6" noValidate>
          <div className="grid grid-cols-1 gap-x-5 gap-y-5 sm:grid-cols-2">
            {form.fields.map((field) => {
              const id = `${idBase}-${field.key}`;
              const error = errors[field.key];
              const change = (value: string) =>
                setValues((current) => ({
                  ...current,
                  [field.key]: sanitizeInput(field.key, value),
                }));
              return (
                <div
                  key={field.key}
                  className={field.wide ? "space-y-2.5 sm:col-span-2" : "space-y-2.5"}
                >
                  <Label htmlFor={id}>{field.label}</Label>
                  {field.options ? (
                    <div className="relative">
                      <select
                        id={id}
                        value={values[field.key] ?? ""}
                        onChange={(event) => change(event.target.value)}
                        disabled={pending || added}
                        className="h-11 w-full rounded-md border border-input appearance-none bg-transparent pr-9 pl-3 text-base md:text-sm dark:bg-input/30 outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
                      >
                        <option value="">—</option>
                        {field.options.map((option) => (
                          <option key={option.value} value={option.value}>
                            {option.label}
                          </option>
                        ))}
                      </select>
                      <ChevronDownIcon
                        aria-hidden="true"
                        className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-muted-foreground"
                      />
                    </div>
                  ) : (
                    <Input
                      id={id}
                      className="h-11"
                      type={field.type ?? "text"}
                      inputMode={field.inputMode}
                      value={values[field.key] ?? ""}
                      onChange={(event) => change(event.target.value)}
                      maxLength={field.maxLength}
                      placeholder={field.placeholder}
                      autoComplete="off"
                      disabled={pending || added}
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
            })}
          </div>

          {pending ? (
            <p
              role="status"
              className="flex items-center gap-2 text-sm text-muted-foreground"
            >
              <Loader2Icon aria-hidden="true" className="size-4 animate-spin" />
              <LoadingWord />
            </p>
          ) : null}

          {formError !== null ? (
            <p role="alert" className="text-sm text-destructive">
              {formError}
            </p>
          ) : null}

          <DialogFooter className="*:sm:min-w-36">
            <Button
              type="button"
              variant="outline"
              disabled={pending}
              onClick={() => {
                close();
                onImportCsv();
              }}
            >
              <UploadIcon aria-hidden="true" />
              Import CSV
            </Button>
            <Button
              type="submit"
              variant="brand"
              disabled={pending || added || (values[form.required] ?? "").trim() === ""}
            >
              {pending ? <LoadingWord /> : form.title}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
