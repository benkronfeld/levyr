import Link from "next/link";
import { ArrowLeftIcon } from "lucide-react";

import { Button } from "@/components/ui/button";

function SequenceHeader() {
  return (
    <div className="flex items-center gap-3 min-h-[3.0625rem] border-b border-border pb-3">
      <Link
        href="/sequences"
        aria-label="Back to signals"
        className="-ml-1.5 inline-flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:text-foreground"
      >
        <ArrowLeftIcon className="size-4" aria-hidden="true" />
      </Link>
      <h1 className="text-lg font-medium tracking-tight text-foreground">
        Edit signal
      </h1>
    </div>
  );
}

/** Shown on the draft editor once the sequence has launched. */
export function SequenceLaunchedNotice({
  sequenceId,
}: {
  sequenceId: string;
}) {
  return (
    <div className="flex flex-col gap-4">
      <SequenceHeader />
      <section>
        <h2 className="text-base font-medium text-foreground">
          This signal has launched and can no longer be edited.
        </h2>
        <Button asChild variant="brand" className="mt-4">
          <Link href={`/sequences/${sequenceId}`}>View signal</Link>
        </Button>
      </section>
    </div>
  );
}
