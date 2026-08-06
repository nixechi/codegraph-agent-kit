import fs from "node:fs";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const SOURCE_DIR = path.dirname(fileURLToPath(import.meta.url));
const PACKAGE_ROOT = path.resolve(SOURCE_DIR, "..");
const DEFAULT_CONFIG_PATH = path.join(PACKAGE_ROOT, "config", "defaults.json");
const LOCAL_CONFIG_FILE = "codegraph-agent-kit.config.json";
const CODEGRAPH_INDEX_DIR = ".codegraph";
const TEMPLATES_DIR = path.join(PACKAGE_ROOT, "templates");
const AGENT_DOC_START = "<!-- CODEGRAPH-AGENT-KIT:start -->";
const AGENT_DOC_END = "<!-- CODEGRAPH-AGENT-KIT:end -->";
const LATEST_VERSION = "latest";
const SUCCESS = "ok";
const WARNING = "warn";
const FAILURE = "fail";
// blocking: setup/init cannot work while this fails. hint: informational only.
const CHECK_KIND_BLOCKING = "blocking";
const CHECK_KIND_HINT = "hint";
const OVERALL_OK = "ok";
const OVERALL_DEGRADED = "degraded_but_usable";
const OVERALL_BLOCKED = "blocked";
const INDEX_MODE_LOCAL = "local";
const INDEX_MODE_BASELINE = "baseline";
const INDEX_MODE_MISSING = "missing";

export async function main(argv) {
  const parsed = parseArgs(argv);

  // version first: a bare `--version`/`-v` still defaults command to "help"
  if (parsed.options.version || parsed.command === "version") {
    await printVersion();
    return;
  }

  if (parsed.options.help || parsed.command === "help") {
    printHelp();
    return;
  }

  const { config, configPath } = await loadConfig(parsed.options);
  const context = { config, configPath, options: parsed.options, positionals: parsed.positionals };

  switch (parsed.command) {
    case "setup":
    case "install":
      await runSetup(context);
      break;
    case "init":
      await runInit(context);
      break;
    case "doctor":
      await runDoctor(context);
      break;
    case "explore":
      await runExplore(context);
      break;
    case "upgrade":
      await runUpgrade(context);
      break;
    case "uninstall":
      await runUninstall(context);
      break;
    default:
      throw new Error(`Unknown command: ${parsed.command}\nRun "codegraph-agent-kit help" for usage.`);
  }
}

function parseArgs(argv) {
  const [maybeCommand] = argv;
  const hasCommand = Boolean(maybeCommand && !maybeCommand.startsWith("-"));
  const command = hasCommand ? maybeCommand : "help";
  const rest = hasCommand ? argv.slice(1) : argv;
  const options = {};
  const positionals = [];

  for (let index = 0; index < rest.length; index += 1) {
    const arg = rest[index];

    if (arg === "--") {
      positionals.push(...rest.slice(index + 1));
      break;
    }

    if (arg === "-h") {
      options.help = true;
      continue;
    }

    if (arg === "-v") {
      options.version = true;
      continue;
    }

    if (!arg.startsWith("--")) {
      positionals.push(arg);
      continue;
    }

    const [rawKey, inlineValue] = arg.slice(2).split("=", 2);
    if (rawKey.startsWith("no-")) {
      options[toCamelCase(rawKey.slice(3))] = false;
      continue;
    }

    const key = toCamelCase(rawKey);
    const nextArg = rest[index + 1];
    const hasInlineValue = inlineValue !== undefined;
    const hasNextValue = nextArg !== undefined && !nextArg.startsWith("-");

    if (hasInlineValue) {
      options[key] = inlineValue;
    } else if (hasNextValue) {
      options[key] = nextArg;
      index += 1;
    } else {
      options[key] = true;
    }
  }

  return { command, options, positionals };
}

function toCamelCase(value) {
  return value.replace(/-([a-z])/g, (_, letter) => letter.toUpperCase());
}

async function loadConfig(options) {
  const defaults = await readJson(DEFAULT_CONFIG_PATH);
  const explicitConfigPath = typeof options.config === "string" ? path.resolve(options.config) : null;
  const discoveredConfigPath = explicitConfigPath ?? findUp(LOCAL_CONFIG_FILE, process.cwd());

  if (!discoveredConfigPath) {
    return { config: defaults, configPath: DEFAULT_CONFIG_PATH };
  }

  const localConfig = await readJson(discoveredConfigPath);
  return {
    config: deepMerge(defaults, localConfig),
    configPath: discoveredConfigPath
  };
}

async function readJson(filePath) {
  const text = await fsp.readFile(filePath, "utf8");
  return JSON.parse(text);
}

function findUp(fileName, startDir) {
  let current = path.resolve(startDir);

  while (true) {
    const candidate = path.join(current, fileName);
    if (fs.existsSync(candidate)) {
      return candidate;
    }

    const parent = path.dirname(current);
    if (parent === current) {
      return null;
    }

    current = parent;
  }
}

function deepMerge(base, override) {
  if (!isPlainObject(base) || !isPlainObject(override)) {
    return override ?? base;
  }

  const merged = { ...base };
  for (const [key, value] of Object.entries(override)) {
    merged[key] = deepMerge(base[key], value);
  }
  return merged;
}

