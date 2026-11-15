import {
  createCipheriv,
  createDecipheriv,
  randomBytes,
} from "node:crypto";

const ALGORITHM = "aes-256-gcm";
const ENVELOPE_VERSION = "v1";
const KEY_BYTES = 32;
const IV_BYTES = 12;
const TAG_BYTES = 16;
const AAD = Buffer.from("gatherer:refresh-token:v1", "utf8");

const INVALID_KEY_MESSAGE =
  "Encryption key must decode to exactly 32 bytes (64 hex characters or base64)";
const INVALID_ENVELOPE_MESSAGE = "Invalid token envelope";

/**
 * Raised for every key-parsing and token-decryption failure. Messages never
 * contain plaintext or key material.
 */
export class TokenCipherError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TokenCipherError";
  }
}

/**
 * Parses TOKEN_ENCRYPTION_KEY. Accepts 64 hex characters or base64 in the
 * standard or URL-safe alphabet. Whitespace around the value is ignored.
 */
export function parseEncryptionKey(raw: string): Buffer {
  if (typeof raw !== "string") {
    throw new TokenCipherError(INVALID_KEY_MESSAGE);
  }

  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    throw new TokenCipherError(INVALID_KEY_MESSAGE);
  }

  let key: Buffer;
  if (/^[0-9a-fA-F]{64}$/.test(trimmed)) {
    key = Buffer.from(trimmed, "hex");
  } else {
    const normalized = trimmed.replace(/-/g, "+").replace(/_/g, "/");
    const match = /^([A-Za-z0-9+/]+)(={0,2})$/.exec(normalized);
    if (!match) {
      throw new TokenCipherError(INVALID_KEY_MESSAGE);
    }

    const core = match[1];
    const padding = match[2].length;
    const remainder = core.length % 4;
    if (
      remainder === 1 ||
      (padding === 1 && remainder !== 3) ||
      (padding === 2 && remainder !== 2)
    ) {
      throw new TokenCipherError(INVALID_KEY_MESSAGE);
    }

    key = Buffer.from(normalized, "base64");
  }

  if (key.length !== KEY_BYTES) {
    throw new TokenCipherError(INVALID_KEY_MESSAGE);
  }

  return key;
}

/**
 * Encrypts a refresh token into `v1:<iv>:<tag>:<ciphertext>` with AES-256-GCM.
 * All binary parts use unpadded base64url.
 */
export function encryptToken(plaintext: string, key: Buffer): string {
  assertKey(key);

  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv(ALGORITHM, key, iv);
  cipher.setAAD(AAD);

  const ciphertext = Buffer.concat([
    cipher.update(plaintext, "utf8"),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();

  return [
    ENVELOPE_VERSION,
    iv.toString("base64url"),
    tag.toString("base64url"),
    ciphertext.toString("base64url"),
  ].join(":");
}

/**
 * Reverses `encryptToken`. Every failure (version, shape, encoding, wrong key,
 * tampered data) surfaces as a TokenCipherError.
 */
export function decryptToken(envelope: string, key: Buffer): string {
  assertKey(key);

  if (typeof envelope !== "string") {
    throw new TokenCipherError(INVALID_ENVELOPE_MESSAGE);
  }

  const parts = envelope.split(":");
  if (parts.length !== 4) {
    throw new TokenCipherError(INVALID_ENVELOPE_MESSAGE);
  }

  const [version, ivPart, tagPart, ciphertextPart] = parts;
  if (version !== ENVELOPE_VERSION) {
    throw new TokenCipherError("Unsupported token envelope version");
  }

  const iv = decodeBase64UrlPart(ivPart, "iv");
  const tag = decodeBase64UrlPart(tagPart, "tag");
  const ciphertext = decodeBase64UrlPart(ciphertextPart, "ciphertext");

  if (iv.length !== IV_BYTES) {
    throw new TokenCipherError(`${INVALID_ENVELOPE_MESSAGE}: bad iv length`);
  }
  if (tag.length !== TAG_BYTES) {
    throw new TokenCipherError(`${INVALID_ENVELOPE_MESSAGE}: bad tag length`);
  }

  try {
    const decipher = createDecipheriv(ALGORITHM, key, iv);
    decipher.setAAD(AAD);
    decipher.setAuthTag(tag);

    return Buffer.concat([
      decipher.update(ciphertext),
      decipher.final(),
    ]).toString("utf8");
  } catch {
    throw new TokenCipherError("Token authentication failed");
  }
}

function assertKey(key: Buffer): void {
  if (!Buffer.isBuffer(key) || key.length !== KEY_BYTES) {
    throw new TokenCipherError("Encryption key must be exactly 32 bytes");
  }
}

function decodeBase64UrlPart(value: string, label: string): Buffer {
  if (!/^[A-Za-z0-9_-]*$/.test(value) || value.length % 4 === 1) {
    throw new TokenCipherError(
      `${INVALID_ENVELOPE_MESSAGE}: ${label} is not valid base64url`,
    );
  }

  return Buffer.from(value, "base64url");
}
