#!/usr/bin/env node
/**
 * Secret Blocker — Claude Code PreToolUse hook.
 *
 * Blocks, before the action runs:
 *   - reading, editing, writing, or grepping credential files (.env, keys, tokens)
 *   - writing content that looks like a live API key or private key
 *   - shell commands that name .env files, dump the environment, or contain a key
 *   - git commits with a credential file staged
 *
 * Allowlisted on purpose: .env.example / .env.sample / .env.template, and edits
 * to this script itself.
 *
 * Contract: reads hook JSON on stdin. Exit 0 with no output = allow.
 * Exit 0 with permissionDecision "deny" = block, reason shown to Claude.
 * Registered in .claude/settings.json; onFailure is "block" so a broken hook
 * fails closed rather than open.
 */
"use strict";

const { execFileSync } = require("child_process");
const path = require("path");

const FILE_TOOLS = new Set(["Read", "Edit", "Write", "MultiEdit", "NotebookEdit", "Grep"]);
const SHELL_TOOLS = new Set(["Bash", "PowerShell"]);

// Files that hold credentials. Basename match, case-insensitive.
function isSecretPath(p) {
  if (!p) return false;
  const norm = String(p).replace(/\\/g, "/").toLowerCase();
  if (norm.endsWith("/secret-blocker.js")) return false; // never block our own source
  const base = norm.split("/").pop();
  if (base === ".env.example" || base === ".env.sample" || base === ".env.template") return false;
  if (base === ".env" || base.startsWith(".env.")) return true;
  if (/\.(pem|key|p12|pfx|jks|keystore|ppk)$/.test(base)) return true;
  if (base === "credentials.json" || base === ".credentials.json") return true;
  if (/^secrets?\.(json|ya?ml|toml|env)$/.test(base)) return true;
  if (base === ".netrc" || base === ".npmrc" || base === ".pypirc" || base === ".git-credentials") return true;
  if (/^id_(rsa|dsa|ecdsa|ed25519)$/.test(base)) return true;
  if (/^service[-_]?account.*\.json$/.test(base)) return true;
  if (norm.includes("/.aws/credentials") || norm.endsWith(".aws/credentials")) return true;
  return false;
}

