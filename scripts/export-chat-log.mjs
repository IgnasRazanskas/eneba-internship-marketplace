// Exports this project's Claude Code sessions (JSONL transcripts) to readable Markdown in docs/chat-log/.
//
//   node scripts/export-chat-log.mjs [transcriptDir]
//
// transcriptDir defaults to ~/.claude/projects/<this repo's path with every non-alphanumeric character as "-">.
// Every prompt and every reply is exported in full. Tool calls and their output are shortened (the code itself is in
// git), empty thinking blocks and harness-injected context (system reminders, environment info) are left out, images
// become placeholders. Email addresses (except example/anthropic ones) and anything that looks like a credential are
// redacted, and the result is scanned again before it is written.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.join(repoRoot, 'docs', 'chat-log');

const MAX_RESULT_LINES = 40;
const MAX_READ_LINES = 12;
const MAX_INPUT_LINES = 60;
const MAX_LINE_CHARS = 400;

// ---------- locating the transcripts ----------

function transcriptDir() {
  if (process.argv[2]) return path.resolve(process.argv[2]);
  const projects = path.join(os.homedir(), '.claude', 'projects');
  const wanted = repoRoot.replace(/[^a-zA-Z0-9]/g, '-').toLowerCase();
  const match = fs.readdirSync(projects).find((d) => d.toLowerCase() === wanted);
  if (!match) throw new Error(`no transcript folder for ${repoRoot} in ${projects}; pass it as an argument`);
  return path.join(projects, match);
}

function readRecords(file) {
  const records = [];
  for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
    if (!line.trim()) continue;
    try {
      records.push(JSON.parse(line));
    } catch {
      // a session that is still being written can end in a partial line
    }
  }
  return records;
}

// ---------- redaction ----------

