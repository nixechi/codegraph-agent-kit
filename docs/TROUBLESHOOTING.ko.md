# Troubleshooting

## 에이전트가 CodeGraph MCP를 못 봐요

`codegraph-agent-kit setup` 이후에는 Codex, Claude Code, Cursor 같은 에이전트를 재시작해야 합니다. MCP 설정은 프로세스 시작 시점에 읽히는 경우가 많습니다.

## `codegraph` 명령이 없다고 나와요

`setup`과 `init`은 `codegraph`가 PATH에 없으면 `npx -y @colbymchenry/codegraph@<pinnedVersion>` fallback을 사용합니다. 이 상태는 `doctor`에서 `overall: degraded_but_usable`로 표시되며, 사용에는 지장이 없습니다. 그래도 실패하면 Node.js와 npm/npx 설치를 먼저 확인하세요.

```bash
node --version
npx --version
```

PATH 경고 자체를 없애고 싶으면 pinned 버전을 전역 설치할 수 있습니다.

```bash
codegraph-agent-kit setup --install-cli
```

설치 후에도 현재 셸에서 `codegraph`가 안 잡히면 새 셸을 열거나 npm global bin 경로(`npm prefix -g` + `/bin`)를 PATH에 추가하세요.

전역 설치 대신 레포 단위로 관리하고 싶으면 해당 레포에 devDependency로 설치해도 됩니다.

```bash
npm install -D @colbymchenry/codegraph@1.5.0
```

kit은 프로젝트의 `node_modules/.bin/codegraph`를 감지해서 PATH 설치보다 우선 사용합니다(우선순위: project-local → PATH → npx fallback). 이 경우 `doctor`도 `overall: ok`로 표시됩니다.

## 최신 CodeGraph를 써보고 싶어요

팀 기본값은 pinned version입니다. 최신 버전을 테스트할 때만 `--latest`를 붙입니다.

```bash
codegraph-agent-kit setup --latest
codegraph-agent-kit upgrade --latest
```

## `.codegraph/`가 Git 변경사항에 떠요

프로젝트 루트에서 다시 실행하세요.

```bash
codegraph-agent-kit init
```

기본값은 `.gitignore`에 `.codegraph/`를 추가합니다.

## 새 Git worktree마다 `codegraph init`을 해야 하나요

아닙니다. 기준 branch worktree 하나만 초기화하고 프로젝트 설정에 branch를 지정할 수 있습니다.

```json
{
  "worktree": {
    "baselineBranch": "dev"
  }
}
```

인덱스가 없는 feature worktree에서는 `codegraph-agent-kit explore "<query>"`를 사용합니다. Kit은 같은 Git 저장소의 indexed `dev` worktree로 질의를 전달하고 현재 worktree에서 달라진 파일을 함께 출력합니다.

baseline graph는 변경된 파일의 최신 관계를 포함하지 않을 수 있습니다. Kit이 표시한 경로는 현재 worktree에서 직접 읽고 `git diff`로 보정하세요. branch 전체가 크게 달라진 장기 작업에서 정확한 callers/callees/impact가 필요할 때만 별도 local index를 고려합니다.

## 설치 상태를 빠르게 보고 싶어요

```bash
codegraph-agent-kit doctor
```

리포트 끝의 `overall`이 종합 판정입니다.

- `ok`: 차단 없음. `codegraph`가 PATH 또는 프로젝트 로컬(`node_modules/.bin`)에 설치됨
- `degraded_but_usable`: 설치본이 없지만 npx fallback으로 동작
- `blocked`: 실행 수단 없음(`codegraph`도 `npx`도 없음 등). `--strict`에서 exit 1

CI나 스크립트에서 읽어야 하면 JSON으로 출력할 수 있습니다. `overall` 필드와 체크별 `kind`(`blocking`/`hint`)가 포함됩니다.

```bash
codegraph-agent-kit doctor --json
codegraph-agent-kit doctor --strict   # blocking failure면 exit 1
```

## 되돌리고 싶어요

```bash
codegraph-agent-kit uninstall
```

이 명령은 CodeGraph가 에이전트에 심은 MCP 설정과 instructions section을 제거합니다. 프로젝트별 인덱스인 `.codegraph/`는 남겨둡니다. 프로젝트 인덱스까지 지우려면 해당 프로젝트에서 `codegraph uninit`을 사용하세요.
