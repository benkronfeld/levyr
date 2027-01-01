"use client";

import { useState, type ReactNode } from "react";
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
  useEditing,
  useProfileEdit,
  type ProfileLists,
} from "@/components/profile/profile-editor";
import { ExternalLink } from "@/components/profile/shared";
import { useProfile } from "@/components/profile/use-profile";
import { DialogTitle } from "@/components/ui/dialog";
import type { CompanyRow } from "@/lib/companies/types";
import type { LeadRow } from "@/lib/leads/types";
import { companyPopupKey } from "@/lib/profile/popup";
import type { CompanyProfile, PersonProfile } from "@/lib/profile/types";

type ContactProfileDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** An edit made here, for an owner that holds its own copy of the record. */
  onRecordSaved?: (record: LeadRow | CompanyRow) => void;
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
 * Starts a header line's ink on the column's left edge. A font leaves space
 * before each letter, more at larger sizes, so the name would sit further right
 * than the lines under it.
 */
function alignInk(element: HTMLElement | null) {
  if (element === null) return;
  const text = (
    element.querySelector("input")?.value ?? element.textContent
  )?.trim();
  const context = document.createElement("canvas").getContext("2d");
  if (!text || !context) return;
  const style = getComputedStyle(element);
  context.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
  const { actualBoundingBoxLeft } = context.measureText(text.charAt(0));
  element.style.marginLeft = `${actualBoundingBoxLeft}px`;
}

/**
 * One line under the name, editable where it stands. While edited, its slot is
 * as tall as the trimmed text, so nothing around it moves.
 */
function HeaderLine({
  field,
  label,
  empty,
  children,
}: {
  field: string;
  label: string;
  /** Shown while there is no value. */
  empty: string;
  children: ReactNode;
}) {
  if (useEditing() === null) {
    return (
      <p
        ref={(element) => alignInk(element)}
        className="-my-2 max-w-full truncate py-2 text-sm leading-5 text-muted-foreground [text-box:trim-both_cap_alphabetic]">
        {children || empty}
      </p>
    );
  }
  return (
    <div
      ref={(element) => alignInk(element)}
      className="relative h-[1cap] w-full text-sm text-muted-foreground"
    >
      <div className="absolute inset-x-0 top-[calc(0.5cap-10px)] leading-5">
        <EditableValue
          field={field}
          label={label}
          className="h-5 whitespace-nowrap"
        />
      </div>
    </div>
  );
}

/**
 * The People/Companies profile, in the same side panel as Add and Edit: the
 * name and two more lines up top (a person's job title and location, a
 * company's website and location), details, then a person's email history or a
 * company's contacts.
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
        ? { ...input, lead: saved.record as LeadRow }
        : { ...input, company: saved.record as CompanyRow };
  const { open, onOpenChange } = props;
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
      input.onRecordSaved?.(record);
      router.refresh();
    },
  });
  const editing = edit.draft !== null;
  const listId = person?.first_list_id ?? null;

  const avatarSize = "size-[4.6875rem] shrink-0 text-[1.40625rem]";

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
      <ProfileEditContext value={edit}>
      {/* Its line is on the same pixel row as the one under the table's column
            titles (y 129). The extra pixel of bottom padding keeps the icon
            27px from the top. */}
      <div className="relative flex h-[8.125rem] shrink-0 items-center gap-4 border-b border-border px-6 pb-px">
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
        {/* At normal line spacing, centred beside the taller icon. An empty value
              keeps its line, so the block never changes height. */}
        <div className="flex h-[3.75rem] min-w-0 flex-1 flex-col items-start justify-between">
          {/* The padding keeps descenders from being clipped. */}
          <DialogTitle
            ref={(element) => alignInk(element)}
            className="relative top-[0.5px] -my-2 max-w-full truncate py-2 pr-16 text-2xl leading-[1.875rem] font-medium tracking-tight text-foreground [text-box:trim-both_cap_alphabetic]">
            {title}
          </DialogTitle>
          {props.kind === "person" ? (
            <>
              <HeaderLine
                field="job_title"
                label="Job title"
                empty="No job title"
              >
                {props.lead.job_title}
              </HeaderLine>
              <HeaderLine
                field="location"
                label="Location"
                empty="No location"
              >
                {props.lead.location}
              </HeaderLine>
            </>
          ) : (
            <>
              <HeaderLine field="website" label="Website" empty="No website">
                {props.company.website ? (
                  <ExternalLink url={props.company.website} />
                ) : null}
              </HeaderLine>
              <HeaderLine
                field="location"
                label="Location"
                empty="No location"
              >
                {props.company.location}
              </HeaderLine>
            </>
          )}
        </div>
        <div className="absolute top-[1.6875rem] right-6 flex items-center gap-3">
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

        {props.kind === "person" ? (
          <PersonProfileBody
            lead={props.lead}
            data={person}
            request={request}
          />
        ) : (
          <CompanyProfileBody
            company={props.company}
            listNames={lists?.names ?? null}
            onOpenContact={props.onOpenContact}
          />
        )}
      </ProfileEditContext>
    </SidePanel>
  );
}
