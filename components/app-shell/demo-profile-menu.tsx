"use client";

import { MailIcon, RotateCcwIcon } from "lucide-react";

import { CONTACT_HREF } from "@/lib/landing/contact";

import { POPOUT_ITEM, ProfilePopout } from "./profile-popout";

const DEMO_NAME = "Seymour Leaver";

/** The demo person's circle, in place of the owner's account menu. */
export function DemoProfileMenu({ expanded }: { expanded: boolean }) {
  return (
    <ProfilePopout
      name={DEMO_NAME}
      avatar={DEMO_NAME.charAt(0)}
      expanded={expanded}
    >
      {/* A full load: the demo's edits live only in the page. */}
      <button
        type="button"
        onClick={() => {
          // A client-side push would keep the edits being reset.
          // eslint-disable-next-line @next/next/no-location-assign-relative-destination
          window.location.assign("/dashboard");
        }}
        className={POPOUT_ITEM}
      >
        <RotateCcwIcon aria-hidden="true" className="size-3.5" />
        Reset demo
      </button>
      <a href={CONTACT_HREF} className={POPOUT_ITEM}>
        <MailIcon aria-hidden="true" className="size-3.5" />
        Get your own version
      </a>
    </ProfilePopout>
  );
}
