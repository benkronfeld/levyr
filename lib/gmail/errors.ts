export class GmailApiError extends Error {
  readonly status: number;
  readonly reason: string | null;
  readonly retryable: boolean;
  readonly authError: boolean;

  constructor(
    message: string,
    options: {
      status?: number;
      reason?: string | null;
      retryable?: boolean;
      authError?: boolean;
    } = {},
  ) {
    super(message);
    this.name = "GmailApiError";
    this.status = options.status ?? 0;
    this.reason = options.reason ?? null;
    this.retryable = options.retryable ?? false;
    this.authError = options.authError ?? false;
  }
}

/** True when Google has revoked or invalidated the refresh token. */
export function isInvalidGrant(error: unknown): boolean {
  if (error instanceof GmailApiError) {
    return error.authError || /invalid_grant/i.test(error.reason ?? "");
  }

  const text =
    error instanceof Error ? `${error.name}: ${error.message}` : String(error);
  return /invalid_grant|invalid_token|Token has been expired or revoked|unauthorized_client/i.test(
    text,
  );
}