function isPlainObject(value) {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

async function runSetup({ config, options }) {
  const versionPolicy = resolveVersionPolicy(config, options);
  const freshCliInstall = Boolean(options.installCli);

  if (freshCliInstall) {
    installCodeGraphCli(versionPolicy, options);
  }

  const codegraph = resolveCodeGraph(config, versionPolicy);
  if (!codegraph) {
    throw new Error("CodeGraph setup needs either `codegraph` or `npx` on PATH.");
  }

  const target = stringOption(options.target, config.install.target);
  const location = stringOption(options.location, config.install.location);
  const yes = booleanOption(options.yes, config.install.yes);
  const permissions = booleanOption(options.permissions, config.install.permissions);
  const args = ["install"];

  if (target !== "prompt") {
    args.push(`--target=${target}`);
  }

  if (location !== "prompt") {
    args.push(`--location=${location}`);
  }

  if (yes) {
    args.push("--yes");
  }

  if (!permissions) {
    args.push("--no-permissions");
  }

  printSetupSummary({ codegraph, versionPolicy, target, location, yes, permissions, options });
  ensureCodeGraphVersion(codegraph, versionPolicy, {
    cwd: process.cwd(),
    dryRun: Boolean(options.dryRun),
    quiet: Boolean(options.quiet),
    // a fresh --install-cli already put the requested version on disk
    skipUpgrade: Boolean(options.skipUpgrade) || freshCliInstall
  });
  runExternal(codegraph, args, {
    cwd: process.cwd(),
    dryRun: Boolean(options.dryRun)
  });

  if (!options.dryRun) {
    console.log("\nNext: restart your agent, then run `codegraph-agent-kit init` inside each project.");
  }
}

async function runInit({ config, options, positionals }) {
  const versionPolicy = resolveVersionPolicy(config, options);
  const projectRoot = resolveProjectRoot({ config, options, positionals });
  await assertDirectory(projectRoot);

  const codegraph = resolveCodeGraph(config, versionPolicy, projectRoot);
  if (!codegraph) {
    throw new Error("Project init needs a project-local CodeGraph install, or `codegraph`/`npx` on PATH.");
  }

  const shouldUpdateGitignore = booleanOption(options.gitignore, config.project.gitignore);
  if (shouldUpdateGitignore) {
    await ensureGitignoreEntries(projectRoot, config.project.gitignoreEntries, Boolean(options.dryRun));
  }

  const shouldWriteAgentDocs = booleanOption(options.agentDocs, config.project.agentDocs);
  if (shouldWriteAgentDocs) {
    await ensureAgentDocBlocks(projectRoot, config.project.agentDocTargets, Boolean(options.dryRun));
  }

  runExternal(codegraph, ["init"], {
    cwd: projectRoot,
    dryRun: Boolean(options.dryRun)
  });

  const shouldRunStatus = booleanOption(options.status, config.project.runStatusAfterInit);
  if (shouldRunStatus && !options.dryRun) {
    try {
      runExternal(codegraph, ["status"], { cwd: projectRoot, quiet: Boolean(options.quiet) });
    } catch (error) {
      console.warn(`Warning: initialized project, but status check failed: ${error.message}`);
    }
  }

  if (!options.dryRun) {
    console.log("\nNext: run `codegraph-agent-kit doctor` to verify, and restart your agent if setup changed MCP config.");
  }
}

async function runDoctor({ config, configPath, options, positionals }) {
  const projectRoot = resolveProjectRoot({ config, options, positionals });
  const versionPolicy = resolveVersionPolicy(config, options);
  const checks = [];
  const minimumNodeMajor = Number(config.runtime.minimumNodeMajor);
  const nodeMajor = Number(process.versions.node.split(".")[0]);
  const nodeIsSupported = nodeMajor >= minimumNodeMajor;

  checks.push({
    id: "node",
    label: "Node.js runtime",
    kind: CHECK_KIND_BLOCKING,
    status: nodeIsSupported ? SUCCESS : FAILURE,
    detail: `found v${process.versions.node}; requires >=${minimumNodeMajor}`
  });

  const codegraphPath = findExecutable("codegraph");
  const localCodegraphPath = findLocalCodegraph(projectRoot);
  const npxPath = findExecutable("npx");
  checks.push(...buildRunnerChecks({ codegraphPath, localCodegraphPath, npxPath }));

  const installedCodegraph = localCodegraphPath ?? codegraphPath;
  if (installedCodegraph) {
    checks.push(await getCodeGraphVersionCheck({
      executablePath: installedCodegraph,
      minimumVersion: config.codegraph.minimumVersion,
      versionPolicy
    }));
  }

  checks.push(await getProjectDirectoryCheck(projectRoot));
  checks.push(await getProjectIndexCheck(projectRoot, resolveWorktreeOptions(config, options)));
  checks.push(await getGitignoreCheck(projectRoot, config.project.gitignoreEntries));
  checks.push(...await getAgentConfigChecks(config.doctor.agentConfigHints));

  const overall = computeOverall(checks);
  const report = { configPath, projectRoot, overall, checks };
  if (options.json) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    printDoctorReport(report);
  }

  const strictFailure = options.strict && checks.some((check) => check.status === FAILURE);
  if (strictFailure) {
    process.exitCode = 1;
  }
}