const SECRET_PATTERNS = [
  /\b(?:sk|rk)_(?:test|live)_[A-Za-z0-9]{8,}/g, // Stripe secret / restricted keys
  /\bwhsec_[A-Za-z0-9]{8,}/g, // Stripe webhook secrets
  /\bgh[pousr]_[A-Za-z0-9]{20,}/g, // GitHub tokens
  /\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/g, // JWTs (session cookies)
  /\b(JWT_SECRET|STRIPE_SECRET_KEY|STRIPE_WEBHOOK_SECRET)=[A-Za-z0-9_+/-]{16,}/g, // not placeholders like sk_test_...
];
// A database URL with a password is redacted unless it is the local docker-compose default.
const DB_URL = /postgres(?:ql)?:\/\/[^\s:@/"'`\\]+:[^\s@"'`\\]+@([^\s/"'`\\]+)/g;
// The optional backslash also catches addresses written inside a regex (name@domain\.com).
const EMAIL = /\b[A-Za-z0-9._%+-]+@([A-Za-z0-9-]+\\?\.)+[A-Za-z]{2,}\b/g;
// Placeholder, test and local addresses stay readable; any other address is redacted.
const PUBLIC_EMAIL_DOMAINS =
  /@(([a-z0-9-]+\.)*example(\.[a-z]+)?|x\.com|anthropic\.com|users\.noreply\.github\.com|host\.docker\.internal|localhost)$/i;

// The signed-in Claude account's own address (from ~/.claude.json, never written into this repo), including its part
// before the "@" on its own, e.g. inside a search pattern.
function ownEmailTerms() {
  try {
    const email = JSON.parse(fs.readFileSync(path.join(os.homedir(), '.claude.json'), 'utf8')).oauthAccount?.emailAddress;
    if (!email) return [];
    const local = email.split('@')[0];
    return [email, ...(local.length >= 4 ? [local] : [])];
  } catch {
    return [];
  }
}
const OWN_EMAIL = ownEmailTerms().map((t) => new RegExp(t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'));

function redact(text) {
  let out = text;
  for (const re of OWN_EMAIL) out = out.replace(re, '[email redacted]');
  for (const re of SECRET_PATTERNS) {
    out = out.replace(re, (m, name) => (name && m.startsWith(name + '=') ? `${name}=[redacted]` : '[redacted]'));
  }
  out = out.replace(DB_URL, (m, host) =>
    /^(localhost|127\.0\.0\.1|host\.docker\.internal)(:\d+)?$/.test(host) ? m : 'postgres://[redacted]');
  out = out.replace(EMAIL, (m) => (PUBLIC_EMAIL_DOMAINS.test(m) ? m : '[email redacted]'));
  return out;
}

function assertClean(text, file) {
  for (const re of [...SECRET_PATTERNS, ...OWN_EMAIL]) {
    re.lastIndex = 0;
    if (re.test(text)) throw new Error(`${file}: a secret-like string survived redaction`);
  }
}

// ---------- other folders' sessions ----------
// Only this folder's sessions are exported. When a session here looked at Claude Code sessions of another folder
// (a tool that printed them, a reply that quoted them), that block is replaced by a note, so nothing from those
// sessions leaks in. "Mentions another folder" = its name or a session id appears in the block, or, in a session that
// mentions one, the start of one of its prompts. (Prompts there can quote replies pasted over from here, so those are
// only markers where another folder was actually opened.)

const munge = (text) => text.toLowerCase().replace(/[^a-z0-9]+/g, '-');

function foreignMarkers(ownDir) {
  const projects = path.dirname(ownDir);
  const own = path.basename(ownDir).toLowerCase();
  // Claude Code names a project folder by replacing every non-alphanumeric character of its path with "-".
  // Related folders: siblings of this repo whose name starts with the same word (eneba-internship-marketplace → eneba*).
  const parentPrefix = path.dirname(repoRoot).replace(/[^a-zA-Z0-9]/g, '-').toLowerCase() + '-';
  const related = parentPrefix + path.basename(repoRoot).toLowerCase().split(/[^a-z0-9]/)[0];
  const names = [];
  const prompts = [];
  for (const dir of fs.readdirSync(projects)) {
    const name = dir.toLowerCase();
    if (name === own || !name.startsWith(related)) continue;
    names.push(munge(name));
    const folder = munge(name.slice(parentPrefix.length));
    if (folder.length >= 6) names.push(folder);
    for (const f of fs.readdirSync(path.join(projects, dir)).filter((x) => x.endsWith('.jsonl'))) {
      names.push(f.slice(0, 8).toLowerCase()); // session id

      for (const r of readRecords(path.join(projects, dir, f))) {
        if (r.type !== 'user' || r.isMeta) continue;
        for (const b of blocksOf(r.message?.content)) {
          // skip injected context (<tags>) and harness notes like "[Request interrupted by user]"
          const m = b.type === 'text' && !/^\s*[<[]/.test(b.text) ? munge(b.text).replace(/^-|-$/g, '') : '';
          if (m.length >= 20) prompts.push(m.slice(0, 60));
        }
      }
    }
  }
  return { names, prompts };
}

let MARKERS = { names: [], prompts: [] };
let FOREIGN = []; // the markers for the session being rendered
const isForeign = (text) => {
  const m = munge(text);
  return FOREIGN.some((marker) => m.includes(marker));
};
const OMITTED = '_✂️ Omitted: this part showed or quoted Claude Code sessions from another folder, which are not part of this log._';

// ---------- markdown helpers ----------

function fence(text, lang = '') {
  const longest = Math.max(2, ...[...text.matchAll(/`+/g)].map((m) => m[0].length));
  const f = '`'.repeat(longest + 1);
  return `${f}${lang}\n${text.replace(/\n+$/, '')}\n${f}`;
}

function shorten(text, maxLines = MAX_RESULT_LINES) {
  const lines = text.replace(/\r\n/g, '\n').replace(/\n+$/, '').split('\n')
    .map((l) => (l.length > MAX_LINE_CHARS ? l.slice(0, MAX_LINE_CHARS) + ' …' : l));
  if (lines.length <= maxLines) return lines.join('\n');
  return lines.slice(0, maxLines).join('\n') + `\n… (${lines.length - maxLines} more lines)`;
}

