<!-- CODEGRAPH-AGENT-KIT:start -->
## CodeGraph

Use CodeGraph first for structural codebase questions: symbol lookup, call paths, callers, callees, impact checks, and file structure. Prefer the MCP tool when available. If MCP is unavailable, use the CLI:

```bash
codegraph explore "<question or symbol>"
codegraph node "<symbol or file>"
codegraph callers "<symbol>"
codegraph callees "<symbol>"
codegraph impact "<symbol>"
```

If the project has not been initialized, run:

```bash
codegraph init
```
<!-- CODEGRAPH-AGENT-KIT:end -->