async function runExplore({ config, options, positionals }) {
  const query = positionals.join(" ").trim();
  if (!query) {
    throw new Error("Explore needs a question or symbol name.");
  }

  const projectRoot = path.resolve(
    process.cwd(),
    stringOption(options.project, config.project.defaultPath)
  );
  await assertDirectory(projectRoot);

  const indexSelection = resolveWorktreeIndex({
    projectRoot,
    ...resolveWorktreeOptions(config, options)
  });
  if (indexSelection.mode === INDEX_MODE_MISSING) {
    throw new Error(indexSelection.detail);
  }

  const versionPolicy = resolveVersionPolicy(config, options);
  const codegraph = resolveCodeGraph(config, versionPolicy, indexSelection.indexRoot);
  if (!codegraph) {
    throw new Error("Explore needs a project-local CodeGraph install, or `codegraph`/`npx` on PATH.");
  }

  if (indexSelection.mode === INDEX_MODE_BASELINE) {
    const changedFiles = getChangedFilesSinceBaseline({
      baselineHead: indexSelection.baselineHead,
      projectRoot
    });
    printBaselineNotice({
      changedFileLimit: resolveChangedFileLimit(config, options),
      changedFiles,
      indexSelection,
      projectRoot
    });
  }

  const args = ["explore", "--path", indexSelection.indexRoot];
  const maxFiles = stringOption(options.maxFiles, null);
  if (maxFiles) {
    args.push("--max-files", maxFiles);
  }
  args.push(query);

  runExternal(codegraph, args, {
    cwd: indexSelection.indexRoot,
    dryRun: Boolean(options.dryRun)
  });
}

async function runUpgrade({ config, options, positionals }) {
  const requestedVersion = positionals[0] ?? stringOption(options.codegraphVersion, null);
  const versionPolicy = resolveVersionPolicy(config, options, requestedVersion);
  const codegraph = resolveCodeGraph(config, versionPolicy);
  if (!codegraph) {
    throw new Error("Upgrade needs either `codegraph` or `npx` on PATH.");
  }

  const args = ["upgrade"];
  if (options.check) {
    args.push("--check");
  } else if (versionPolicy.mode === "pinned") {
    args.push(versionPolicy.version);
  }

  printUpgradeSummary({ codegraph, versionPolicy, options });
  runExternal(codegraph, args, {
    cwd: process.cwd(),
    dryRun: Boolean(options.dryRun)
  });
}

async function runUninstall({ config, options }) {
  const versionPolicy = resolveVersionPolicy(config, options);
  const codegraph = resolveCodeGraph(config, versionPolicy);
  if (!codegraph) {
    throw new Error("Uninstall needs either `codegraph` or `npx` on PATH.");
  }

  const args = ["uninstall"];
  const target = stringOption(options.target, null);
  const yes = booleanOption(options.yes, config.install.yes);

  if (target) {
    args.push(`--target=${target}`);
  }

  if (yes) {
    args.push("--yes");
  }

  runExternal(codegraph, args, {
    cwd: process.cwd(),
    dryRun: Boolean(options.dryRun)
  });

  if (!options.dryRun) {
    console.log("\nCodeGraph agent wiring removed. Project indexes remain in each `.codegraph/` directory.");
  }
}

function installCodeGraphCli(versionPolicy, options) {
  const npmPath = findExecutable("npm");
  if (!npmPath) {
    throw new Error("--install-cli needs `npm` on PATH.");
  }

  runExternal({ command: "npm", baseArgs: [] }, ["install", "-g", versionPolicy.packageSpec], {
    dryRun: Boolean(options.dryRun)
  });

  if (options.dryRun) {
    return;
  }

  console.log(describeCliInstallOutcome(findExecutable("codegraph")));
}

export function describeCliInstallOutcome(codegraphPathAfterInstall) {
  if (codegraphPathAfterInstall) {
    return `codegraph installed and available at ${codegraphPathAfterInstall}`;
  }

  return [
    "codegraph installed, but not found on the current PATH.",
    "Open a new shell or add your npm global bin directory (`npm prefix -g` + /bin) to PATH,",
    "then run `codegraph-agent-kit doctor` to confirm. Until then setup/init use the npx fallback."
  ].join("\n");
}

export function buildRunnerChecks({ codegraphPath, localCodegraphPath, npxPath }) {
  const installedPath = localCodegraphPath
    ? `${localCodegraphPath} (project-local install)`
    : codegraphPath;
  const codegraphIsRunnable = Boolean(installedPath || npxPath);
  const codegraphStatus = installedPath ? SUCCESS : codegraphIsRunnable ? WARNING : FAILURE;
  const codegraphDetail = installedPath
    ?? (codegraphIsRunnable
      ? "not found; setup/init will use the npx fallback"
      : "not found and npx is unavailable; setup/init cannot run");

  return [
    {
      id: "codegraph-path",
      label: "CodeGraph CLI",
      kind: CHECK_KIND_BLOCKING,
      status: codegraphStatus,
      detail: codegraphDetail
    },
    {
      id: "npx",
      label: "npx fallback",
      kind: CHECK_KIND_HINT,
      status: npxPath ? SUCCESS : WARNING,
      detail: npxPath ?? "not found"
    }
  ];
}

export function computeOverall(checks) {
  const blockingChecks = checks.filter((check) => check.kind === CHECK_KIND_BLOCKING);

  if (blockingChecks.some((check) => check.status === FAILURE)) {
    return OVERALL_BLOCKED;
  }

  if (blockingChecks.some((check) => check.status === WARNING)) {
    return OVERALL_DEGRADED;
  }

  return OVERALL_OK;
}

