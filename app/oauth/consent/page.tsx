import type { Metadata } from "next";
import Image from "next/image";

import { Button } from "@/components/ui/button";
import { requireOwner } from "@/lib/auth/current-user";
import { consentSchema } from "@/lib/mcp/oauth-schema";
import type { McpProvider } from "@/lib/mcp/types";
import { findAuthorization } from "@/lib/supabase/mcp";

export const metadata: Metadata = { title: "Connect to Levyr" };
export const dynamic = "force-dynamic";

const NAMES: Record<McpProvider, string> = {
  claude: "Claude",
};

const CAN = [
  "Read your saved contacts, companies, lists, signals, queue, statistics and replies",
  "Search the web about a saved contact, which uses search credits",
  "Create lists and templates, organize contacts, tag companies and pause a signal",
];

const CANNOT = [
  "Send or reply to email",
  "Launch or resume a signal",
  "Delete anything",
  "Find or add people or companies",
];

/** The request, while it can still be answered. */
async function pendingRequest(value: string | string[] | undefined) {
  const id = consentSchema.shape.request.safeParse(value);
  if (!id.success) return null;

  const pending = await findAuthorization(id.data);
  if (
    pending === null ||
    pending.codeHash !== null ||
    pending.usedAt !== null ||
    Date.parse(pending.expiresAt) <= Date.now()
  ) {
    return null;
  }
  return pending;
}

function Permissions({ title, items }: { title: string; items: string[] }) {
  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-sm font-medium">{title}</h2>
      <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
        {items.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
    </section>
  );
}

export default async function ConsentPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireOwner();
  const pending = await pendingRequest((await searchParams).request);

  return (
    <main className="flex min-h-svh items-center justify-center bg-background px-4 py-12 text-foreground">
      <div className="flex w-full max-w-sm flex-col gap-6">
        <Image
          src="/levyr-wordmark.png"
          alt="Levyr"
          width={1104}
          height={397}
          priority
          className="h-10 w-auto self-center"
        />
        {pending === null ? (
          <p role="alert" className="text-center text-sm text-muted-foreground">
            This request has expired or was already answered. Start connecting
            again from Claude.
          </p>
        ) : (
          <>
            <div className="flex flex-col gap-2 text-center">
              <h1 className="text-lg font-medium">
                Connect {NAMES[pending.provider]} to Levyr?
              </h1>
              <p className="text-sm text-muted-foreground">
                You will be sent back to{" "}
                <span className="text-foreground">
                  {new URL(pending.redirectUri).host}
                </span>
                . Allow only if you started this yourself.
              </p>
            </div>
            <Permissions title="It can" items={CAN} />
            <Permissions title="It cannot" items={CANNOT} />
            <form
              method="post"
              action="/api/oauth/consent"
              className="flex justify-end gap-2"
            >
              <input type="hidden" name="request" value={pending.id} />
              <Button
                type="submit"
                name="decision"
                value="deny"
                variant="outline"
              >
                Deny
              </Button>
              <Button type="submit" name="decision" value="allow">
                Allow
              </Button>
            </form>
          </>
        )}
      </div>
    </main>
  );
}
