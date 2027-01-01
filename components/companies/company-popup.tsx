"use client";

import { useState } from "react";

import { ContactProfileDialog } from "@/components/common/contact-profile-dialog";
import { usePopupData } from "@/components/profile/popup-data";
import type { CompanyRow } from "@/lib/companies/types";
import type { LeadRow } from "@/lib/leads/types";

/**
 * A company's popup, plus the popup of a contact opened from it; closing the
 * contact's returns to the company's.
 */
export function CompanyPopup({
  company,
  onClose,
}: {
  company: CompanyRow;
  onClose: () => void;
}) {
  const data = usePopupData();
  // `company` is a snapshot, so an edit is held here across a contact's popup.
  const [edited, setEdited] = useState<CompanyRow | null>(null);
  const [contactId, setContactId] = useState<string | null>(null);
  const [fetched, setFetched] = useState<LeadRow | null>(null);
  // From the current page data, so an edited or deleted contact is never stale.
  const contact =
    contactId === null
      ? null
      : (data?.leads[contactId] ??
        (fetched?.id === contactId ? fetched : null));

  function openContact(id: string) {
    setContactId(id);
    if (data?.leads[id] !== undefined) return;
    // Only when the page did not load the contact.
    void fetch(`/api/leads/${id}`, {
      headers: { Accept: "application/json" },
      cache: "no-store",
    })
      .then(async (response) => {
        if (!response.ok) return;
        setFetched(((await response.json()) as { lead: LeadRow }).lead);
      })
      .catch(() => {});
  }

  if (contact !== null) {
    return (
      <ContactProfileDialog
        key={contact.id}
        open
        onOpenChange={(open) => {
          if (!open) setContactId(null);
        }}
        kind="person"
        lead={contact}
        onNavigate={onClose}
      />
    );
  }

  return (
    <ContactProfileDialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      kind="company"
      company={edited?.id === company.id ? edited : company}
      onOpenContact={openContact}
      onRecordSaved={(record) => setEdited(record as CompanyRow)}
    />
  );
}