function resolveProjectRoot({ config, options, positionals }) {
  const requestedPath = stringOption(options.project, positionals[0] ?? config.project.defaultPath);
  return path.resolve(process.cwd(), requestedPath);
}

async function assertDirectory(dirPath) {
  const stat = await fsp.stat(dirPath).catch(() => null);
  if (!stat?.isDirectory()) {
    throw new Error(`Project path is not a directory: ${dirPath}`);
  }
}

async function ensureGitignoreEntries(projectRoot, entries, dryRun) {
  const gitignorePath = path.join(projectRoot, ".gitignore");
  const existingText = await fsp.readFile(gitignorePath, "utf8").catch((error) => {
    if (error.code === "ENOENT") {
      return "";
    }
    throw error;
  });

  const existingEntries = new Set(
    existingText
      .split(/\r?\n/)
      .map((line) => normalizeGitignoreEntry(line))
      .filter(Boolean)
  );
  const missingEntries = entries.filter((entry) => !existingEntries.has(normalizeGitignoreEntry(entry)));

  if (missingEntries.length === 0) {
    return;
  }

  const block = [
    "# CodeGraph local index",
    ...missingEntries
  ].join(os.EOL);
  const trimmedExistingText = existingText.replace(/\s*$/, "");
  const separator = trimmedExistingText.length > 0 ? `${os.EOL}${os.EOL}` : "";
  const nextText = `${trimmedExistingText}${separator}${block}${os.EOL}`;

  if (dryRun) {
    console.log(`[dry-run] would update ${gitignorePath}`);
    return;
  }

  await fsp.writeFile(gitignorePath, nextText, "utf8");
  console.log(`Updated ${gitignorePath}`);
}

async function ensureAgentDocBlocks(projectRoot, targets, dryRun) {
  for (const { template, target } of targets) {
    const templateBlock = await fsp.readFile(path.join(TEMPLATES_DIR, template), "utf8");
    const targetPath = path.join(projectRoot, target);
    const existingText = await fsp.readFile(targetPath, "utf8").catch((error) => {
      if (error.code === "ENOENT") {
        return null;
      }
      throw error;
    });

    const nextText = mergeAgentDocBlock(existingText, templateBlock);
    if (nextText === existingText) {
      continue;
    }

    if (dryRun) {
      console.log(`[dry-run] would update ${targetPath}`);
      continue;
    }

    await fsp.writeFile(targetPath, nextText, "utf8");
    console.log(`Updated ${targetPath}`);
  }
}

export function mergeAgentDocBlock(existingText, templateBlock) {
  const block = templateBlock.trim();

  if (!existingText || existingText.trim().length === 0) {
    return `${block}\n`;
  }

  const startIndex = existingText.indexOf(AGENT_DOC_START);
  const endIndex = existingText.indexOf(AGENT_DOC_END);
  const hasManagedBlock = startIndex !== -1 && endIndex > startIndex;

  if (hasManagedBlock) {
    const before = existingText.slice(0, startIndex);
    const after = existingText.slice(endIndex + AGENT_DOC_END.length);
    return `${before}${block}${after}`;
  }

  const trimmedExistingText = existingText.replace(/\s*$/, "");
  return `${trimmedExistingText}\n\n${block}\n`;
}

function normalizeGitignoreEntry(entry) {
  const trimmed = entry.trim();
  if (trimmed === ".codegraph") {
    return ".codegraph/";
  }
  return trimmed;
}

function resolveVersionPolicy(config, options, explicitVersion = null) {
  if (options.latest) {
    return {
      mode: "latest",
      version: LATEST_VERSION,
      packageSpec: `${config.codegraph.packageName}@${LATEST_VERSION}`
    };
  }

  const version = explicitVersion ?? stringOption(options.codegraphVersion, config.codegraph.pinnedVersion);
  if (!version) {
    throw new Error("Missing CodeGraph pinned version. Set `codegraph.pinnedVersion` in config.");
  }

  return {
    mode: "pinned",
    version,
    packageSpec: `${config.codegraph.packageName}@${version}`
  };
}

export function findLocalCodegraph(startDir) {
  const binNames = process.platform === "win32"
    ? ["codegraph.cmd", "codegraph.exe", "codegraph"]
    : ["codegraph"];
  let current = path.resolve(startDir);

  while (true) {
    for (const binName of binNames) {
      const candidate = path.join(current, "node_modules", ".bin", binName);
      if (fs.existsSync(candidate)) {
        return candidate;
      }
    }

    const parent = path.dirname(current);
    if (parent === current) {
      return null;
    }

    current = parent;
  }
}

function resolveCodeGraph(config, versionPolicy, searchDir = process.cwd()) {
  const localCodegraphPath = findLocalCodegraph(searchDir);
  if (localCodegraphPath) {
    return {
      command: localCodegraphPath,
      baseArgs: [],
      source: "local",
      path: localCodegraphPath,
      packageSpec: versionPolicy.packageSpec
    };
  }

  const codegraphPath = findExecutable("codegraph");
  if (codegraphPath) {
    return {
      command: codegraphPath,
      baseArgs: [],
      source: "path",
      path: codegraphPath,
      packageSpec: versionPolicy.packageSpec
    };
  }

  const npxPath = findExecutable("npx");
  if (!npxPath) {
    return null;
  }

  return {
    command: "npx",
    baseArgs: ["-y", versionPolicy.packageSpec],
    source: "npx",
    path: npxPath,
    packageSpec: versionPolicy.packageSpec
  };
}

