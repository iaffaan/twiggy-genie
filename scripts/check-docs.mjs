import process from "node:process";
import console from "node:console";
import { readFileSync, existsSync, readdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
const required = [
  "README",
  "AGENTS",
  "GEMINI",
  "ARCHITECTURE",
  ..."HANDOFF PROGRESS REQUIREMENTS DEVELOPMENT_PLAN DECISION FLOW KNOWN_ISSUES DATASET_ANALYSIS SECURITY TESTING WALKTHROUGH EVALUATION CHANGELOG DATABASE AUTHENTICATION COMMERCE CART CHECKOUT ORDER_LIFECYCLE MCP AI_AGENT CONVERSATIONS_STREAMING"
    .split(" ")
    .map((name) => "docs/" + name),
].map((name) => name + ".md");
const files = new Set([
  ...required,
  ...readdirSync("docs")
    .filter((n) => n.endsWith(".md"))
    .map((n) => "docs/" + n),
]);
const read = (file) => readFileSync(file, "utf8");
function check(ok, message) {
  if (!ok) {
    console.error(message);
    process.exitCode = 1;
  }
}
for (const file of files) {
  if (!existsSync(file)) {
    check(false, "Missing " + file);
    continue;
  }
  for (const [, link] of read(file).matchAll(/\]\(([^)\s]+)\)/g)) {
    if (/^(?:[a-z]+:|#)/i.test(link)) continue;
    check(
      existsSync(resolve(dirname(file), decodeURIComponent(link.split(/[?#]/)[0]))),
      file + " broken link " + link,
    );
  }
}
const blocks = read("docs/DECISION.md").split(/^## /m).slice(1);
const ids = new Set();
for (const block of blocks) {
  const id = block.match(/^DEC-\d+/)?.[0];
  check(
    id && !ids.has(id) && block.match(/^- Decision ID — (.+)$/m)?.[1] === id,
    "Invalid or duplicate decision " + id,
  );
  ids.add(id);
}
for (const block of blocks) {
  for (const line of block.split("\n").filter((l) => /supersed/i.test(l))) {
    const refs = line.match(/DEC-\d+/g) ?? [];
    check(
      refs.length > 0 && refs.every((ref) => ids.has(ref) && !block.startsWith(ref)),
      "Invalid supersession " + line,
    );
  }
}
const headings = read("docs/HANDOFF.md")
  .split("\n")
  .map((s) => s.trim());
for (const title of [
  "Current checkpoint",
  "Evidence and failed approaches",
  "Next authorized work",
])
  check(headings.includes("## " + title), "Missing " + title);
const rows = read("docs/PROGRESS.md")
  .split(/\r?\n/)
  .filter((line) => line.startsWith("- "));
check(
  rows.length > 0 && rows.every((row) => /^- \[[ ~!xv]\] .+/.test(row)),
  "Invalid progress status",
);
if (!process.exitCode) console.log(files.size + " documents, " + ids.size + " decisions checked");
