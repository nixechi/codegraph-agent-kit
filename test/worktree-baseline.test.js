import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import {
  getChangedFilesSinceBaseline,
  parseGitNameStatus,
  parseGitWorktreeList,
  resolveWorktreeIndex,
  selectBaselineWorktree
} from "../src/cli.js";

function runGit(cwd, args) {
  const result = spawnSync("git", args, {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"]
  });
  assert.equal(result.status, 0, result.stderr);
  return result.stdout.trim();
}

function makeWorktreeFixture(t) {
  const parent = fs.mkdtempSync(path.join(os.tmpdir(), "cg-kit-worktree-test-"));
  const baselineRoot = path.join(parent, "baseline");
  const featureRoot = path.join(parent, "feature");
  fs.mkdirSync(baselineRoot);
  runGit(baselineRoot, ["init", "-b", "dev"]);
  runGit(baselineRoot, ["config", "user.email", "test@example.com"]);
  runGit(baselineRoot, ["config", "user.name", "Test User"]);
  fs.writeFileSync(path.join(baselineRoot, ".gitignore"), ".codegraph/\n");
  fs.writeFileSync(path.join(baselineRoot, "app.js"), "export const value = 1;\n");
  runGit(baselineRoot, ["add", "."]);
  runGit(baselineRoot, ["commit", "-m", "initial"]);
  const baselineHead = runGit(baselineRoot, ["rev-parse", "HEAD"]);
  fs.mkdirSync(path.join(baselineRoot, ".codegraph"));
  fs.writeFileSync(path.join(baselineRoot, ".codegraph", "codegraph.db"), "index");
  runGit(baselineRoot, ["worktree", "add", "-b", "feature", featureRoot, "dev"]);
  t.after(() => fs.rmSync(parent, { recursive: true, force: true }));
  return { baselineHead, baselineRoot, featureRoot };
}

test("parseGitWorktreeList: reads paths, heads, branches, and detached state", () => {
  const worktrees = parseGitWorktreeList([
    "worktree /repo/main",
    "HEAD abc123",
    "branch refs/heads/dev",
    "",
    "worktree /repo/review",
    "HEAD def456",
    "detached",
    ""
  ].join("\n"));

  assert.deepEqual(worktrees, [
    { path: "/repo/main", head: "abc123", branch: "refs/heads/dev" },
    { path: "/repo/review", head: "def456", detached: true }
  ]);
});

test("selectBaselineWorktree: selects the indexed configured branch", () => {
  const selection = selectBaselineWorktree([
    { path: "/repo/a", branch: "refs/heads/feature", hasIndex: true },
    { path: "/repo/dev", branch: "refs/heads/dev", hasIndex: true }
  ], { baselineBranch: "dev" });

  assert.equal(selection.candidate.path, "/repo/dev");
  assert.equal(selection.reason, null);
});

test("selectBaselineWorktree: refuses an ambiguous implicit baseline", () => {
  const selection = selectBaselineWorktree([
    { path: "/repo/a", branch: "refs/heads/feature-a", hasIndex: true },
    { path: "/repo/b", branch: "refs/heads/feature-b", hasIndex: true }
  ]);

  assert.equal(selection.candidate, null);
  assert.match(selection.reason, /Multiple indexed worktrees/);
});

test("parseGitNameStatus: preserves status and path", () => {
  assert.deepEqual(parseGitNameStatus("M\tsrc/app.js\nD\tsrc/old.js\n"), [
    { status: "M", path: "src/app.js" },
    { status: "D", path: "src/old.js" }
  ]);
});

test("resolveWorktreeIndex: reuses a clean indexed baseline branch", (t) => {
  const fixture = makeWorktreeFixture(t);
  const selection = resolveWorktreeIndex({
    projectRoot: fixture.featureRoot,
    baselineBranch: "dev"
  });

  assert.equal(selection.mode, "baseline");
  assert.equal(selection.indexRoot, fs.realpathSync(fixture.baselineRoot));
  assert.equal(selection.baselineHead, fixture.baselineHead);
});

test("resolveWorktreeIndex: refuses a dirty baseline worktree", (t) => {
  const fixture = makeWorktreeFixture(t);
  fs.writeFileSync(path.join(fixture.baselineRoot, "app.js"), "export const value = 9;\n");

  const selection = resolveWorktreeIndex({
    projectRoot: fixture.featureRoot,
    baselineBranch: "dev"
  });

  assert.equal(selection.mode, "missing");
  assert.match(selection.detail, /must be clean/);
});

test("getChangedFilesSinceBaseline: reports committed, working-tree, and untracked differences", (t) => {
  const fixture = makeWorktreeFixture(t);
  fs.writeFileSync(path.join(fixture.featureRoot, "app.js"), "export const value = 2;\n");
  fs.writeFileSync(path.join(fixture.featureRoot, "new.js"), "export const added = true;\n");

  const result = getChangedFilesSinceBaseline({
    baselineHead: fixture.baselineHead,
    projectRoot: fixture.featureRoot
  });

  assert.equal(result.warning, null);
  assert.deepEqual(result.files, [
    { status: "M", path: "app.js" },
    { status: "?", path: "new.js" }
  ]);
});
