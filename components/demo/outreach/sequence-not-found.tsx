import Link from "next/link";

import { EmptyState } from "@/components/common/empty-state";
import { Button } from "@/components/ui/button";

/** Stands in for `notFound()`: a deleted or unknown sequence. */
export function DemoSequenceNotFound() {
  return (
    <EmptyState
      title="Signal not found"
      action={
        <Button asChild variant="brand">
          <Link href="/sequences">Signals</Link>
        </Button>
      }
    />
  );
}
