import assert from "node:assert/strict";
import { test } from "node:test";
import { mergeAgentDocBlock } from "../src/cli.js";

const TEMPLATE_BLOCK = [
  "<!-- CODEGRAPH-AGENT-KIT:start -->",
  "## CodeGraph",
  "",
  "Use CodeGraph first.",
  "<!-- CODEGRAPH-AGENT-KIT:end -->",
  ""
].join("\n");

test("mergeAgentDocBlock: missing file becomes just the block", () => {
  const next = mergeAgentDocBlock(null, TEMPLATE_BLOCK);

  assert.equal(next, `${TEMPLATE_BLOCK.trim()}\n`);
});

test("mergeAgentDocBlock: appends to existing content without markers", () => {
  const existing = "# My Project\n\nSome instructions.\n";
  const next = mergeAgentDocBlock(existing, TEMPLATE_BLOCK);

  assert.ok(next.startsWith("# My Project\n\nSome instructions.\n\n<!-- CODEGRAPH-AGENT-KIT:start -->"));
  assert.ok(next.endsWith("<!-- CODEGRAPH-AGENT-KIT:end -->\n"));
});

test("mergeAgentDocBlock: replaces an existing managed block in place", () => {
  const existing = [
    "# My Project",
    "",
    "<!-- CODEGRAPH-AGENT-KIT:start -->",
    "old guidance",
    "<!-- CODEGRAPH-AGENT-KIT:end -->",
    "",
    "## Other section",
    ""
  ].join("\n");
  const next = mergeAgentDocBlock(existing, TEMPLATE_BLOCK);

  assert.ok(next.includes("Use CodeGraph first."));
  assert.ok(!next.includes("old guidance"));
  assert.ok(next.includes("## Other section"));
});

test("mergeAgentDocBlock: applying twice changes nothing (idempotent)", () => {
  const once = mergeAgentDocBlock("# My Project\n", TEMPLATE_BLOCK);
  const twice = mergeAgentDocBlock(once, TEMPLATE_BLOCK);

  assert.equal(twice, once);
});
