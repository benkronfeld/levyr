"use client";

import { type ReactNode } from "react";

import { ContactList } from "@/components/profile/contact-list";
import { usePopupData } from "@/components/profile/popup-data";
import {
  EditableLists,
  EditableValue,
  EditError,
  useEditing,
} from "@/components/profile/profile-editor";
import {
  ExternalLink,
  Facts,
  ListNames,
  Note,
  PRIORITY_LABELS,
  ProfileBody,
  Section,
} from "@/components/profile/shared";
import { useProfile } from "@/components/profile/use-profile";
import { Badge } from "@/components/ui/badge";
import type { CompanyRow } from "@/lib/companies/types";
import { formatMessageDate } from "@/lib/format/relative-time";
import { companyPopupKey } from "@/lib/profile/popup";
import type { CompanyProfile } from "@/lib/profile/types";
import { tagBadgeClass } from "@/lib/tags/color";
import { cn } from "@/lib/utils";

interface CompanyProfileBodyProps {
  company: CompanyRow;
  bio: ReactNode;
  /** The lists as just saved, ahead of the loaded ones. */
  listNames: string[] | null;
  /** Shows a contact's own popup. */
  onOpenContact: (id: string) => void;
}

export function CompanyProfileBody({
  company,
  bio,
  listNames,
  onOpenContact,
}: CompanyProfileBodyProps) {
  // A company only people name has no record, so no lists or record details.
  const saved = company.id !== "";
  const preloaded = usePopupData()?.companies[companyPopupKey(company)] ?? null;
  // Only a company the page did not load is read on open.
  const request = useProfile<CompanyProfile>(
    preloaded !== null
      ? null
      : saved
        ? `/api/companies/${company.id}/profile`
        : `/api/companies/profile?name=${encodeURIComponent(company.name)}`,
  );
  const { failed } = request;
  const editing = useEditing() !== null;
  const data = preloaded ?? request.data;
  // Until the profile supplies the Settings timezone, use the browser's.
  const timeZone =
    data?.time_zone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;

  return (
    <ProfileBody>
      <EditError />
      <Section title="Details">
        <Facts
          compact
          items={[
            {
              label: "Website",
              value: editing ? (
                <EditableValue field="website" label="Website" />
              ) : company.website ? (
                <ExternalLink url={company.website} />
              ) : null,
            },
            {
              label: "Location",
              value: editing ? (
                <EditableValue field="location" label="Location" />
              ) : (
                company.location
              ),
            },
            {
              label: "Industry",
              value: editing ? (
                <EditableValue field="industry" label="Industry" />
              ) : (
                company.industry
              ),
            },
            {
              label: "Size",
              value: editing ? (
                <EditableValue field="size" label="Size" />
              ) : (
                company.size
              ),
            },
            {
              label: "LinkedIn",
              value: editing ? (
                <EditableValue field="linkedin_url" label="LinkedIn" />
              ) : company.linkedin_url ? (
                <ExternalLink url={company.linkedin_url}>LinkedIn</ExternalLink>
              ) : null,
            },
            {
              label: "Tags",
              // One line: more tags than fit scroll sideways.
              value:
                company.tags.length === 0 ? null : (
                  <span className="flex h-5 items-center gap-1.5 overflow-x-auto [scrollbar-width:none]">
                    {company.tags.map((tag) => (
                      <Badge
                        key={tag.id}
                        variant="outline"
                        className={cn(
                          "py-0 font-normal",
                          tagBadgeClass(tag.id, tag.color),
                        )}
                      >
                        {tag.name}
                      </Badge>
                    ))}
                  </span>
                ),
            },
          ]}
        />
      </Section>

      {bio}

      {saved && data !== null ? (
        <Section title="Lists">
          {editing ? (
            <EditableLists />
          ) : (
            <ListNames names={listNames ?? data.list_names} />
          )}
        </Section>
      ) : null}

      {saved ? (
        <Section title="Record details">
          <Facts
            compact
            items={[
              {
                label: "Date added",
                value: formatMessageDate(company.created_at, timeZone),
              },
              {
                label: "Priority",
                value:
                  company.priority === null
                    ? null
                    : PRIORITY_LABELS[company.priority],
              },
            ]}
          />
        </Section>
      ) : (
        <Note>Not saved in Companies.</Note>
      )}
      <Section title="Contacts">
        {/* A failed load reads the same as an empty company, never an error. */}
        {(data === null && failed) || data?.contacts.length === 0 ? (
          <Note>No contacts yet.</Note>
        ) : data !== null ? (
          <ContactList contacts={data.contacts} onSelect={onOpenContact} />
        ) : null}
      </Section>
    </ProfileBody>
  );
}