function ensureCodeGraphVersion(invocation, versionPolicy, options) {
  if (options.skipUpgrade) {
    return;
  }

  if (invocation.source !== "path") {
    return;
  }

  const args = ["upgrade"];
  if (versionPolicy.mode === "pinned") {
    args.push(versionPolicy.version);
  }

  runExternal(invocation, args, options);
}

function findExecutable(name) {
  const lookupCommand = process.platform === "win32" ? "where" : "which";
  const result = spawnSync(lookupCommand, [name], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"]
  });

  if (result.status !== 0) {
    return null;
  }

  return result.stdout.split(/\r?\n/).map((line) => line.trim()).find(Boolean) ?? null;
}

function runExternal(invocation, args, options = {}) {
  const fullArgs = [...invocation.baseArgs, ...args];
  const commandLine = formatCommand(invocation.command, fullArgs);

  if (!options.quiet || options.dryRun) {
    console.log(`$ ${commandLine}`);
  }

  if (options.dryRun) {
    return;
  }

  const result = spawnCommand(invocation.command, fullArgs, {
    cwd: options.cwd,
    stdio: options.quiet ? "pipe" : "inherit",
    env: process.env
  });

  if (result.error) {
    throw result.error;
  }

  if (result.status !== 0) {
    throw new Error(`Command failed (${result.status}): ${commandLine}`);
  }
}

function captureCommand(command, args, options = {}) {
  return spawnCommand(command, args, {
    cwd: options.cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"]
  });
}

function spawnCommand(command, args, spawnOptions) {
  // Windows: npm-installed CLIs (codegraph, npm, npx) are .cmd batch scripts,
  // which Node refuses to spawn without a shell (CVE-2024-27980).
  if (process.platform === "win32") {
    return spawnSync(buildWindowsCommandLine(command, args), { ...spawnOptions, shell: true });
  }

  return spawnSync(command, args, spawnOptions);
}

export function buildWindowsCommandLine(command, args) {
  return [command, ...args].map(quoteWindowsArg).join(" ");
}

function quoteWindowsArg(value) {
  // covers bare commands, C:\-style paths, --flag=value, and package@version specs
  if (/^[A-Za-z0-9_.\\/:@=,-]+$/.test(value)) {
    return value;
  }
  return `"${value.replace(/"/g, '""')}"`;
}

async function getCodeGraphVersionCheck({ executablePath, minimumVersion, versionPolicy }) {
  const result = captureCommand(executablePath, ["version"]);
  const output = `${result.stdout}${result.stderr}`.trim();
  const installedVersion = parseSemver(output);
  const requiredVersion = parseSemver(minimumVersion);
  const versionIsReadable = result.status === 0 && installedVersion !== null;
  const minimumIsSatisfied = versionIsReadable && compareSemver(installedVersion, requiredVersion) >= 0;
  const pinnedIsSatisfied = versionPolicy.mode === "latest"
    || output.includes(versionPolicy.version);
  const status = minimumIsSatisfied && pinnedIsSatisfied ? SUCCESS : WARNING;
  const expectation = versionPolicy.mode === "pinned"
    ? `pinned ${versionPolicy.version}`
    : `>=${minimumVersion}; latest allowed`;
  const detail = output
    ? `${output}; expected ${expectation}`
    : "unable to read version";

  return {
    id: "codegraph-version",
    label: "CodeGraph version",
    kind: CHECK_KIND_HINT,
    status,
    detail
  };
}

function parseSemver(text) {
  const match = text.match(/(\d+)\.(\d+)\.(\d+)/);
  if (!match) {
    return null;
  }

  return {
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3])
  };
}

function compareSemver(left, right) {
  for (const key of ["major", "minor", "patch"]) {
    if (left[key] !== right[key]) {
      return left[key] - right[key];
    }
  }

  return 0;
}

async function getProjectDirectoryCheck(projectRoot) {
  const stat = await fsp.stat(projectRoot).catch(() => null);
  return {
    id: "project-directory",
    label: "Project directory",
    kind: CHECK_KIND_BLOCKING,
    status: stat?.isDirectory() ? SUCCESS : FAILURE,
    detail: projectRoot
  };
}

function resolveWorktreeOptions(config, options) {
  return {
    baselineBranch: stringOption(options.baselineBranch, config.worktree?.baselineBranch ?? null),
    baselinePath: stringOption(options.baseline, config.worktree?.baselinePath ?? null)
  };
}

function resolveChangedFileLimit(config, options) {
  const configuredLimit = Number(config.worktree?.changedFileLimit ?? 50);
  const requestedLimit = Number(options.changedFileLimit ?? configuredLimit);

  if (!Number.isInteger(requestedLimit) || requestedLimit < 1) {
    throw new Error("--changed-file-limit must be a positive integer.");
  }

  return requestedLimit;
}

function hasCodeGraphIndex(projectRoot) {
  try {
    return fs.statSync(path.join(projectRoot, CODEGRAPH_INDEX_DIR, "codegraph.db")).isFile();
  } catch {
    return false;
  }
}

