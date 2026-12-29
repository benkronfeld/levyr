"use client";

import Link from "next/link";

import { CompanyAvatar } from "@/components/common/company-avatar";
import { ContactAvatar } from "@/components/common/contact-avatar";
import { CompanyProfileBody } from "@/components/profile/company-profile";
import { PersonProfileBody } from "@/components/profile/person-profile";
import { usePersonData } from "@/components/profile/popup-data";
import {
  ExternalLink,
  Note,
  PriorityBadge,
  Section,
  StatusBadge,
} from "@/components/profile/shared";
import { useProfile } from "@/components/profile/use-profile";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { capBio } from "@/lib/bio/text";
import type { CompanyRow } from "@/lib/companies/types";
import type { LeadRow } from "@/lib/leads/types";
import type { PersonProfile } from "@/lib/profile/types";
import { tagBadgeClass } from "@/lib/tags/color";
import { cn } from "@/lib/utils";

type ContactProfileDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The record's bio; generated server-side when the record is added. */
  bio: string | null;
  /** Opens the record's edit form; omit to hide the Edit button. */
  onEdit?: () => void;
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

/**
 * The People/Companies profile popup: details and bio on the left; on the
 * right, a person's email history or a company's contacts.
 */
export function ContactProfileDialog(props: ContactProfileDialogProps) {
  const { open, onOpenChange, bio, onEdit } = props;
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
  const person = preloaded ?? request.data;
  const listId = person?.first_list_id ?? null;

  const bioSection = (
    <Section title="Bio">
      {bio !== null && bio !== "" ? (
        // Older cached bios may predate the generation cap.
        <p className="text-sm leading-normal break-words text-foreground/90">
          {capBio(bio)}
        </p>
      ) : (
        <Note>No bio yet.</Note>
      )}
    </Section>
  );

  const subtitle =
    props.kind === "person"
      ? [props.lead.job_title, props.lead.company].filter(Boolean).join(" at ")
      : "";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        aria-describedby={undefined}
        className="flex h-[min(92vh,46rem)] flex-col gap-3 p-5 sm:max-w-5xl"
      >
        <DialogHeader className="gap-0 text-left">
          {/* Each avatar is exactly as tall as the lines beside it: the text
              block's line heights and gaps are fixed, so change them together. */}
          {props.kind === "person" ? (
            <div className="flex items-start gap-4 pr-8">
              <ContactAvatar
                name={name}
                seed={id}
                kind="person"
                className={cn(
                  "text-2xl",
                  // 1.875 + 0.375 + 1.25 + 0.375 + 1.375rem, or without the
                  // subtitle and its gap.
                  subtitle !== "" ? "size-[5.25rem]" : "size-[3.625rem]",
                )}
              />
              <div className="min-w-0 space-y-1.5">
                <DialogTitle className="text-2xl leading-[1.875rem] font-medium tracking-tight break-words text-foreground">
                  {listId !== null ? (
                    <Link
                      href={`/leads?list_id=${listId}`}
                      className="underline-offset-4 hover:underline focus-visible:underline"
                      onClick={(event) => {
                        // A new-tab click leaves this page as it is.
                        if (event.metaKey || event.ctrlKey || event.shiftKey) {
                          return;
                        }
                        props.onNavigate();
                      }}
                    >
                      {name}
                    </Link>
                  ) : (
                    name
                  )}
                </DialogTitle>
                {subtitle !== "" ? (
                  <p className="truncate text-sm leading-5 text-muted-foreground">
                    {subtitle}
                  </p>
                ) : null}
                <div className="flex h-[1.375rem] items-center gap-1.5">
                  {props.lead.priority !== null ? (
                    <PriorityBadge priority={props.lead.priority} />
                  ) : null}
                  <StatusBadge status={props.lead.sending_status} />
                </div>
              </div>
            </div>
          ) : (
            <div className="flex items-start gap-4 pr-8">
              <CompanyAvatar
                company={props.company}
                // 1.875 + 0.25 + 1.25rem: the name and website lines.
                className="size-[3.375rem] text-xl"
              />
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <DialogTitle className="text-2xl leading-[1.875rem] font-medium tracking-tight break-words text-foreground">
                    {name}
                  </DialogTitle>
                  {props.company.tags.map((tag) => (
                    <Badge
                      key={tag.id}
                      variant="outline"
                      className={cn(
                        "font-normal",
                        tagBadgeClass(tag.id, tag.color),
                      )}
                    >
                      {tag.name}
                    </Badge>
                  ))}
                </div>
                <p className="truncate text-sm leading-5 text-muted-foreground">
                  {props.company.website ? (
                    <ExternalLink url={props.company.website} />
                  ) : (
                    "No website"
                  )}
                </p>
              </div>
            </div>
          )}
        </DialogHeader>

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
            bio={bioSection}
            onOpenContact={props.onOpenContact}
          />
        )}

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
          >
            Close
          </Button>
          {onEdit !== undefined ? (
            <Button type="button" variant="brand" onClick={onEdit}>
              Edit
            </Button>
          ) : null}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
