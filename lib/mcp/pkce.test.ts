import { describe, expect, it } from "vitest";

import { isValidChallenge, verifyPkce } from "./pkce";

// RFC 7636 appendix B.
const VERIFIER = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk";
const CHALLENGE = "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM";

describe("PKCE", () => {
  it("accepts the matching verifier only", () => {
    expect(verifyPkce(VERIFIER, CHALLENGE)).toBe(true);
    expect(verifyPkce(`${VERIFIER}x`, CHALLENGE)).toBe(false);
    // A plain challenge is not accepted.
    expect(verifyPkce(VERIFIER, VERIFIER)).toBe(false);
  });

  it("rejects short verifiers and malformed challenges", () => {
    expect(verifyPkce("short", CHALLENGE)).toBe(false);
    expect(isValidChallenge(`${CHALLENGE}=`)).toBe(false);
  });
});
