#!/usr/bin/env node
/**
 * Auto Code Review — git pre-commit gate.
 *
 * Git runs this before every commit. It fingerprints the exact staged
 * content (`git diff --cached`), which is what the commit will contain, so
 * there is no shell command to parse. `cd`, wrappers, launchers, heredocs,
 * `-a`, and pathspec commits all behave because Git decides what is staged.
 *
 * Flow:
 *   1. An unreviewed staged tree blocks the commit with its fingerprint and
 *      instructions on stderr.
 *   2. Claude runs the `code-reviewer` subagent over `git diff --cached` and
 *      reports the findings to Ben.
 *   3. No Blocker/High -> Claude runs `--mark-reviewed <fingerprint>`, which
 *      records the pending fingerprint, then retries the commit.
 *   4. Blocker/High -> Claude stops and asks Ben; the marker is not run.
 *   5. If the staged content changes, the retry blocks again with a new
 *      fingerprint. The review state is per-repo, in the Git directory.
 *
 * Manual override: `AUTO_REVIEW_SKIP=1 git commit ...`, or
 * `node .claude/hooks/auto-code-review.js --mark-reviewed --force`.
 * `git commit --no-verify` also skips the gate.
 *
 * Installed via `.githooks/pre-commit` and `git config core.hooksPath .githooks`.
 */
"use strict";

const { execFileSync } = require("child_process");
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");

function runGit(args) {
  return execFileSync("git", args, {
    encoding: "utf8",
    timeout: 10000,
    stdio: ["ignore", "pipe", "ignore"],
    maxBuffer: 64 * 1024 * 1024,
  });
}

/** Fingerprint the exact content this commit will contain. */
function stagedContent() {
  let diff;
  let names;
  try {
    diff = runGit(["diff", "--cached", "--binary", "--no-color", "--no-ext-diff"]);
    names = runGit(["diff", "--cached", "--name-only", "-z", "--no-color"])
      .split("\0")
      .filter(Boolean)
      .sort();
  } catch (_) {
    return null;
  }
  if (names.length === 0 && diff.trim() === "") {
    return { empty: true, files: [], fingerprint: "" };
  }

  const hash = crypto.createHash("sha256");
  hash.update("names\0" + names.join("\0") + "\0");
  hash.update("diff\0" + diff + "\0");
  return {
    empty: false,
    files: names,
    fingerprint: hash.digest("hex"),
  };
}

function statePath() {
  let dir;
  try {
    dir = runGit(["rev-parse", "--absolute-git-dir"]).trim();
  } catch (_) {
    try {
      dir = path.resolve(runGit(["rev-parse", "--git-dir"]).trim());
    } catch (_) {
      return null;
    }
  }
  return dir ? path.join(dir, "auto-code-review.json") : null;
}

function readState(file) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch (_) {
    return null;
  }
}

function writeState(file, state) {
  try {
    fs.writeFileSync(file, JSON.stringify(state), "utf8");
    return true;
  } catch (_) {
    return false;
  }
}

