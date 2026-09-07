import assert from "node:assert/strict";
import { test } from "node:test";
import { buildWindowsCommandLine } from "../src/cli.js";

test("buildWindowsCommandLine: bare command and simple args stay unquoted", () => {
  const commandLine = buildWindowsCommandLine("npx", ["-y", "@colbymchenry/codegraph@1.6.0", "install", "--target=codex,claude"]);

  assert.equal(commandLine, "npx -y @colbymchenry/codegraph@1.6.0 install --target=codex,claude");
});

test("buildWindowsCommandLine: windows-style paths stay unquoted", () => {
  const commandLine = buildWindowsCommandLine("C:\\project\\node_modules\\.bin\\codegraph.cmd", ["init"]);

  assert.equal(commandLine, "C:\\project\\node_modules\\.bin\\codegraph.cmd init");
});

test("buildWindowsCommandLine: paths with spaces get quoted", () => {
  const commandLine = buildWindowsCommandLine("C:\\Users\\Jane Doe\\node_modules\\.bin\\codegraph.cmd", ["init"]);

  assert.equal(commandLine, '"C:\\Users\\Jane Doe\\node_modules\\.bin\\codegraph.cmd" init');
});

test("buildWindowsCommandLine: embedded double quotes are doubled inside quoting", () => {
  const commandLine = buildWindowsCommandLine("codegraph", ['say "hi"']);

  assert.equal(commandLine, 'codegraph "say ""hi"""');
});
