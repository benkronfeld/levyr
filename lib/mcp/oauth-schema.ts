import { z } from "zod";

/** Request shapes of the OAuth endpoints. Unknown fields are ignored. */

const text = (max: number) => z.string().min(1).max(max);

/** Dynamic client registration (RFC 7591). */
export const registrationSchema = z.object({
  redirect_uris: z.array(text(500)).min(1).max(10),
  client_name: z.string().max(2000).optional(),
});

export const authorizationCodeSchema = z.object({
  code: text(200),
  client_id: text(200),
  redirect_uri: text(500),
  code_verifier: text(200),
  resource: text(500).optional(),
});

export const refreshSchema = z.object({
  refresh_token: text(200),
  client_id: text(200),
  resource: text(500).optional(),
});

export const revocationSchema = z.object({
  token: text(200),
  client_id: text(200),
});

export const consentSchema = z.object({
  request: z.uuid(),
  decision: z.enum(["allow", "deny"]),
});
