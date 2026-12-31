"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CheckIcon, PencilIcon, XIcon } from "lucide-react";
import { Dialog as DialogPrimitive } from "radix-ui";

import { SidePanel } from "@/components/common/add-panel";

import { CompanyAvatar } from "@/components/common/company-avatar";
import { ContactAvatar } from "@/components/common/contact-avatar";
import { CompanyProfileBody } from "@/components/profile/company-profile";
import { PersonProfileBody } from "@/components/profile/person-profile";
import { usePersonData, usePopupData } from "@/components/profile/popup-data";
import {
  EditableValue,
  ProfileEditContext,
  useProfileEdit,
  type ProfileLists,
} from "@/components/profile/profile-editor";
import { ExternalLink, Note, Section } from "@/components/profile/shared";
import { useProfile } from "@/components/profile/use-profile";
import { DialogTitle } from "@/components/ui/dialog";
import { capBio } from "@/lib/bio/text";
import type { CompanyRow } from "@/lib/companies/types";
import type { LeadRow } from "@/lib/leads/types";
import { companyPopupKey } from "@/lib/profile/popup";
import type { CompanyProfile, PersonProfile } from "@/lib/profile/types";

type ContactProfileDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The record's bio; generated server-side when the record is added. */
  bio: string | null;
} & (
  | {
      kind: "person";
      lead: LeadRow;
      /** The name was followed to the person's list: close every popup. */
      onNavigate: () => void;
    }
  | {
      kind: "company";
      company: CompanyRow;
      onOpenContact: (id: string) => void;
    }
);

const HEADER_BUTTON =
  "cursor-pointer rounded-xs text-muted-foreground transition-colors outline-none hover:text-foreground focus-visible:text-foreground disabled:opacity-50";

/** The panel's slide out, after which its owner may drop it. */
const SLIDE_OUT_MS = 200;

/**
 * The People/Companies profile, in the same side panel as Add and Edit: details
 * and bio, then a person's email history or a company's contacts.
 */
