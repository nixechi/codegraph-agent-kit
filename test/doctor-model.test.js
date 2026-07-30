import assert from "node:assert/strict";
import { test } from "node:test";
import { buildRunnerChecks, computeOverall } from "../src/cli.js";

test("buildRunnerChecks: codegraph on PATH is ok", () => {
  const checks = buildRunnerChecks({
    codegraphPath: "/usr/local/bin/codegraph",
    npxPath: "/usr/local/bin/npx"
  });
  const codegraphCheck = checks.find((check) => check.id === "codegraph-path");

  assert.equal(codegraphCheck.status, "ok");
  assert.equal(codegraphCheck.kind, "blocking");
  assert.equal(codegraphCheck.detail, "/usr/local/bin/codegraph");
});

test("buildRunnerChecks: missing codegraph with npx available warns about fallback", () => {
  const checks = buildRunnerChecks({
    codegraphPath: null,
    npxPath: "/usr/local/bin/npx"
  });
  const codegraphCheck = checks.find((check) => check.id === "codegraph-path");

  assert.equal(codegraphCheck.status, "warn");
  assert.match(codegraphCheck.detail, /npx fallback/);
});

test("buildRunnerChecks: missing codegraph and missing npx is a failure", () => {
  const checks = buildRunnerChecks({ codegraphPath: null, npxPath: null });
  const codegraphCheck = checks.find((check) => check.id === "codegraph-path");

  assert.equal(codegraphCheck.status, "fail");
  assert.match(codegraphCheck.detail, /cannot run/);
});

test("buildRunnerChecks: npx check is a hint, not blocking", () => {
  const checks = buildRunnerChecks({
    codegraphPath: "/usr/local/bin/codegraph",
    npxPath: null
  });
  const npxCheck = checks.find((check) => check.id === "npx");

  assert.equal(npxCheck.kind, "hint");
  assert.equal(npxCheck.status, "warn");
});

test("computeOverall: all ok is ok", () => {
  const overall = computeOverall([
    { id: "node", kind: "blocking", status: "ok" },
    { id: "gitignore", kind: "hint", status: "ok" }
  ]);

  assert.equal(overall, "ok");
});

test("computeOverall: hint warnings alone stay ok", () => {
  const overall = computeOverall([
    { id: "node", kind: "blocking", status: "ok" },
    { id: "agent-cursor", kind: "hint", status: "warn" }
  ]);

  assert.equal(overall, "ok");
});

test("computeOverall: blocking warning means degraded but usable", () => {
  const overall = computeOverall([
    { id: "codegraph-path", kind: "blocking", status: "warn" },
    { id: "node", kind: "blocking", status: "ok" }
  ]);

  assert.equal(overall, "degraded_but_usable");
});

test("computeOverall: blocking failure means blocked even with warnings present", () => {
  const overall = computeOverall([
    { id: "codegraph-path", kind: "blocking", status: "fail" },
    { id: "npx", kind: "hint", status: "warn" }
  ]);

  assert.equal(overall, "blocked");
});
