"use client";

import { type ReactNode } from "react";

import { ConversationHistory } from "@/components/profile/conversation-history";
import {
  EditableLists,
  EditableValue,
  EditError,
  useEditing,
} from "@/components/profile/profile-editor";
import {
  EmailLink,
  ExternalLink,
  Facts,
  ListNames,
  PRIORITY_LABELS,
  ProfileBody,
  Section,
} from "@/components/profile/shared";
import type { useProfile } from "@/components/profile/use-profile";
import { formatMessageDate } from "@/lib/format/relative-time";
import type { LeadRow } from "@/lib/leads/types";
import type { PersonProfile } from "@/lib/profile/types";

interface PersonProfileBodyProps {
  lead: LeadRow;
  bio: ReactNode;
  /** Null until loaded; `request` says whether that is still happening. */
  data: PersonProfile | null;
  request: ReturnType<typeof useProfile<PersonProfile>>;
}

export function PersonProfileBody({
  lead,
  bio,
  data,
  request,
}: PersonProfileBodyProps) {
  const { loading, failed, reload } = request;
  const editing = useEditing() !== null;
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
              label: "Email",
              value: editing ? (
                <EditableValue field="email" label="Email" />
              ) : lead.email === null ? null : (
                <EmailLink email={lead.email} />
              ),
            },
            {
              label: "Phone number",
              value: editing ? (
                <EditableValue field="phone" label="Phone number" />
              ) : (
                lead.phone
              ),
            },
            {
              label: "Company",
              value: editing ? (
                <EditableValue field="company" label="Company" />
              ) : (
                lead.company
              ),
            },
            {
              label: "Job title",
              value: editing ? (
                <EditableValue field="job_title" label="Job title" />
              ) : (
                lead.job_title
              ),
            },
            {
              label: "Location",
              value: editing ? (
                <EditableValue field="location" label="Location" />
              ) : (
                lead.location
              ),
            },
            {
              label: "LinkedIn",
              value: editing ? (
                <EditableValue field="linkedin_url" label="LinkedIn" />
              ) : lead.linkedin_url === null ? null : (
                <ExternalLink url={lead.linkedin_url}>LinkedIn</ExternalLink>
              ),
            },
          ]}
        />
      </Section>

      {bio}

      {data !== null ? (
        <Section title="Lists">
          {editing ? <EditableLists /> : <ListNames names={data.list_names} />}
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
                lead.priority === null ? null : PRIORITY_LABELS[lead.priority],
            },
          ]}
        />
      </Section>
      <ConversationHistory
        history={data?.history ?? null}
        partial={data?.history_partial ?? false}
        loading={loading}
        failed={failed}
        onRetry={reload}
        timeZone={timeZone}
      />
    </ProfileBody>
  );
}
