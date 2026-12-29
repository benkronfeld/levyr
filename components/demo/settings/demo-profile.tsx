"use client";

import { useState } from "react";

import { DemoLoading } from "@/components/demo/demo-loading";
import { MailboxesWorkspace } from "@/components/settings/mailboxes-workspace";
import { ProfileDetails } from "@/components/settings/profile-details";
import { ProfileDocuments } from "@/components/settings/profile-documents";
import { useDemoState } from "@/lib/demo/store";

export function DemoProfilePage() {
  const state = useDemoState();
  const [referenceNow] = useState(() => Date.now());

  if (state === null) return <DemoLoading />;

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-8 md:-mt-4">
      <div className="flex flex-col gap-4 pb-2">
        <div className="flex min-h-[3.0625rem] items-center border-b border-border pb-3">
          <h1 className="text-lg font-medium tracking-tight text-foreground">
            Profile
          </h1>
        </div>
        <ProfileDetails profile={state.profile} />
      </div>
      <MailboxesWorkspace
        mailboxes={state.mailboxes}
        connected={null}
        errorCode={null}
        referenceNow={referenceNow}
        connectionsDisabled
      />
      <ProfileDocuments documents={state.documents} filesDisabled />
      <p className="text-xs text-muted-foreground">
        This is a sample profile. Connecting mailboxes and uploading files are
        off in the demo.
      </p>
    </div>
  );
}
