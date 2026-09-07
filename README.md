# CodeGraph-Agent-Kit

팀원이 [CodeGraph](https://github.com/colbymchenry/codegraph) 설치 옵션을 따로 배우지 않아도 같은 방식으로 설치, 초기화, 점검하고 Git worktree 기준 index를 조회할 수 있게 해주는 얇은 wrapper kit입니다.

CodeGraph 자체를 재구현하지 않습니다. 공식 CLI의 `install`, `init`, `explore`, `status`, `upgrade`, `uninstall` 흐름을 팀 표준값(pinned version, 설치 target/location, gitignore·에이전트 문서 관례, worktree baseline branch)으로 감쌉니다.

## 팀원 온보딩 (Quick Start)

**PC당 1회** — CodeGraph 설치 + 에이전트(Claude Code, Codex CLI, Cursor 등) MCP 연결:

```bash
npx github:nixechi/codegraph-agent-kit setup
```

실행 후 에이전트를 재시작하세요.

**프로젝트당 1회** — 레포를 클론한 디렉터리에서:

```bash
npx github:nixechi/codegraph-agent-kit init
```

`.codegraph/` 인덱스를 만들고, `.gitignore`를 보강하고, `AGENTS.md`/`CLAUDE.md`에 CodeGraph 사용 안내 블록을 추가합니다. 이후에는 MCP 서버가 파일 변경을 자동 감지하므로 수동 sync가 필요 없습니다.

문제가 생기면:

```bash
npx github:nixechi/codegraph-agent-kit doctor
```

사내 npm registry에 배포한 뒤에는 `npx @nixechi/codegraph-agent-kit ...` 형태로, 전역 설치(`npm i -g`) 후에는 `codegraph-agent-kit` 또는 짧은 alias `cg-kit`으로 실행할 수 있습니다.

## Supported Platforms

macOS, Linux, Windows 모두 지원합니다. 공통 요구사항은 Node.js 18 이상과 `npx`(npm에 포함)뿐입니다.

- **macOS / Linux**: 위 Quick Start를 그대로 실행하면 됩니다.
- **Windows**: PowerShell과 CMD 어디서든 같은 명령을 그대로 실행하면 됩니다. npm이 설치하는 CLI(`codegraph`, `npm`, `npx`)가 Windows에서는 `.cmd` 스크립트라는 차이가 있는데, kit이 내부에서 shell을 통해 실행하도록 처리하므로 신경 쓸 필요 없습니다.
- doctor의 에이전트 설정 확인 경로(`~/.claude.json` 등)는 각 OS의 사용자 홈 디렉터리로 자동 확장됩니다.

CodeGraph CLI를 npm 대신 공식 installer로 설치하는 경우 OS별 명령은 [CodeGraph 저장소](https://github.com/colbymchenry/codegraph)를 참고하세요 (macOS/Linux는 `curl ... | sh`, Windows는 PowerShell `irm ... | iex`). 어느 쪽으로 설치했든 kit은 PATH에서 `codegraph`를 찾아 사용합니다.

## Commands

```bash
codegraph-agent-kit setup      # PC 1회: CodeGraph 설치/업그레이드 + 에이전트 MCP 연결
codegraph-agent-kit init       # 프로젝트 1회: 인덱스 생성 + gitignore/에이전트 문서 보강
codegraph-agent-kit doctor     # 런타임, CLI, 버전, 인덱스, 에이전트 설정 종합 점검
codegraph-agent-kit explore    # 현재 인덱스 또는 worktree baseline으로 구조 탐색
codegraph-agent-kit upgrade    # 팀 pinned 버전으로 CodeGraph 업그레이드
codegraph-agent-kit uninstall  # CodeGraph 공식 uninstaller 호출
```

각 명령의 동작:

- `setup`: CodeGraph installer를 팀 기본값으로 실행합니다. PATH에 설치된 `codegraph`가 있으면 먼저 pinned 버전으로 `codegraph upgrade`를 실행합니다. `--install-cli`를 붙이면 pinned CodeGraph CLI를 npm 전역으로 먼저 설치합니다.
- `init`: `.codegraph/`를 만들고 `.gitignore`를 보강하며, `templates/`의 CodeGraph 안내 블록을 프로젝트 `AGENTS.md`/`CLAUDE.md`에 추가·갱신합니다(마커 기반 idempotent, `--no-agent-docs`로 끔). 마지막에 `codegraph status`로 인덱스 상태를 확인합니다.
- `doctor`: CodeGraph CLI(프로젝트 로컬 `node_modules/.bin` 또는 PATH), `npx`, agent config hint, 프로젝트 인덱스 상태를 확인하고 종합 판정(`overall: ok | degraded_but_usable | blocked`)을 출력합니다. `--json`은 CI용 JSON을 출력하고, `--strict`는 blocking failure가 있을 때 exit 1을 반환합니다.
- `explore`: 현재 worktree에 로컬 인덱스가 있으면 그대로 조회합니다. 없으면 같은 Git 저장소에서 설정된 baseline branch 또는 path의 인덱스를 찾아 CodeGraph `explore --path`로 조회하고, baseline commit과 현재 worktree 사이에서 변경된 파일을 함께 출력합니다. 변경 파일의 source와 관계는 현재 worktree에서 다시 확인해야 합니다.
- `upgrade`: 기본적으로 팀 pinned CodeGraph 버전으로 올립니다. `--latest`면 최신을 따릅니다.
- `uninstall`: CodeGraph 공식 uninstaller를 호출합니다. 각 프로젝트의 `.codegraph/` 인덱스는 남습니다.

실제 CodeGraph 명령을 실행하지 않고 확인만 하려면 모든 명령에 `--dry-run`을 붙일 수 있습니다.

## Version Policy

팀 기본값은 `config/defaults.json`의 `codegraph.pinnedVersion`입니다. CodeGraph 실행 우선순위는 프로젝트 로컬 설치(`node_modules/.bin/codegraph`) → PATH 설치 → `npx -y @colbymchenry/codegraph@<pinnedVersion>` fallback입니다. 프로젝트 로컬 설치의 버전은 해당 레포의 `package.json`이 관리하므로 kit이 건드리지 않습니다.

최신 버전을 임시로 따라가고 싶을 때만 `--latest`를 붙입니다.

```bash
codegraph-agent-kit setup --latest
codegraph-agent-kit upgrade --latest
```

검증한 버전을 올릴 때는 `config/defaults.json`의 `codegraph.pinnedVersion`을 바꾸고 Kit 버전을 올려 배포합니다.

## Configuration

기본값은 `config/defaults.json`에 있습니다. 프로젝트나 상위 디렉터리에 `codegraph-agent-kit.config.json`을 두면 덮어쓸 수 있습니다.

```json
{
  "codegraph": {
    "pinnedVersion": "1.6.0"
  },
  "install": {
    "target": "codex,claude",
    "location": "global"
  },
  "worktree": {
    "baselineBranch": "dev",
    "changedFileLimit": 50
  }
}
```

## Git worktree baseline

여러 linked worktree를 사용하는 프로젝트는 모든 worktree를 각각 전체 인덱싱하지 않아도 됩니다. `dev`처럼 기준이 되는 local branch를 checkout한 worktree 하나만 초기화하고 프로젝트 설정에 branch를 지정합니다.

```json
{
  "worktree": {
    "baselineBranch": "dev"
  }
}
```

feature worktree에서 다음 명령을 실행하면 Kit이 같은 Git common directory에 연결된 `dev` worktree를 찾습니다.

```bash
codegraph-agent-kit explore "MiniChat DevelopmentChatHost"
```

출력은 기준 인덱스와 commit, 현재 worktree에서 달라진 경로를 먼저 보여준 뒤 CodeGraph 결과를 이어서 보여줍니다. 변경된 경로에 대한 source나 관계는 baseline graph가 오래됐을 수 있으므로 현재 worktree의 실제 파일과 `git diff`를 확인해야 합니다.

`baselineBranch`를 생략했을 때 indexed worktree가 정확히 하나라면 자동 선택합니다. 둘 이상이면 잘못된 branch를 조용히 선택하지 않고 `worktree.baselineBranch` 또는 `--baseline <path>` 설정을 요구합니다. baseline worktree가 dirty하면 기준 snapshot이 모호하므로 사용을 거부합니다.

## Local Development

```bash
node bin/codegraph-agent-kit.js help
node bin/codegraph-agent-kit.js doctor --json
npm run check
npm test
```

```bash
node bin/codegraph-agent-kit.js setup --dry-run
node bin/codegraph-agent-kit.js init --dry-run
```

## Docs

- [CHANGELOG.md](CHANGELOG.md) — 버전별 주요 변경 사항
- [docs/TEAM_ROLLOUT.ko.md](docs/TEAM_ROLLOUT.ko.md) — 팀 배포 절차와 운영 정책
- [docs/TROUBLESHOOTING.ko.md](docs/TROUBLESHOOTING.ko.md) — 자주 겪는 문제 해결
