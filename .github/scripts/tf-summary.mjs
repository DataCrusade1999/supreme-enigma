// Renders Terraform plans for the `terraform` workflow: the PR comment, the job
// summary, and the destroy count the apply job's guard reads. Input is
// `terraform show -json` (counts and addresses only — its values are never printed,
// since that JSON holds sensitive values in plain text) plus the redacted
// `terraform show -no-color` text.
import { readFileSync, readdirSync, appendFileSync } from "node:fs";
import { join, sep } from "node:path";
import { pathToFileURL } from "node:url";
import { fence } from "./summary-lib.mjs";

export const MARKER = "<!-- terraform-plan -->";
// GitHub rejects comment bodies over 65,536 characters; leave room for the frame.
export const MAX_COMMENT = 65000;

export function summarize(plan) {
  const s = { add: 0, change: 0, destroy: 0, forget: 0, replace: [], deletes: [], forgets: [], outputs: [], moves: [], imports: [] };
  for (const { address, change, previous_address } of plan.resource_changes ?? []) {
    const a = change.actions;
    if (previous_address) s.moves.push(address);
    if (change.importing) s.imports.push(address);
    const del = a.includes("delete");
    const create = a.includes("create");
    if (del && create) s.replace.push(address);
    if (create) s.add++;
    if (a.includes("update")) s.change++;
    if (del) s.destroy++;
    // A `removed` block drops the resource from state without destroying it. That
    // still loses it from Terraform's control, so the destroy guard counts it, but
    // the messages name it as a forget.
    if (a.includes("forget")) {
      s.forget++;
      s.forgets.push(address);
    }
    if (del || a.includes("forget")) s.deletes.push(address);
  }
  // Names only: an output's value can be a secret, and the comment is public.
  for (const [name, { actions }] of Object.entries(plan.output_changes ?? {})) {
    if (!actions.includes("no-op")) s.outputs.push(name);
  }
  return s;
}

const FORGET_NOTE = "drops from state, does not destroy";
const code = (list) => list.map((d) => `\`${d}\``).join(", ");

// The apply job's list of what stopped the guard, one markdown bullet per address.
export function guardLines(s) {
  return s.deletes.map((d) => (s.forgets.includes(d) ? `- \`${d}\` (forget: ${FORGET_NOTE})` : `- \`${d}\``));
}

function section({ name, plan, text }) {
  const s = summarize(plan);
  const touched = s.add + s.change + s.destroy + s.forget + s.moves.length + s.imports.length;
  if (touched + s.outputs.length === 0) return `### \`${name}\` — No changes\n`;
  let counts = `${s.add} to add, ${s.change} to change, ${s.destroy} to destroy`;
  if (s.forget) counts += `, ${s.forget} to forget`;
  const lines = [`### \`${name}\` — ${counts}`];
  const destroys = s.deletes.filter((d) => !s.forgets.includes(d));
  if (destroys.length) lines.push("", `⚠ destroys or replaces: ${code(destroys)}`);
  if (s.forgets.length) lines.push("", `⚠ forgets (${FORGET_NOTE}): ${code(s.forgets)}`);
  if (s.moves.length) lines.push("", `Moves: ${code(s.moves)}`);
  if (s.imports.length) lines.push("", `Imports: ${code(s.imports)}`);
  if (s.outputs.length) lines.push("", `Outputs that change: ${code(s.outputs)}`);
  if (!touched) return lines.join("\n") + "\n";
  const f = fence(text);
  lines.push("", "<details><summary>Plan</summary>", "", `${f}\n${text}\n${f}`, "", "</details>");
  return lines.join("\n") + "\n";
}

// Every stack's heading and ⚠ line are reserved first, so a long plan can only
// shorten plan text, never push a later stack out. Plan text is budgeted smallest
// first, so short plans stay whole and the largest takes what is left. Text is cut
// inside a section, so the fence and </details> that section() writes always close.
export function renderComment(stacks, title) {
  const note = "\n_…truncated — the full plan is in the job summary._\n";
  const head = `${MARKER}\n## ${title}\n\n`;
  const sep = (i) => (i ? "\n" : "");
  const bare = (stack) => section({ ...stack, text: "" }).length;
  // What a text adds to its section, fences included: a run of backticks in the
  // text lengthens both fences, so the text's length alone undercounts.
  const cost = (stack, text) => section({ ...stack, text }).length - bare(stack);
  let room = MAX_COMMENT - head.length - note.length - stacks.reduce((n, s, i) => n + sep(i).length + bare(s), 0);
  let truncated = false;
  const texts = [];
  const bySize = stacks.map((_, i) => i).sort((a, b) => cost(stacks[a], stacks[a].text) - cost(stacks[b], stacks[b].text));
  for (const i of bySize) {
    let text = stacks[i].text;
    // Cutting can shorten the fence, so cut again until the section fits.
    while (text && cost(stacks[i], text) > room) {
      const overhead = cost(stacks[i], text) - text.length;
      text = text.slice(0, Math.max(0, Math.min(text.length - 1, room - overhead)));
      truncated = true;
    }
    texts[i] = text;
    room -= cost(stacks[i], text);
  }
  const parts = stacks.map((stack, i) => sep(i) + section({ ...stack, text: texts[i] }));
  return head + parts.join("") + (truncated ? note : "");
}

// The workflow writes each stack's plan to <dir>/<stack>/plan.{json,txt}, so the
// directory path is the stack name with no encoding to undo.
export function readStacks(dir) {
  return readdirSync(dir, { recursive: true })
    .map((f) => f.split(sep).join("/"))
    .filter((f) => f.endsWith("/plan.json"))
    .map((f) => f.slice(0, -"/plan.json".length))
    .sort()
    .map((name) => {
      return {
        name,
        plan: JSON.parse(readFileSync(join(dir, name, "plan.json"), "utf8")),
        text: readFileSync(join(dir, name, "plan.txt"), "utf8"),
      };
    });
}

function main([cmd, ...args]) {
  if (cmd === "deletes") {
    const s = summarize(JSON.parse(readFileSync(args[0], "utf8")));
    for (const line of guardLines(s)) console.error(line);
    console.log(s.deletes.length);
    return;
  }
  if (cmd === "comment") {
    const [dir, title] = args;
    const md = renderComment(readStacks(dir), title);
    process.stdout.write(md);
    if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, md);
    return;
  }
  console.error("usage: tf-summary.mjs deletes <plan.json> | comment <dir> <title>");
  process.exit(2);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) main(process.argv.slice(2));
