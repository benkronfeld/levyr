"use client";

import Link from "next/link";
import { LogOutIcon, SettingsIcon } from "lucide-react";

import { signOut } from "@/lib/auth/actions";
import { personInitials } from "@/lib/contacts/avatar";
import { POPOUT_ITEM, ProfilePopout } from "./profile-popout";

export interface NavAccount {
  /** The profile name, or the sign-in email until one is saved. */
  name: string;
  photo: string | null;
}

/** The owner's photo at the bottom of the nav, holding Settings and Sign out. */
export function AccountMenu({
  account,
  expanded,
  onNavigate,
}: {
  account: NavAccount;
  expanded: boolean;
  onNavigate?: () => void;
}) {
  return (
    <ProfilePopout
      name={account.name}
      expanded={expanded}
      avatar={
        <>
          {personInitials(account.name)}
          {account.photo === null ? null : (
            // A plain img: it must send no referrer and needs no optimizer.
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={account.photo}
              alt=""
              referrerPolicy="no-referrer"
              className="absolute inset-0 size-full object-cover"
            />
          )}
        </>
      }
    >
      <Link
        href="/settings"
        onClick={onNavigate}
        className={POPOUT_ITEM}
      >
        <SettingsIcon aria-hidden="true" className="size-3.5" />
        Settings
      </Link>
      <form action={signOut}>
        <button type="submit" className={POPOUT_ITEM}>
          <LogOutIcon aria-hidden="true" className="size-3.5" />
          Sign out
        </button>
      </form>
    </ProfilePopout>
  );
}
