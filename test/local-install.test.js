import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { buildRunnerChecks, computeOverall, findLocalCodegraph } from "../src/cli.js";

function makeTempProject(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "cg-kit-test-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  return root;
}

test("findLocalCodegraph: finds node_modules/.bin/codegraph in the project root", (t) => {
  const root = makeTempProject(t);
  const binDir = path.join(root, "node_modules", ".bin");
  fs.mkdirSync(binDir, { recursive: true });
  fs.writeFileSync(path.join(binDir, "codegraph"), "#!/bin/sh\n", { mode: 0o755 });

  assert.equal(findLocalCodegraph(root), path.join(binDir, "codegraph"));
});

test("findLocalCodegraph: walks up from a nested directory (hoisted workspaces)", (t) => {
  const root = makeTempProject(t);
  const binDir = path.join(root, "node_modules", ".bin");
  const nested = path.join(root, "packages", "app");
  fs.mkdirSync(binDir, { recursive: true });
  fs.mkdirSync(nested, { recursive: true });
  fs.writeFileSync(path.join(binDir, "codegraph"), "#!/bin/sh\n", { mode: 0o755 });

  assert.equal(findLocalCodegraph(nested), path.join(binDir, "codegraph"));
});

test("findLocalCodegraph: returns null when no local install exists", (t) => {
  const root = makeTempProject(t);

  assert.equal(findLocalCodegraph(root), null);
});

test("buildRunnerChecks: project-local install is ok even without PATH or npx", () => {
  const checks = buildRunnerChecks({
    codegraphPath: null,
    localCodegraphPath: "/repo/node_modules/.bin/codegraph",
    npxPath: null
  });
  const codegraphCheck = checks.find((check) => check.id === "codegraph-path");

  assert.equal(codegraphCheck.status, "ok");
  assert.match(codegraphCheck.detail, /project-local/);
  assert.equal(computeOverall(checks), "ok");
});

test("buildRunnerChecks: local install wins over PATH in the reported detail", () => {
  const checks = buildRunnerChecks({
    codegraphPath: "/usr/local/bin/codegraph",
    localCodegraphPath: "/repo/node_modules/.bin/codegraph",
    npxPath: "/usr/local/bin/npx"
  });
  const codegraphCheck = checks.find((check) => check.id === "codegraph-path");

  assert.equal(codegraphCheck.status, "ok");
  assert.match(codegraphCheck.detail, /\/repo\/node_modules\/\.bin\/codegraph/);
});