export function parseGitWorktreeList(output) {
  const worktrees = [];
  let current = null;

  for (const line of output.split(/\r?\n/)) {
    if (line.startsWith("worktree ")) {
      if (current) {
        worktrees.push(current);
      }
      current = { path: line.slice("worktree ".length) };
      continue;
    }

    if (!current || line.length === 0) {
      continue;
    }

    if (line.startsWith("HEAD ")) {
      current.head = line.slice("HEAD ".length);
    } else if (line.startsWith("branch ")) {
      current.branch = line.slice("branch ".length);
    } else if (line === "detached") {
      current.detached = true;
    }
  }

  if (current) {
    worktrees.push(current);
  }

  return worktrees;
}

function listGitWorktrees(projectRoot) {
  const result = captureCommand("git", ["worktree", "list", "--porcelain"], { cwd: projectRoot });
  if (result.status !== 0) {
    return [];
  }
  return parseGitWorktreeList(result.stdout);
}

function resolveGitCommonDir(projectRoot) {
  const result = captureCommand("git", ["rev-parse", "--git-common-dir"], { cwd: projectRoot });
  if (result.status !== 0) {
    return null;
  }

  const gitCommonDir = result.stdout.trim();
  if (!gitCommonDir) {
    return null;
  }

  return fs.realpathSync(path.resolve(projectRoot, gitCommonDir));
}

function gitWorktreeIsClean(projectRoot) {
  const result = captureCommand("git", ["status", "--porcelain"], { cwd: projectRoot });
  return result.status === 0 && result.stdout.trim().length === 0;
}

function normalizeBranchRef(branch) {
  if (!branch) {
    return null;
  }
  return branch.startsWith("refs/heads/") ? branch : `refs/heads/${branch}`;
}

export function selectBaselineWorktree(worktrees, options = {}) {
  const baselineBranch = normalizeBranchRef(options.baselineBranch);
  const indexedWorktrees = worktrees.filter((worktree) => worktree.hasIndex);
  const candidates = baselineBranch
    ? indexedWorktrees.filter((worktree) => worktree.branch === baselineBranch)
    : indexedWorktrees;

  if (candidates.length === 1) {
    return { candidate: candidates[0], reason: null };
  }

  if (candidates.length === 0) {
    const qualifier = baselineBranch
      ? ` on branch ${baselineBranch.replace("refs/heads/", "")}`
      : "";
    return {
      candidate: null,
      reason: `No indexed baseline worktree${qualifier} was found for this Git repository.`
    };
  }

  return {
    candidate: null,
    reason: "Multiple indexed worktrees were found. Configure `worktree.baselineBranch` or pass `--baseline`."
  };
}

export function resolveWorktreeIndex({ projectRoot, baselineBranch = null, baselinePath = null }) {
  const resolvedProjectRoot = fs.realpathSync(projectRoot);
  if (hasCodeGraphIndex(resolvedProjectRoot)) {
    return {
      mode: INDEX_MODE_LOCAL,
      indexRoot: resolvedProjectRoot,
      detail: `using local index at ${path.join(resolvedProjectRoot, CODEGRAPH_INDEX_DIR)}`
    };
  }

  const currentCommonDir = resolveGitCommonDir(resolvedProjectRoot);
  if (!currentCommonDir) {
    return {
      mode: INDEX_MODE_MISSING,
      detail: `No local CodeGraph index exists in ${resolvedProjectRoot}, and it is not a Git worktree.`
    };
  }

  let candidate;
  if (baselinePath) {
    const requestedBaselinePath = path.resolve(resolvedProjectRoot, baselinePath);
    if (!fs.existsSync(requestedBaselinePath)) {
      return {
        mode: INDEX_MODE_MISSING,
        detail: `Configured baseline path does not exist: ${requestedBaselinePath}`
      };
    }
    const resolvedBaselinePath = fs.realpathSync(requestedBaselinePath);
    if (!hasCodeGraphIndex(resolvedBaselinePath)) {
      return {
        mode: INDEX_MODE_MISSING,
        detail: `Configured baseline has no CodeGraph index: ${resolvedBaselinePath}`
      };
    }
    if (resolveGitCommonDir(resolvedBaselinePath) !== currentCommonDir) {
      return {
        mode: INDEX_MODE_MISSING,
        detail: `Configured baseline belongs to a different Git repository: ${resolvedBaselinePath}`
      };
    }
    candidate = listGitWorktrees(resolvedProjectRoot).find((worktree) => (
      fs.existsSync(worktree.path) && fs.realpathSync(worktree.path) === resolvedBaselinePath
    )) ?? { path: resolvedBaselinePath };
  } else {
    const worktrees = listGitWorktrees(resolvedProjectRoot)
      .filter((worktree) => fs.existsSync(worktree.path))
      .map((worktree) => ({
        ...worktree,
        hasIndex: hasCodeGraphIndex(worktree.path)
      }));
    const selection = selectBaselineWorktree(worktrees, { baselineBranch });
    if (!selection.candidate) {
      return {
        mode: INDEX_MODE_MISSING,
        detail: `${selection.reason} Initialize one canonical checkout, not every linked worktree.`
      };
    }
    candidate = selection.candidate;
  }

  const indexRoot = fs.realpathSync(candidate.path);
  if (!gitWorktreeIsClean(indexRoot)) {
    return {
      mode: INDEX_MODE_MISSING,
      detail: `Baseline worktree must be clean so its index has an unambiguous source snapshot: ${indexRoot}`
    };
  }

  const baselineHead = candidate.head ?? captureCommand(
    "git",
    ["rev-parse", "HEAD"],
    { cwd: indexRoot }
  ).stdout.trim();

  return {
    mode: INDEX_MODE_BASELINE,
    indexRoot,
    baselineHead,
    baselineBranch: candidate.branch ?? null,
    detail: `using baseline index at ${path.join(indexRoot, CODEGRAPH_INDEX_DIR)}`
  };
}

