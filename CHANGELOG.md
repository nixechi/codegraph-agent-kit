# Changelog

CodeGraph-Agent-Kit의 주요 변경 사항을 기록합니다.

## [0.2.0] - 2026-09-07

### 추가

- `explore` 명령을 추가했습니다. 현재 worktree에 로컬 인덱스가 없으면 같은 Git 저장소의 깨끗한 baseline worktree 인덱스를 재사용합니다.
- `worktree.baselineBranch`, `worktree.baselinePath`, `worktree.changedFileLimit` 설정과 대응 CLI 옵션을 추가했습니다.
- baseline commit 이후 변경된 파일을 표시해 오래된 graph 결과를 현재 소스와 대조할 수 있도록 했습니다.
- `doctor`가 로컬 인덱스뿐 아니라 사용 가능한 worktree baseline도 진단하도록 확장했습니다.

### 변경

- 기본 및 최소 CodeGraph 버전을 `1.5.0`에서 `1.6.0`으로 올렸습니다.
- `AGENTS.md`와 `CLAUDE.md`용 안내 템플릿에 worktree baseline 사용 원칙을 반영했습니다.
- PATH에서 찾은 CodeGraph 실행 파일을 확인된 절대 경로로 실행합니다.

### 수정

- 인자 없이 `--version` 또는 `-v`를 실행했을 때 Kit 버전 대신 도움말이 출력되던 문제를 수정했습니다.

## [0.1.0] - 2026-07-30

### 추가

- CodeGraph 설치와 에이전트 MCP 연결을 위한 `setup` 명령을 추가했습니다.
- 프로젝트 인덱스 생성, `.gitignore` 보강, 에이전트 문서 갱신을 위한 `init` 명령을 추가했습니다.
- 런타임, CLI, 버전, 인덱스, 에이전트 설정을 점검하는 `doctor` 명령을 추가했습니다.
- 팀 pinned 버전을 따르는 `upgrade`와 공식 uninstaller를 호출하는 `uninstall` 명령을 추가했습니다.
- macOS, Linux, Windows를 지원하며 CodeGraph `1.5.0`을 기본 버전으로 지정했습니다.

[0.2.0]: https://github.com/nixechi/codegraph-agent-kit/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/nixechi/codegraph-agent-kit/releases/tag/v0.1.0
