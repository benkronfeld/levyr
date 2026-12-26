"use client";

import { type ReactNode } from "react";

import { ConversationHistory } from "@/components/profile/conversation-history";
import {
  EmailLink,
  ExternalLink,
  Facts,
  ListNames,
  PRIORITY_LABELS,
  ProfileColumns,
  Section,
} from "@/components/profile/shared";
import { usePersonData } from "@/components/profile/popup-data";
import { useProfile } from "@/components/profile/use-profile";
import { formatMessageDate } from "@/lib/format/relative-time";
import type { LeadRow } from "@/lib/leads/types";
import type { PersonProfile } from "@/lib/profile/types";

interface PersonProfileBodyProps {
  lead: LeadRow;
  bio: ReactNode;
}

export function PersonProfileBody({
  lead,
  bio,
}: PersonProfileBodyProps) {
  const preloaded = usePersonData(lead.id);
  // Only someone the page did not load (just added) is read on open.
  const request = useProfile<PersonProfile>(
    preloaded === null ? `/api/leads/${lead.id}/profile` : null,
  );
  const { loading, failed, reload } = request;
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
                {
                  label: "Email",
                  value:
                    lead.email === null ? null : (
                      <EmailLink email={lead.email} />
                    ),
                },
                { label: "Phone number", value: lead.phone },
                { label: "Company", value: lead.company },
                { label: "Job title", value: lead.job_title },
                { label: "Location", value: lead.location },
                {
                  label: "LinkedIn",
                  value:
                    lead.linkedin_url === null ? null : (
                      <ExternalLink url={lead.linkedin_url}>
                        LinkedIn
                      </ExternalLink>
                    ),
                },
              ]}
            />
          </Section>

          {bio}

          {data !== null ? (
            <Section title="Lists">
              <ListNames names={data.list_names} />
            </Section>
          ) : null}

          <Section title="Record details">
            <Facts
              compact
              items={[
                {
                  label: "Date added",
                  value: formatMessageDate(lead.created_at, timeZone),
                },
                {
                  label: "Priority",
                  value:
                    lead.priority === null
                      ? null
                      : PRIORITY_LABELS[lead.priority],
                },
              ]}
            />
          </Section>
        </>
      }
      right={
        <ConversationHistory
          history={data?.history ?? null}
          partial={data?.history_partial ?? false}
          loading={loading}
          failed={failed}
          onRetry={reload}
          timeZone={timeZone}
        />
      }
    />
  );
}
