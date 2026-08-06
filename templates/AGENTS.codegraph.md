<!-- CODEGRAPH-AGENT-KIT:start -->
## CodeGraph

Use CodeGraph first for structural codebase questions: symbol lookup, call paths, callers, callees, impact checks, and file structure.

- If the current worktree has `.codegraph/codegraph.db`, prefer the MCP tool. If MCP is unavailable, use the CodeGraph CLI directly.
- If the current worktree has no local index, use `codegraph-agent-kit explore`. It reuses the configured baseline worktree index and reports files changed from that baseline; read those changed files from the current worktree before drawing structural conclusions.
- Do not initialize every linked worktree automatically. Indexing remains the user's decision. In baseline mode, the Kit's changed-path warning replaces CodeGraph's generic suggestion to initialize the current worktree.

```bash
codegraph-agent-kit explore "<question or symbol>"

# Only in a worktree with its own local index:
codegraph explore "<question or symbol>"
codegraph node "<symbol or file>"
codegraph callers "<symbol>"
codegraph callees "<symbol>"
codegraph impact "<symbol>"
```

If the kit reports that no indexed baseline exists, ask the project owner to initialize one canonical checkout instead of creating an index automatically.
<!-- CODEGRAPH-AGENT-KIT:end -->
