"use client";

import Link from "next/link";
import { LogOutIcon, SettingsIcon } from "lucide-react";

import { signOut } from "@/lib/auth/actions";
import { personInitials } from "@/lib/contacts/avatar";
import { POPOUT_ITEM, ProfilePopout } from "./profile-popout";
import { UsageBar, usePreloadUsage } from "./usage-bar";
import { usePhoto } from "./use-photo";

export interface NavAccount {
  /** The profile name, or the sign-in email until one is saved. */
  name: string;
  photo: string | null;
  /** False until the photo migration is applied. */
  photoReady: boolean;
}

/** The owner's photo at the bottom of the nav. A click on it uploads a new one. */
export function AccountMenu({
  account,
  expanded,
  onNavigate,
}: {
  account: NavAccount;
  expanded: boolean;
  onNavigate?: () => void;
}) {
  usePreloadUsage();
  const photo = usePhoto();

  return (
    <>
    {photo.element}
    <ProfilePopout
      name={account.name}
      expanded={expanded}
      usage={<UsageBar />}
      onAvatarClick={
        account.photoReady && !photo.busy ? photo.choose : undefined
      }
      notice={photo.error}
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
        <SettingsIcon aria-hidden="true" className="mr-px -ml-px size-3.5" />
        Settings
      </Link>
      <form action={signOut}>
        <button type="submit" className={POPOUT_ITEM}>
          <LogOutIcon aria-hidden="true" className="mr-[1.5px] -ml-[1.5px] size-3.5" />
          Sign out
        </button>
      </form>
    </ProfilePopout>
    </>
  );
}
