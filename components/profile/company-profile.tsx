"use client";

import { type ReactNode } from "react";

import { ContactList } from "@/components/profile/contact-list";
import { usePopupData } from "@/components/profile/popup-data";
import {
  ExternalLink,
  Facts,
  ListNames,
  Note,
  ProfileColumns,
  Section,
} from "@/components/profile/shared";
import { useProfile } from "@/components/profile/use-profile";
import type { CompanyRow } from "@/lib/companies/types";
import { formatMessageDate } from "@/lib/format/relative-time";
import { companyPopupKey } from "@/lib/profile/popup";
import type { CompanyProfile } from "@/lib/profile/types";

interface CompanyProfileBodyProps {
  company: CompanyRow;
  bio: ReactNode;
  /** Shows a contact's own popup. */
  onOpenContact: (id: string) => void;
}

export function CompanyProfileBody({
  company,
  bio,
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
  const data = preloaded ?? request.data;
  // Until the profile supplies the Settings timezone, use the browser's.
  const timeZone =
    data?.time_zone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;

  return (
    <ProfileColumns
      left={
        <>
          <Section title="Details">
            <Facts
              items={[
                { label: "Location", value: company.location },
                { label: "Industry", value: company.industry },
                { label: "Size", value: company.size },
                {
                  label: "LinkedIn",
                  value: company.linkedin_url ? (
                    <ExternalLink url={company.linkedin_url}>
                      LinkedIn
                    </ExternalLink>
                  ) : null,
                },
              ]}
            />
          </Section>

          {bio}

          {saved && data !== null ? (
            <Section title="Lists">
              <ListNames names={data.list_names} />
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
                ]}
              />
            </Section>
          ) : (
            <Note>Not saved in Companies.</Note>
          )}
        </>
      }
      right={
        <Section title="Contacts">
          {/* A failed load reads the same as an empty company, never an error. */}
          {(data === null && failed) || data?.contacts.length === 0 ? (
            <Note>No contacts yet.</Note>
          ) : data !== null ? (
            <ContactList contacts={data.contacts} onSelect={onOpenContact} />
          ) : null}
        </Section>
      }
    />
  );
}
