#!/usr/bin/env node
/**
 * Gatherer git guard — PreToolUse hook for the Bash and PowerShell tools.
 *
 * The rule: nothing that changes git history or the remote may run unless the
 * user's current prompt is /git-branch or /git-main.
 *
 * The hook reads the latest user message straight from the session transcript
 * that Claude Code hands it (`transcript_path`). There are no approval files,
 * timers, or session tokens to go stale — the user's typed command IS the
 * approval, and it stops applying as soon as they type something else.
 */

import { readFileSync } from 'node:fs';

const ALWAYS_BLOCKED = new Set([
  'commit',
  'push',
  'merge',
  'rebase',
  'revert',
  'cherry-pick',
  'pull',
  'am',
  'apply',
  'filter-branch',
  'filter-repo',
  'fast-import',
  'clean',
  'prune',
  'gc',
  'checkout',
  'switch',
  'restore',
  'update-ref',
]);

// git options that consume the following token as their value.
const VALUE_TAKING_FLAGS = new Set([
  '-C',
  '-c',
  '--git-dir',
  '--work-tree',
  '--namespace',
  '--exec-path',
  '--config-env',
  '--super-prefix',
]);

const BRANCH_LISTING_FLAGS = [
  '-a', '--all', '-r', '--remotes', '-v', '-vv', '--verbose', '--list', '-l',
  '--show-current', '--merged', '--no-merged', '--contains', '--no-contains',
  '--points-at', '--sort', '--format', '-i', '--ignore-case', '--column',
  '--no-column', '--color', '--no-color', '--abbrev', '--no-abbrev',
];

const TAG_LISTING_FLAGS = [
  '-l', '--list', '-n', '--contains', '--merged', '--no-merged', '--points-at',
  '--sort', '--format', '-v', '--verify', '-i', '--ignore-case',
];

const GH_BLOCKED = [
  /\bgh\s+pr\s+(merge|create|close|reopen|edit|ready|update-branch)\b/i,
  /\bgh\s+release\s+(create|delete|edit|upload)\b/i,
];

