"use client";

import { useState } from "react";

import { DemoLoading } from "@/components/demo/demo-loading";
import { MailboxesWorkspace } from "@/components/settings/mailboxes-workspace";
import { useDemoState } from "@/lib/demo/store";

export function DemoMailboxesPage() {
  const state = useDemoState();
  const [referenceNow] = useState(() => Date.now());

  if (state === null) return <DemoLoading />;

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-5">
      <MailboxesWorkspace
        mailboxes={state.mailboxes}
        connected={null}
        errorCode={null}
        referenceNow={referenceNow}
        connectionsDisabled
      />
      <p className="text-xs text-muted-foreground">
        These are sample mailboxes. Connecting and disconnecting are off in the
        demo.
      </p>
    </div>
  );
}
