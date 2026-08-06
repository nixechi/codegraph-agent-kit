<!-- CODEGRAPH-AGENT-KIT:start -->
## CodeGraph

Use CodeGraph before broad file searches when answering structural questions about this repository.

- If this worktree has `.codegraph/codegraph.db`, prefer the CodeGraph MCP server.
- If it has no local index, use `codegraph-agent-kit explore`. The kit routes to the configured baseline worktree and lists files changed from that baseline; read those paths from this worktree before drawing structural conclusions.
- Do not initialize every linked worktree automatically. In baseline mode, follow the Kit's changed-path warning instead of initializing this worktree.

```bash
codegraph-agent-kit explore "<question or symbol>"

# Only in a worktree with its own local index:
codegraph explore "<question or symbol>"
codegraph node "<symbol or file>"
codegraph callers "<symbol>"
codegraph callees "<symbol>"
codegraph impact "<symbol>"
```

If the kit reports that no indexed baseline exists, ask the project owner to initialize one canonical checkout.
<!-- CODEGRAPH-AGENT-KIT:end -->