/** Split a shell command line into the words of one pipeline segment. */
function tokensOf(segment) {
  return segment.replace(/[()`"']/g, ' ').split(/\s+/).filter(Boolean);
}

/** Extract every git subcommand invoked in the command line. */
function gitInvocations(command) {
  const found = [];
  const segments = command.split(/&&|\|\||[;|&\n\r]/);
  for (const segment of segments) {
    const tokens = tokensOf(segment);
    for (let i = 0; i < tokens.length; i += 1) {
      const name = tokens[i].replace(/^.*[\\/]/, '').toLowerCase();
      if (name !== 'git' && name !== 'git.exe') continue;
      let j = i + 1;
      while (j < tokens.length) {
        const arg = tokens[j];
        if (VALUE_TAKING_FLAGS.has(arg)) {
          j += 2;
          continue;
        }
        if (arg.startsWith('-')) {
          j += 1;
          continue;
        }
        found.push({ sub: arg.toLowerCase(), args: tokens.slice(j + 1) });
        break;
      }
    }
  }
  return found;
}

function hasFlag(args, flags) {
  return args.some((a) => flags.some((f) => a === f || a.startsWith(`${f}=`)));
}

/** Return a human description of the violation, or null if the command is allowed. */
function violation(invocation) {
  const { sub, args } = invocation;

  if (ALWAYS_BLOCKED.has(sub)) return `git ${sub}`;

  if (sub === 'reset') {
    if (hasFlag(args, ['--hard', '--keep', '--merge'])) {
      return 'git reset (discards commits or work)';
    }
    return null;
  }

  if (sub === 'branch') {
    if (hasFlag(args, BRANCH_LISTING_FLAGS)) return null;
    if (hasFlag(args, ['-d', '-D', '--delete', '-m', '-M', '--move', '-c', '-C', '--copy', '-f', '--force'])) {
      return 'git branch (create, rename, or delete)';
    }
    if (args.some((a) => !a.startsWith('-'))) return 'git branch (create, rename, or delete)';
    return null;
  }

  if (sub === 'reflog' && ['expire', 'delete'].includes(args[0] ?? '')) {
    return 'git reflog (destroys history)';
  }

  if (
    sub === 'remote' &&
    ['add', 'remove', 'rm', 'rename', 'set-url', 'set-head', 'prune'].includes(args[0] ?? '')
  ) {
    return 'git remote (changes where pushes go)';
  }

  if (sub === 'stash' && ['drop', 'clear'].includes(args[0] ?? '')) {
    return 'git stash (discards saved work)';
  }

  if (sub === 'tag') {
    if (hasFlag(args, TAG_LISTING_FLAGS)) return null;
    if (hasFlag(args, ['-d', '--delete', '-f', '--force', '-a', '--annotate', '-s', '--sign', '-m'])) {
      return 'git tag (create or delete)';
    }
    if (args.some((a) => !a.startsWith('-'))) return 'git tag (create or delete)';
    return null;
  }

  return null;
}

/**
 * Subagent hand-backs and background-task notifications are user-role
 * transcript entries but not Ben's prompt. Skipping them keeps a /git-main
 * run approved across the mandatory reviewer pass that runs inside it.
 */
function isBackgroundMessage(text) {
  const t = text.trimStart();
  return (
    /^\[Subagent hand-back\]/i.test(t) ||
    /^Another Claude session sent a message:/i.test(t) ||
    /^<agent-message\b/i.test(t) ||
    /^<task-notification\b/i.test(t) ||
    /^\[SYSTEM NOTIFICATION\b/i.test(t)
  );
}

/**
 * Classify one transcript entry. Entries carry a structural `origin.kind`:
 * peer and task notifications are model output, never Ben's prompt. A
 * human-origin entry is always Ben's prompt, even when its text happens to
 * begin with one of the prefixes above, so typing such text revokes approval
 * instead of falling back to an older prompt. Entries with no origin (older
 * transcripts, slash-command prompts) fall back to the text prefixes.
 */
function isBackgroundEntry(entry, text) {
  const kind = entry?.origin?.kind;
  if (kind === 'task-notification' || kind === 'peer') return true;
  if (kind === 'human') return false;
  return isBackgroundMessage(text);
}

/**
 * The latest real user prompt in the transcript. Tool results (including
 * AskUserQuestion answers) and background messages are skipped, so neither a
 * mid-command question nor a subagent report cancels the approval the command
 * itself carries.
 */
function latestUserPrompt(transcriptPath) {
  let text;
  try {
    text = readFileSync(transcriptPath, 'utf8');
  } catch {
    return null;
  }

  const lines = text.split('\n');
  for (let i = lines.length - 1; i >= 0; i -= 1) {
    const line = lines[i];
    if (!line.trim()) continue;
    let entry;
    try {
      entry = JSON.parse(line);
    } catch {
      continue;
    }
    if (entry.type !== 'user') continue;

    const content = entry.message?.content;
    let candidate = null;
    if (typeof content === 'string') {
      candidate = content;
    } else if (Array.isArray(content)) {
      if (content.some((part) => part?.type === 'tool_result')) continue;
      const textParts = content
        .filter((part) => part?.type === 'text')
        .map((part) => part?.text ?? '');
      if (textParts.length === 0) continue;
      candidate = textParts.join('\n');
    }
    if (!candidate || !candidate.trim()) continue;
    if (isBackgroundEntry(entry, candidate)) continue;
    return candidate;
  }
  return null;
}

/** True only when the user's latest prompt is the /git-branch or /git-main command. */
function userApprovedGit(prompt) {
  const t = (prompt ?? '').trim();
  if (/^\/git-(branch|main)\b/i.test(t)) return true;
  if (/^<command-name>\s*\/git-(branch|main)\b/i.test(t)) return true;
  if (/^<command-message>\s*git-(branch|main)\b/i.test(t)) return true;
  if (/^#\s*git branch\s*[—–-]\s*commit work to a named branch/i.test(t)) return true;
  if (/^#\s*git main\s*[—–-]\s*review, then merge to main/i.test(t)) return true;
  return false;
}

function block(reason) {
  process.stderr.write(
    [
      `GIT GUARD: BLOCKED — ${reason} changes history or the remote.`,
      '',
      'Ben approves git history and remote changes only by running /git-branch or /git-main',
      'himself, and his latest message is not that command.',
      '',
      'Do NOT retry, rephrase the command, edit this hook, or look for another way around it.',
      'Stop and tell Ben which command you wanted to run and why, and ask him to run',
      '/git-branch or /git-main.',
      '',
    ].join('\n'),
  );
  process.exit(2);
}

let raw = '';
process.stdin.on('data', (chunk) => {
  raw += chunk;
});
process.stdin.on('end', () => {
  let input = {};
  try {
    input = JSON.parse(raw);
  } catch {
    process.exit(0);
  }

  const command = String(input?.tool_input?.command ?? '');
  if (!command) process.exit(0);

  const violations = gitInvocations(command)
    .map(violation)
    .filter(Boolean);

  for (const pattern of GH_BLOCKED) {
    const match = command.match(pattern);
    if (match) violations.push(match[0].replace(/\s+/g, ' '));
  }

  if (violations.length === 0) process.exit(0);

  const prompt = latestUserPrompt(String(input?.transcript_path ?? ''));
  if (userApprovedGit(prompt)) process.exit(0);

  block([...new Set(violations)].join(', '));
});
