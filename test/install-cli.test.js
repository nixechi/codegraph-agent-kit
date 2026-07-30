import assert from "node:assert/strict";
import { test } from "node:test";
import { describeCliInstallOutcome } from "../src/cli.js";

test("describeCliInstallOutcome: codegraph found after install reports where", () => {
  const message = describeCliInstallOutcome("/usr/local/bin/codegraph");

  assert.match(message, /installed/);
  assert.match(message, /\/usr\/local\/bin\/codegraph/);
});

test("describeCliInstallOutcome: codegraph missing after install explains the PATH fix", () => {
  const message = describeCliInstallOutcome(null);

  assert.match(message, /not found on the current PATH/);
  assert.match(message, /npm prefix -g/);
  assert.match(message, /codegraph-agent-kit doctor/);
});
