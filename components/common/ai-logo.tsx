import Image from "next/image";

import type { McpProvider } from "@/lib/mcp/types";
import { cn } from "@/lib/utils";

/** The icons Ben supplied, for the connect pop-up and Settings > Profile. */
const MARKS: Record<McpProvider, { src: string; width: number; height: number }> =
  {
    claude: { src: "/claude-logo.png", width: 128, height: 128 },
  };

export function AiLogo({
  provider,
  className,
}: {
  provider: McpProvider;
  className?: string;
}) {
  return (
    <Image
      {...MARKS[provider]}
      alt=""
      className={cn("size-4 shrink-0 object-contain", className)}
    />
  );
}