// High-confidence credential shapes. Deliberately specific to avoid noise.
const KEY_PATTERNS = [
  [/sk-ant-[A-Za-z0-9_-]{20,}/, "an Anthropic API key"],
  [/sk-(?:proj-)?[A-Za-z0-9]{32,}/, "an OpenAI-style API key"],
  [/AIza[0-9A-Za-z_-]{35}/, "a Google API key"],
  [/AKIA[0-9A-Z]{16}/, "an AWS access key ID"],
  [/ASIA[0-9A-Z]{16}/, "an AWS temporary access key ID"],
  [/(ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{36,}/, "a GitHub token"],
  [/github_pat_[A-Za-z0-9_]{50,}/, "a GitHub fine-grained token"],
  [/xox[baprs]-[A-Za-z0-9-]{10,}/, "a Slack token"],
  [/ya29\.[A-Za-z0-9_-]{20,}/, "a Google OAuth access token"],
  [/sb_secret_[A-Za-z0-9_-]{20,}/, "a Supabase secret key"],
  [/-----BEGIN (?:RSA |EC |DSA |OPENSSH |PGP )?PRIVATE KEY-----/, "a private key block"],
];

// Supabase service-role keys are plain JWTs; only flag ones that decode to service_role.
function hasServiceRoleJwt(text) {
  const re = /eyJ[A-Za-z0-9_-]{10,}\.([A-Za-z0-9_-]{10,})\.[A-Za-z0-9_-]{10,}/g;
  let m;
  while ((m = re.exec(text))) {
    try {
      const b64 = m[1].replace(/-/g, "+").replace(/_/g, "/");
      const payload = Buffer.from(b64, "base64").toString("utf8");
      if (/service_role/.test(payload)) return true;
    } catch (_) { /* not base64 — ignore */ }
  }
  return false;
}

function findKey(text) {
  if (!text) return null;
  for (const [re, label] of KEY_PATTERNS) {
    if (re.test(text)) return label;
  }
  if (hasServiceRoleJwt(text)) return "a Supabase service_role JWT";
  return null;
}

// Does a shell command name a .env file (other than the allowlisted templates)?
function mentionsEnvFile(cmd) {
  const re = /(^|[^A-Za-z0-9_.-])(\.env(?:\.[A-Za-z0-9_-]+)*)(?![A-Za-z0-9_.-])/gi;
  let m;
  while ((m = re.exec(cmd))) {
    const name = m[2].toLowerCase();
    if (name === ".env.example" || name === ".env.sample" || name === ".env.template") continue;
    return true;
  }
  return false;
}

function stagedSecret(cwd) {
  try {
    const out = execFileSync("git", ["diff", "--cached", "--name-only", "-z"], {
      cwd: cwd || process.cwd(),
      encoding: "utf8",
      timeout: 4000,
      stdio: ["ignore", "pipe", "ignore"],
    });
    return out.split("\0").find((f) => f && isSecretPath(f)) || null;
  } catch (_) {
    return null; // git unavailable or not a repo — nothing to check
  }
}

function deny(reason) {
  const message = `Secret Blocker: ${reason}`;
  process.stdout.write(
    JSON.stringify({
      systemMessage: message,
      hookSpecificOutput: {
        hookEventName: "PreToolUse",
        permissionDecision: "deny",
        permissionDecisionReason: message,
      },
    }) + "\n"
  );
  process.exit(0);
}

function checkFileTool(tool, input) {
  const target = input.file_path || input.notebook_path || input.path || "";
  if (isSecretPath(target)) {
    deny(
      `${target} is a credential file. Reading or editing it is blocked by the Secret Blocker hook. ` +
        `If you need a value from it, ask Ben to provide it, or use .env.example for the variable names.`
    );
  }
  // Content scan: catches a key being written into an otherwise ordinary file.
  if (tool !== "Read") {
    let text = "";
    try {
      text = JSON.stringify(input);
    } catch (_) {
      text = "";
    }
    const hit = findKey(text);
    if (hit) {
      deny(
        `this action would write what looks like ${hit} into ${target || "the workspace"}. ` +
          `Keep secrets in .env (git-ignored) or Supabase Vault; use a placeholder instead.`
      );
    }
  }
}

function checkShell(input) {
  const cmd = String(input.command || "");
  if (!cmd) return;

  const isCommit = /^\s*(?:\S*[\\/])?git(?:\.exe)?\s+commit\b/i.test(cmd);
  // In a git commit message, ".env" is often just prose — don't treat it as a file use.
  const scan = isCommit ? cmd.replace(/"(?:[^"\\]|\\.)*"|'(?:[^'])*'/g, " ") : cmd;

  if (mentionsEnvFile(scan)) {
    deny(
      `this command names a .env file, which holds live credentials. ` +
        `Use .env.example for variable names, or ask Ben to run the command himself.`
    );
  }
  if (/^\s*printenv\b/i.test(cmd)) {
    deny("dumping the environment can expose API keys. Print one specific variable after asking Ben.");
  }
  if (/^\s*env\s*$/i.test(cmd) || /Get-ChildItem\s+(?:-Path\s+)?Env:/i.test(cmd)) {
    deny("dumping the environment can expose API keys. Print one specific variable after asking Ben.");
  }
  if (isCommit) {
    const staged = stagedSecret(input.cwd);
    if (staged) {
      deny(`${staged} is staged for commit. Unstage it (.gitignore covers .env) before committing.`);
    }
  }
  const hit = findKey(cmd);
  if (hit) {
    deny(`this command contains what looks like ${hit}. Remove the literal secret from the command.`);
  }
}

function main(raw) {
  let input;
  try {
    input = JSON.parse(raw);
  } catch (_) {
    process.exit(0); // malformed payload: allow, never invent a decision
  }
  const tool = String(input.tool_name || "");
  const ti = input.tool_input || {};
  try {
    if (SHELL_TOOLS.has(tool)) checkShell(ti);
    else if (FILE_TOOLS.has(tool)) checkFileTool(tool, ti);
  } catch (err) {
    // Fail closed on an unexpected error: better to stop than to leak.
    deny(`internal error while checking this call (${err && err.message ? err.message : "unknown"}).`);
  }
  process.exit(0);
}

let raw = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (raw += chunk));
process.stdin.on("end", () => main(raw));