export function parseGitNameStatus(output) {
  return output
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line) => {
      const separatorIndex = line.indexOf("\t");
      if (separatorIndex === -1) {
        return { status: "?", path: line };
      }
      return {
        status: line.slice(0, separatorIndex),
        path: line.slice(separatorIndex + 1)
      };
    });
}

export function getChangedFilesSinceBaseline({ baselineHead, projectRoot }) {
  const diffResult = captureCommand(
    "git",
    ["diff", "--name-status", "--no-renames", baselineHead, "--"],
    { cwd: projectRoot }
  );
  if (diffResult.status !== 0) {
    return {
      files: [],
      warning: `Unable to compare this worktree with baseline ${baselineHead}.`
    };
  }

  const untrackedResult = captureCommand(
    "git",
    ["ls-files", "--others", "--exclude-standard"],
    { cwd: projectRoot }
  );
  const files = parseGitNameStatus(diffResult.stdout);
  if (untrackedResult.status === 0) {
    files.push(...untrackedResult.stdout
      .split(/\r?\n/)
      .filter(Boolean)
      .map((filePath) => ({ status: "?", path: filePath })));
  }

  return {
    files: files.sort((left, right) => left.path.localeCompare(right.path)),
    warning: null
  };
}

function printBaselineNotice({ changedFileLimit, changedFiles, indexSelection, projectRoot }) {
  console.log("CodeGraph-Agent-Kit worktree baseline mode");
  console.log(`- current worktree: ${projectRoot}`);
  console.log(`- baseline index: ${indexSelection.indexRoot}`);
  console.log(`- baseline commit: ${indexSelection.baselineHead}`);

  if (changedFiles.warning) {
    console.log(`- warning: ${changedFiles.warning}`);
  } else if (changedFiles.files.length === 0) {
    console.log("- changed paths: none; the worktree matches the indexed baseline");
  } else {
    console.log(`- changed paths: ${changedFiles.files.length}; graph results may be stale for these paths`);
    for (const file of changedFiles.files.slice(0, changedFileLimit)) {
      console.log(`  ${file.status} ${file.path}`);
    }
    if (changedFiles.files.length > changedFileLimit) {
      console.log(`  ... ${changedFiles.files.length - changedFileLimit} more`);
    }
    console.log("- read changed paths from the current worktree before making structural conclusions");
  }
  console.log("");
}

async function getProjectIndexCheck(projectRoot, worktreeOptions) {
  const selection = resolveWorktreeIndex({ projectRoot, ...worktreeOptions });
  const status = selection.mode === INDEX_MODE_MISSING ? WARNING : SUCCESS;
  return {
    id: "project-index",
    label: "Project CodeGraph index source",
    kind: CHECK_KIND_HINT,
    status,
    detail: selection.detail
  };
}

async function getGitignoreCheck(projectRoot, entries) {
  const gitignorePath = path.join(projectRoot, ".gitignore");
  const text = await fsp.readFile(gitignorePath, "utf8").catch((error) => {
    if (error.code === "ENOENT") {
      return null;
    }
    throw error;
  });

  if (text === null) {
    return {
      id: "gitignore",
      label: ".gitignore",
      kind: CHECK_KIND_HINT,
      status: WARNING,
      detail: "missing; init can create it with `.codegraph/` ignored"
    };
  }

  const normalizedLines = new Set(
    text
      .split(/\r?\n/)
      .map((line) => normalizeGitignoreEntry(line))
      .filter(Boolean)
  );
  const missingEntries = entries.filter((entry) => !normalizedLines.has(normalizeGitignoreEntry(entry)));

  return {
    id: "gitignore",
    label: ".gitignore ignores CodeGraph",
    kind: CHECK_KIND_HINT,
    status: missingEntries.length === 0 ? SUCCESS : WARNING,
    detail: missingEntries.length === 0 ? gitignorePath : `missing entries: ${missingEntries.join(", ")}`
  };
}

async function getAgentConfigChecks(agentConfigHints) {
  const checks = [];

  for (const hint of agentConfigHints) {
    const resolvedPath = expandHome(hint.path);
    const text = await fsp.readFile(resolvedPath, "utf8").catch((error) => {
      if (error.code === "ENOENT" || error.code === "EACCES" || error.code === "EPERM") {
        return null;
      }
      throw error;
    });

    if (text === null) {
      checks.push({
        id: `agent-${hint.id}`,
        label: hint.label,
        kind: CHECK_KIND_HINT,
        status: WARNING,
        detail: `${hint.path} not found or not readable`
      });
      continue;
    }

    checks.push({
      id: `agent-${hint.id}`,
      label: hint.label,
      kind: CHECK_KIND_HINT,
      status: text.includes("codegraph") ? SUCCESS : WARNING,
      detail: text.includes("codegraph") ? `${hint.path} references codegraph` : `${hint.path} does not mention codegraph`
    });
  }

  return checks;
}

function expandHome(filePath) {
  if (filePath === "~") {
    return os.homedir();
  }

  if (filePath.startsWith("~/")) {
    return path.join(os.homedir(), filePath.slice(2));
  }

  return filePath;
}