function escapeHtml(text) {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

// User prompts are plain text: shown as a blockquote that keeps line breaks and shows <tags> literally.
function quote(text) {
  let inFence = false;
  return text.replace(/\r\n/g, '\n').replace(/\n+$/, '').split('\n').map((line) => {
    if (/^\s*```/.test(line)) inFence = !inFence;
    const shown = inFence || /^\s*```/.test(line) ? line : escapeHtml(line);
    return `> ${shown}${inFence ? '' : '  '}`;
  }).join('\n');
}

function summaryText(text) {
  return escapeHtml(text.replace(/\s+/g, ' ').trim()).slice(0, 160);
}

function details(summary, body) {
  return body ? `<details><summary>${summary}</summary>\n\n${body}\n\n</details>` : `<details><summary>${summary}</summary></details>`;
}

const pad = (n) => String(n).padStart(2, '0');
function localTime(iso, withDate = false) {
  const d = new Date(iso);
  const time = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  return withDate ? `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${time}` : time;
}
function utcOffset() {
  const minutes = -new Date().getTimezoneOffset();
  return `UTC${minutes >= 0 ? '+' : '-'}${Math.abs(minutes) / 60}`;
}

// ---------- rendering tool calls ----------

function resultText(result) {
  if (!result) return '';
  const c = result.content;
  if (typeof c === 'string') return c;
  if (!Array.isArray(c)) return '';
  return c.map((b) => (b.type === 'text' ? b.text : `[${b.type}]`)).join('\n');
}

function renderTool(use, result) {
  const input = use.input ?? {};
  const output = resultText(result);
  const failed = result?.is_error ? ' ⚠️ error' : '';
  const out = (max = MAX_RESULT_LINES) => (output.trim() ? '**Output**\n\n' + fence(shorten(output, max)) : '');
  const file = (p) => escapeHtml(path.relative(repoRoot, p || '') || p || '');

  if (isForeign(JSON.stringify(input) + output)) {
    if (use.name !== 'AskUserQuestion') return details(`🔧 ${use.name}`, OMITTED);
    const answers = [...output.matchAll(/"="([^"]*)"/g)].map((m) => m[1]);
    return `${OMITTED}\n\n**Answer to Claude's question:** ${escapeHtml(answers.join('; '))}`;
  }

  switch (use.name) {
    case 'Bash':
    case 'PowerShell': {
      const label = input.description || input.command.split('\n')[0];
      const lang = use.name === 'Bash' ? 'bash' : 'powershell';
      return details(`🔧 ${use.name}: ${summaryText(label)}${failed}`,
        fence(shorten(input.command, MAX_INPUT_LINES), lang) + '\n\n' + out());
    }
    case 'Read':
      return details(`📄 Read ${file(input.file_path)}${failed}`, out(MAX_READ_LINES));
    case 'Write':
      return details(`✏️ Write ${file(input.file_path)} (${(input.content || '').split('\n').length} lines)${failed}`,
        fence(shorten(input.content || '', MAX_INPUT_LINES)) + (failed ? '\n\n' + out() : ''));
    case 'Edit': {
      const diff = [
        ...(input.old_string || '').split('\n').map((l) => '- ' + l),
        ...(input.new_string || '').split('\n').map((l) => '+ ' + l),
      ].join('\n');
      return details(`✏️ Edit ${file(input.file_path)}${input.replace_all ? ' (all)' : ''}${failed}`,
        fence(shorten(diff, MAX_INPUT_LINES), 'diff') + (failed ? '\n\n' + out() : ''));
    }
    case 'Grep':
    case 'Glob':
      return details(`🔎 ${use.name} ${summaryText(input.pattern || '')}${input.path ? ' in ' + file(input.path) : ''}${failed}`, out());
    case 'AskUserQuestion': {
      // A question to the user is part of the conversation, so it is shown in full, not folded away.
      const qs = (input.questions || []).map((q) =>
        `**Claude asked:** ${q.question}\n\n` + (q.options || []).map((o) => `- ${o.label}: ${o.description}`).join('\n')).join('\n\n');
      return `${qs}\n\n**Answer:** ${output.trim()}`;
    }
    default:
      return details(`🔧 ${use.name}${failed}`,
        fence(shorten(JSON.stringify(input, null, 2), 20), 'json') + '\n\n' + out(12));
  }
}

// ---------- rendering a session ----------

function blocksOf(content) {
  return typeof content === 'string' ? [{ type: 'text', text: content }] : content || [];
}

function taskNote(text) {
  const summary = text.match(/<summary>([\s\S]*?)<\/summary>/)?.[1];
  return `_⏱ Background task finished${summary ? ': ' + escapeHtml(summary.trim()) : ''}_`;
}

function renderUserBlocks(blocks) {
  const parts = [];
  let images = 0;
  for (const b of blocks) {
    if (b.type === 'image') images++;
    else if (b.type === 'document') parts.push('_📎 PDF attached (the assignment)_');
    else if (b.type === 'text') {
      const t = b.text;
      if (t.startsWith('<system-reminder>') || t.startsWith('<ide_selection>')) continue;
      if (t.startsWith('<ide_opened_file>')) {
        const f = t.match(/opened the file (.+?) in the IDE/)?.[1];
        if (f) parts.push(`_🗂 Open in the editor: ${escapeHtml(path.relative(repoRoot, f) || f)}_`);
        continue;
      }
      if (t.startsWith('<task-notification>')) { parts.push(taskNote(t)); continue; }
      if (t.startsWith('[Request interrupted by user')) { parts.push('_⛔ Interrupted by the user_'); continue; }
      if (t.trim()) parts.push(quote(t));
    }
  }
  if (images) parts.unshift(`_🖼 ${images} image${images > 1 ? 's' : ''} attached (screenshots, not included)_`);
  return parts;
}

function renderSession(records) {
  const all = munge(JSON.stringify(records.filter((r) => r.type === 'user' || r.type === 'assistant').map((r) => r.message)));
  const opensOthers = MARKERS.names.some((m) => all.includes(m));
  FOREIGN = opensOthers ? [...MARKERS.names, ...MARKERS.prompts] : MARKERS.names;

  const results = new Map();
  for (const r of records) {
    if (r.type !== 'user' || r.isSidechain) continue;
    for (const b of blocksOf(r.message?.content)) if (b.type === 'tool_result') results.set(b.tool_use_id, b);
  }

  const out = [];
  let speaker = null;
  const stats = { prompts: 0, replies: 0, tools: 0 };
  const say = (who, time, text) => {
    if (speaker !== who) {
      out.push(`### ${who === 'user' ? '🧑 User' : '🤖 Claude'} · ${localTime(time)}`);
      speaker = who;
    }
    out.push(text);
  };

  for (const r of records) {
    if (r.isSidechain) continue;

    if (r.type === 'user' && !r.isMeta) {
      if (r.isCompactSummary) {
        say('user', r.timestamp, details('📦 Earlier conversation summarized by Claude Code (context limit)',
          fence(blocksOf(r.message.content).map((b) => b.text || '').join('\n'))));
        continue;
      }
      const blocks = blocksOf(r.message?.content).filter((b) => b.type !== 'tool_result');
      const parts = renderUserBlocks(blocks);
      if (!parts.length) continue;
      if (parts.some((p) => p.startsWith('>'))) stats.prompts++;
      // A note (interruption, background task) doesn't start a new user turn on its own.
      if (parts.every((p) => p.startsWith('_⏱') || p.startsWith('_⛔'))) { out.push(...parts); continue; }
      say('user', r.timestamp, parts.join('\n\n'));
    }

    // A message typed while Claude was still working is delivered as a queued command.
    if (r.type === 'attachment' && r.attachment?.type === 'queued_command') {
      const p = r.attachment.prompt;
      if (typeof p === 'string' && p.startsWith('<task-notification>')) { out.push(taskNote(p)); continue; }
      const parts = renderUserBlocks(blocksOf(p));
      if (parts.length) {
        stats.prompts++;
        say('user', r.timestamp, '_(sent while Claude was working)_\n\n' + parts.join('\n\n'));
      }
    }

    if (r.type === 'assistant') {
      for (const b of blocksOf(r.message?.content)) {
        if (b.type === 'text' && b.text.trim()) {
          stats.replies++;
          say('claude', r.timestamp, isForeign(b.text) ? OMITTED : b.text.trim());
        } else if (b.type === 'thinking' && b.thinking?.trim()) {
          say('claude', r.timestamp, details('💭 Thinking', isForeign(b.thinking) ? OMITTED : escapeHtml(b.thinking.trim())));
        } else if (b.type === 'tool_use') {
          stats.tools++;
          say('claude', r.timestamp, renderTool(b, results.get(b.id)));
        }
      }
    }
  }
  return { body: out.join('\n\n'), stats };
}

// ---------- main ----------

function firstPrompt(records) {
  for (const r of records) {
    if (r.type !== 'user' || r.isMeta || r.isSidechain) continue;
    for (const b of blocksOf(r.message?.content)) {
      if (b.type === 'text' && !b.text.startsWith('<')) return b.text.trim();
    }
  }
  return '';
}

function main() {
  const dir = transcriptDir();
  MARKERS = foreignMarkers(dir);
  const sessions = fs.readdirSync(dir).filter((f) => f.endsWith('.jsonl')).map((f) => {
    const records = readRecords(path.join(dir, f));
    const times = records.map((r) => r.timestamp).filter(Boolean).sort();
    const title = records.filter((r) => r.type === 'ai-title').map((r) => r.aiTitle).pop() || f;
    return { id: f.replace('.jsonl', ''), records, start: times[0], end: times.at(-1), title };
  }).filter((s) => s.start).sort((a, b) => a.start.localeCompare(b.start));

  fs.mkdirSync(outDir, { recursive: true });
  for (const old of fs.readdirSync(outDir)) if (/^\d\d-.*\.md$/.test(old)) fs.rmSync(path.join(outDir, old));

  const index = [];
  sessions.forEach((s, i) => {
    const n = pad(i + 1);
    const fileName = `${n}-${s.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50)}.md`;
    const { body, stats } = renderSession(s.records);
    const prompt = redact(firstPrompt(s.records).split('\n')[0]).slice(0, 110);
    const header = [
      `# Session ${i + 1}: ${s.title}`,
      '',
      `${localTime(s.start, true)} – ${localTime(s.end)} (${utcOffset()}) · Claude Code session \`${s.id}\` · ` +
        `${stats.prompts} prompts, ${stats.replies} replies, ${stats.tools} tool calls`,
      '',
      `[← all sessions](README.md)`,
      '',
      '---',
      '',
      '',
    ].join('\n');
    const md = redact(header + body + '\n');
    assertClean(md, fileName);
    fs.writeFileSync(path.join(outDir, fileName), md);
    index.push(`| ${i + 1} | ${localTime(s.start, true)} | [${escapeHtml(s.title)}](${fileName}) | ${escapeHtml(prompt)}${prompt.length >= 110 ? '…' : ''} | ${stats.prompts} |`);
    console.log(`${fileName}  ${(Buffer.byteLength(md) / 1024).toFixed(0)} KB  ${JSON.stringify(stats)}`);
  });

  const readme = `# Agent chat log

The complete conversation with the coding agent (Claude Code in VS Code) that built this project, exported from
Claude Code's session transcripts by [\`scripts/export-chat-log.mjs\`](../../scripts/export-chat-log.mjs).
One file per session, in order. Times are ${utcOffset()}.

What is included and what is shortened:

- **Every prompt and every reply in full**, including messages typed while the agent was working and the agent's
  questions with the answers.
- **Tool calls** (shell commands, file reads, edits, writes) are folded under ▶ and shortened: commands and edits up
  to ${MAX_INPUT_LINES} lines, output up to ${MAX_RESULT_LINES} lines (file reads ${MAX_READ_LINES}). The resulting code is in the git history.
- **Left out**: context the tool injects on its own (system reminders, environment and tool listings), empty
  thinking blocks, and the screenshots and the assignment PDF (shown as placeholders).
- **Redacted**: private email addresses. No secrets were ever in the conversation (they were entered only in the
  Render/Vercel/Stripe dashboards), and the exporter checks for secret-like strings before writing.

| # | Started | Session | First prompt | Prompts |
|---|---------|---------|--------------|---------|
${index.join('\n')}
`;
  fs.writeFileSync(path.join(outDir, 'README.md'), redact(readme));
}

main();
