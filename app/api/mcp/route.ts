import { handleMcpRequest } from "@/lib/mcp/server";

/** Bearer-token only: no cookie or session is read here (see `proxy.ts`). */
export const runtime = "nodejs";
export const maxDuration = 60;

export const POST = handleMcpRequest;
export const GET = handleMcpRequest;
export const DELETE = handleMcpRequest;