function skipRequested() {
  return /^(?:1|true|yes)$/i.test(
    String(process.env.AUTO_REVIEW_SKIP || "").replace(/^['"]|['"]$/g, "")
  );
}

function buildMessage(info, fingerprint) {
  const shown = info.files.slice(0, 15);
  const more = info.files.length - shown.length;
  const list =
    shown.map((file) => "  - " + file).join("\n") +
    (more > 0 ? `\n  - …and ${more} more` : "");

  return [
    "AUTO CODE REVIEW — this commit is blocked because the staged content has not been reviewed.",
    "",
    "Fingerprint: " + fingerprint,
    "",
    "Files in this commit:",
    list,
    "",
    "Do this now:",
    '1. Invoke the Agent tool with subagent_type "code-reviewer" and ask it to review `git diff --cached`. That is exactly what this commit contains. It must not edit anything.',
    "2. Report its findings to Ben, most severe first, with path:line and the verdict.",
    "3. If it reports any Blocker or High finding, STOP and ask Ben whether to commit anyway. Do NOT run the mark command and do not retry the commit until he answers.",
    "4. If there are no Blocker or High findings, run:",
    "   node .claude/hooks/auto-code-review.js --mark-reviewed " + fingerprint,
    "   then retry the same commit command.",
    "5. Do not edit, stage, or unstage anything in response to the findings unless Ben asks.",
    "",
    "Manual override: `AUTO_REVIEW_SKIP=1 git commit ...` or `git commit --no-verify`.",
  ].join("\n");
}

function preCommit() {
  const info = stagedContent();
  if (!info) {
    process.stderr.write(
      "AUTO CODE REVIEW — the gate could not read the staged index, so the commit is blocked. Fix the Git error and retry.\n"
    );
    return 1;
  }
  if (info.empty) return 0; // nothing staged
  if (skipRequested()) return 0;

  const file = statePath();
  if (!file) {
    process.stderr.write(
      "AUTO CODE REVIEW — the gate could not locate the Git directory, so the commit is blocked.\n"
    );
    return 1;
  }

  const state = readState(file);
  if (
    state &&
    state.status === "reviewed" &&
    state.fingerprint === info.fingerprint
  ) {
    return 0;
  }

  const pendingMatches =
    state &&
    state.status === "pending" &&
    state.fingerprint === info.fingerprint;

  if (
    !pendingMatches &&
    !writeState(file, {
      status: "pending",
      fingerprint: info.fingerprint,
      files: info.files.slice(0, 50),
      blockedAt: new Date().toISOString(),
    })
  ) {
    return 0; // cannot record: fail open
  }

  process.stderr.write(buildMessage(info, info.fingerprint) + "\n");
  return 1; // block the commit
}

function markReviewed(force, fingerprintArg) {
  const file = statePath();
  if (!file) return 1;

  const state = readState(file);

  if (force) {
    const info = stagedContent();
    const fingerprint =
      (info && !info.empty && info.fingerprint) ||
      (state && state.fingerprint) ||
      "";
    if (!fingerprint) {
      process.stderr.write("auto-code-review: nothing staged to mark.\n");
      return 1;
    }
    if (fingerprintArg && fingerprintArg !== fingerprint) {
      process.stderr.write("auto-code-review: fingerprint does not match the staged content.\n");
      return 1;
    }
    writeState(file, {
      status: "reviewed",
      fingerprint,
      reviewedAt: new Date().toISOString(),
    });
    return 0;
  }

  if (!state || state.status !== "pending") {
    process.stderr.write("auto-code-review: no pending review for this commit.\n");
    return 1;
  }
  if (fingerprintArg && fingerprintArg !== state.fingerprint) {
    process.stderr.write("auto-code-review: fingerprint does not match the blocked commit.\n");
    return 1;
  }

  // Record the pending fingerprint as reviewed. If the staged content changed
  // since the block, the retried commit blocks again with a new fingerprint.
  writeState(file, {
    status: "reviewed",
    fingerprint: state.fingerprint,
    reviewedAt: new Date().toISOString(),
  });
  return 0;
}

if (process.argv.includes("--pre-commit")) {
  process.exit(preCommit());
}

if (process.argv.includes("--mark-reviewed")) {
  const force = process.argv.includes("--force");
  const positional = process.argv
    .slice(process.argv.indexOf("--mark-reviewed") + 1)
    .filter((arg) => arg !== "--force" && !arg.startsWith("-"));
  const fingerprintArg = positional[0];

  if (fingerprintArg && !/^[0-9a-f]{64}$/i.test(fingerprintArg)) {
    process.stderr.write("auto-code-review: the fingerprint must be 64 hex characters.\n");
    process.exit(1);
  }
  if (!force && !fingerprintArg) {
    process.stderr.write("auto-code-review: pass the fingerprint printed by the commit gate.\n");
    process.exit(1);
  }
  process.exit(markReviewed(force, fingerprintArg));
}

process.exit(0);