function describeRunner(codegraph) {
  if (codegraph.source === "local") {
    return `${codegraph.path} (project-local)`;
  }

  if (codegraph.source === "path") {
    return codegraph.path;
  }

  return "npx fallback";
}

function printSetupSummary({ codegraph, versionPolicy, target, location, yes, permissions, options }) {
  console.log("CodeGraph-Agent-Kit setup");
  console.log(`- runner: ${describeRunner(codegraph)}`);
  console.log(`- CodeGraph: ${versionPolicy.mode === "pinned" ? `pinned ${versionPolicy.version}` : "latest"}`);
  if (codegraph.source === "npx") {
    console.log(`- package: ${codegraph.packageSpec}`);
  }
  console.log(`- target: ${target}`);
  console.log(`- location: ${location}`);
  console.log(`- non-interactive: ${yes ? "yes" : "no"}`);
  console.log(`- Claude permissions: ${permissions ? "enabled" : "skipped"}`);

  if (options.installCli) {
    console.log("- CLI install: npm global (--install-cli)");
  }

  if (options.dryRun) {
    console.log("- mode: dry run");
  }
}

function printUpgradeSummary({ codegraph, versionPolicy, options }) {
  console.log("CodeGraph-Agent-Kit upgrade");
  console.log(`- runner: ${describeRunner(codegraph)}`);
  console.log(`- CodeGraph: ${versionPolicy.mode === "pinned" ? `pinned ${versionPolicy.version}` : "latest"}`);

  if (options.check) {
    console.log("- mode: check only");
  }

  if (options.dryRun) {
    console.log("- mode: dry run");
  }
}

function printDoctorReport(report) {
  console.log(`Config: ${report.configPath}`);
  console.log(`Project: ${report.projectRoot}`);
  console.log("");

  for (const check of report.checks) {
    console.log(`[${check.status}] ${check.label}: ${check.detail}`);
  }

  console.log("");
  console.log(`overall: ${report.overall}${describeOverall(report.overall)}`);
}

function describeOverall(overall) {
  if (overall === OVERALL_DEGRADED) {
    return " (CodeGraph works through the npx fallback; warn checks above are optional cleanups)";
  }

  if (overall === OVERALL_BLOCKED) {
    return " (fix the fail checks above before running setup/init)";
  }

  return "";
}

function formatCommand(command, args) {
  return [command, ...args].map(quoteShellArg).join(" ");
}

function quoteShellArg(value) {
  if (/^[A-Za-z0-9_./:@=-]+$/.test(value)) {
    return value;
  }
  return JSON.stringify(value);
}

function stringOption(value, fallback) {
  if (typeof value === "string" && value.length > 0) {
    return value;
  }
  return fallback;
}

function booleanOption(value, fallback) {
  if (typeof value === "boolean") {
    return value;
  }
  return Boolean(fallback);
}

async function printVersion() {
  const packageJson = await readJson(path.join(PACKAGE_ROOT, "package.json"));
  console.log(packageJson.version);
}

function printHelp() {
  console.log(`CodeGraph-Agent-Kit

Usage:
  codegraph-agent-kit setup [--target=auto] [--location=global] [--install-cli] [--latest] [--dry-run]
  codegraph-agent-kit init [project-path] [--no-gitignore] [--no-agent-docs] [--dry-run]
  codegraph-agent-kit doctor [project-path] [--json] [--strict]
  codegraph-agent-kit explore "<question or symbol>" [--project=path] [--baseline-branch=dev]
  codegraph-agent-kit upgrade [version] [--latest] [--check] [--dry-run]
  codegraph-agent-kit uninstall [--target=codex,claude] [--dry-run]

Commands:
  setup      Install or wire CodeGraph into supported agents with team defaults.
  init       Initialize the current project and ignore the local .codegraph index.
  doctor     Check local prerequisites, agent config hints, and project index state.
  explore    Query the local index or a configured worktree baseline and report changed paths.
  upgrade    Upgrade CodeGraph to the pinned version by default, or latest with --latest.
  uninstall  Remove CodeGraph agent wiring through CodeGraph's own uninstaller.

Options:
  --config <path>       Use a project or team config JSON.
  --target <value>      auto, all, none, or comma-separated agent ids.
  --location <value>    global or local.
  --project <path>      Project path for init/doctor.
  --baseline <path>     Explicit indexed worktree to use when the current worktree has no index.
  --baseline-branch     Select an indexed worktree by local branch name.
  --changed-file-limit  Maximum changed paths printed in baseline mode (default: 50).
  --max-files <number>  Maximum source files returned by CodeGraph explore.
  --codegraph-version   Override the pinned CodeGraph version for this run.
  --install-cli         setup only: npm install -g the pinned CodeGraph CLI first.
  --latest              Use @colbymchenry/codegraph@latest for this run.
  --check               Check CodeGraph upgrade status without changing it.
  --dry-run             Print the external commands without running them.
  --skip-upgrade        Skip the setup-time CodeGraph upgrade step.
  --no-permissions      Skip Claude Code auto-allow setup.
  --no-gitignore        Do not edit .gitignore during init.
  --no-agent-docs       Do not add the CodeGraph block to AGENTS.md/CLAUDE.md during init.
  -h, --help            Show this help.
  -v, --version         Print this kit version.
`);
}
