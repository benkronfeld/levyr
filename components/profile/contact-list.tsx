"use client";

import { ChevronRightIcon } from "lucide-react";

import { ContactAvatar } from "@/components/common/contact-avatar";
import type { CompanyContact } from "@/lib/profile/types";

/** A company's contacts; each whole row opens that person's popup. */
export function ContactList({
  contacts,
  onSelect,
}: {
  contacts: readonly CompanyContact[];
  onSelect: (id: string) => void;
}) {
  // The avatar starts under the heading (pulled out by the row's own inset). The
  // arrow ends 32px from the popup edge, as far in as the avatar is from the rule.
  return (
    <ul className="-mr-[3px] -ml-[11px] space-y-1">
      {contacts.map((contact) => (
        <li key={contact.id}>
          <button
            type="button"
            onClick={() => onSelect(contact.id)}
            className="group flex w-full cursor-pointer items-center gap-2.5 rounded-lg border border-transparent py-2.5 pr-0 pl-2.5 text-left text-sm focus-visible:border-white/50 focus-visible:outline-none"
          >
            <ContactAvatar
              name={contact.full_name}
              seed={contact.id}
              kind="person"
              className="size-8"
            />
            <span className="min-w-0 flex-1">
              <span className="block font-medium break-words text-muted-foreground group-hover:text-foreground group-focus-visible:text-foreground">
                {contact.full_name}
              </span>
              {contact.job_title !== null ? (
                <span className="block break-words text-muted-foreground group-hover:text-foreground group-focus-visible:text-foreground">
                  {contact.job_title}
                </span>
              ) : null}
              {contact.email !== null ? (
                <span className="block break-all text-muted-foreground group-hover:text-foreground group-focus-visible:text-foreground">
                  {contact.email}
                </span>
              ) : null}
            </span>
            <ChevronRightIcon
              aria-hidden="true"
              className="size-4 shrink-0 text-muted-foreground group-hover:text-foreground group-focus-visible:text-foreground"
            />
          </button>
        </li>
      ))}
    </ul>
  );
}