export function ContactProfileDialog(input: ContactProfileDialogProps) {
  const router = useRouter();
  // What was saved here, shown before the page behind catches up.
  const [saved, setSaved] = useState<{
    record: LeadRow | CompanyRow;
    lists: ProfileLists;
  } | null>(null);
  const props =
    saved === null
      ? input
      : input.kind === "person"
        ? {
            ...input,
            lead: saved.record as LeadRow,
            bio: (saved.record as LeadRow).bio,
          }
        : {
            ...input,
            company: saved.record as CompanyRow,
            bio: (saved.record as CompanyRow).bio,
          };
  const { open, onOpenChange, bio } = props;
  // Closed here first, so the panel slides out before its owner drops it.
  const [shown, setShown] = useState(true);
  function close() {
    setShown(false);
    setTimeout(() => onOpenChange(false), SLIDE_OUT_MS);
  }
  const id = props.kind === "person" ? props.lead.id : props.company.id;
  const name =
    props.kind === "person" ? props.lead.full_name : props.company.name;

  const preloaded = usePersonData(props.kind === "person" ? id : "");
  // Only someone the page did not load (just added) is read on open.
  const request = useProfile<PersonProfile>(
    props.kind === "person" && preloaded === null
      ? `/api/leads/${id}/profile`
      : null,
  );
  const loaded = preloaded ?? request.data;
  const person =
    loaded !== null && saved !== null
      ? {
          ...loaded,
          list_ids: saved.lists.ids,
          list_names: saved.lists.names,
        }
      : loaded;
  const popups = usePopupData();
  const companyData =
    props.kind === "company"
      ? (popups?.companies[companyPopupKey(props.company)] ?? null)
      : null;
  const companyRequest = useProfile<CompanyProfile>(
    props.kind === "company" && companyData === null && id !== ""
      ? `/api/companies/${id}/profile`
      : null,
  );
  const current =
    props.kind === "person" ? person : (companyData ?? companyRequest.data);
  const lists =
    saved?.lists ??
    (current === null
      ? null
      : { ids: current.list_ids, names: current.list_names });
  // A company only people name has no record to edit.
  const editable = id !== "" && lists !== null;

  const edit = useProfileEdit({
    kind: props.kind,
    record: props.kind === "person" ? props.lead : props.company,
    lists,
    onSaved(record, next) {
      setSaved({ record, lists: next });
      router.refresh();
    },
  });
  const editing = edit.draft !== null;
  const listId = person?.first_list_id ?? null;

  const bioSection = (
    <Section title="Bio">
      {editing ? (
        <div className="text-sm text-foreground/90">
          <EditableValue field="bio" label="Bio" placeholder="No bio yet." />
        </div>
      ) : bio !== null && bio !== "" ? (
        // Older cached bios may predate the generation cap.
        <p className="text-sm leading-normal break-words text-foreground/90">
          {capBio(bio)}
        </p>
      ) : (
        <Note>No bio yet.</Note>
      )}
    </Section>
  );

  // The same three lines for both: name, job or website, then location.
  const lines =
    props.kind === "person"
      ? [props.lead.job_title, props.lead.location]
      : [
          props.company.website ? (
            <ExternalLink url={props.company.website} />
          ) : null,
          props.company.location,
        ];
  const avatarSize = "size-[5.25rem] shrink-0 text-2xl";

  const title =
    props.kind === "person" && listId !== null ? (
      <Link
        href={`/leads?list_id=${listId}`}
        className="underline-offset-4 hover:underline focus-visible:underline"
        onClick={(event) => {
          // A new-tab click leaves this page as it is.
          if (event.metaKey || event.ctrlKey || event.shiftKey) return;
          props.onNavigate();
        }}
      >
        {name}
      </Link>
    ) : (
      name
    );

  return (
    <SidePanel
      open={open && shown}
      onOpenChange={(next) => {
        if (!next) close();
      }}
    >
      {/* As tall as the page header and the column titles together, so its
            line runs on from the one under the titles. */}
      <div className="flex h-[8.0625rem] shrink-0 items-center justify-between gap-4 border-b border-border px-6">
        <div className="flex min-w-0 items-center gap-4">
          {props.kind === "person" ? (
            <ContactAvatar
              name={name}
              seed={id}
              kind="person"
              className={avatarSize}
            />
          ) : (
            <CompanyAvatar company={props.company} className={avatarSize} />
          )}
          <div className="min-w-0 space-y-1">
            <DialogTitle className="truncate text-2xl leading-[1.875rem] font-medium tracking-tight text-foreground">
              {title}
            </DialogTitle>
            {lines.map((line, index) =>
              line ? (
                <p
                  key={index}
                  className="truncate text-sm leading-5 text-muted-foreground [&_a]:text-muted-foreground"
                >
                  {line}
                </p>
              ) : null,
            )}
          </div>
        </div>
        <div className="mt-5 flex shrink-0 items-center gap-3 self-start">
          {editable ? (
            editing ? (
              <button
                key="save"
                type="button"
                onClick={() => void edit.save()}
                disabled={edit.saving}
                aria-label="Save"
                title="Save"
                className={HEADER_BUTTON}
              >
                <CheckIcon aria-hidden="true" className="size-4" />
              </button>
            ) : (
              <button
                key="edit"
                type="button"
                onClick={edit.start}
                aria-label="Edit"
                title="Edit"
                className={HEADER_BUTTON}
              >
                <PencilIcon aria-hidden="true" className="size-4" />
              </button>
            )
          ) : null}
          <DialogPrimitive.Close className={HEADER_BUTTON}>
            <XIcon aria-hidden="true" className="size-4" />
            <span className="sr-only">Close</span>
          </DialogPrimitive.Close>
        </div>
      </div>

      <ProfileEditContext value={edit}>
        {props.kind === "person" ? (
          <PersonProfileBody
            lead={props.lead}
            bio={bioSection}
            data={person}
            request={request}
          />
        ) : (
          <CompanyProfileBody
            company={props.company}
            listNames={lists?.names ?? null}
            bio={bioSection}
            onOpenContact={props.onOpenContact}
          />
        )}
      </ProfileEditContext>
    </SidePanel>
  );
}
