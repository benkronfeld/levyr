import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";

import { Button } from "@/components/ui/button";

export const metadata: Metadata = { title: "Page not found" };

/** Branded 404 for unmatched URLs and `notFound()` calls. */
export default function NotFound() {
  return (
    <main className="flex min-h-svh flex-col items-center justify-center bg-background px-4 py-12 text-center text-foreground">
      <Image
        src="/levyr-icon.png"
        alt="Levyr"
        width={816}
        height={569}
        className="h-8 w-auto"
      />
      <h1 className="mt-6 text-xl font-medium tracking-tight">Page not found</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        There is nothing at this address.
      </p>
      <Button asChild className="mt-6">
        <Link href="/">Go to Levyr</Link>
      </Button>
    </main>
  );
}
