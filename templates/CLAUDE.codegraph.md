<!-- CODEGRAPH-AGENT-KIT:start -->
## CodeGraph

Use CodeGraph before broad file searches when answering structural questions about this repository. Prefer the CodeGraph MCP server. If it is not loaded, use:

```bash
codegraph explore "<question or symbol>"
codegraph node "<symbol or file>"
codegraph callers "<symbol>"
codegraph callees "<symbol>"
codegraph impact "<symbol>"
```

Run `codegraph init` once per project if `.codegraph/` does not exist.
<!-- CODEGRAPH-AGENT-KIT:end -->
