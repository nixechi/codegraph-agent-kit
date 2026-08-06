# Team Rollout

## v1 목표

팀원이 CodeGraph의 세부 설치 옵션을 배우지 않아도 같은 방식으로 설치, 초기화, 점검할 수 있게 만듭니다.

## 권장 배포 흐름

1. `package.json`의 `name`을 팀 npm scope로 바꿉니다.
2. `config/defaults.json`에서 기본 agent target과 location을 정합니다.
3. 사내 npm registry나 GitHub Packages에 배포합니다.
4. 팀원에게 아래 두 줄만 안내합니다.

```bash
npx @nixechi/codegraph-agent-kit setup
npx @nixechi/codegraph-agent-kit init
```

## 기본 정책

- `setup`은 개인 PC 1회 설정입니다.
- `init`은 프로젝트별 1회 설정입니다.
- `.codegraph/`는 로컬 인덱스이므로 Git에 커밋하지 않습니다.
- linked worktree를 많이 사용하는 프로젝트는 기준 branch worktree 하나만 인덱싱하고 `worktree.baselineBranch`로 지정합니다.
- 에이전트가 MCP 설정을 읽게 하려면 `setup` 후 재시작합니다.
- CodeGraph는 팀에서 검증한 pinned version을 기본값으로 씁니다.
- 최신 CodeGraph는 `--latest`를 붙였을 때만 사용합니다.

## 업데이트 정책

기본 운영은 `config/defaults.json`의 `codegraph.pinnedVersion`을 올리고 Kit 새 버전을 배포하는 방식입니다.

```bash
npx @nixechi/codegraph-agent-kit upgrade
```

최신 버전을 미리 테스트하는 사람만 아래처럼 실행합니다.

```bash
npx @nixechi/codegraph-agent-kit upgrade --latest
```

## 커스터마이징

프로젝트 루트나 상위 디렉터리에 `codegraph-agent-kit.config.json`을 두면 기본값을 덮어쓸 수 있습니다.

```json
{
  "codegraph": {
    "pinnedVersion": "1.5.0"
  },
  "install": {
    "target": "codex,claude",
    "location": "global"
  },
  "project": {
    "gitignore": true
  },
  "worktree": {
    "baselineBranch": "dev"
  }
}
```

## v1에서 일부러 하지 않는 것

- CodeGraph 자체를 fork하지 않습니다.
- CodeGraph MCP 설정 파일을 직접 편집하지 않습니다.
- `.codegraph/` 인덱스를 공유 artifact로 배포하지 않습니다.
- 서로 다른 branch가 같은 SQLite DB를 직접 쓰게 하지 않습니다. Kit의 baseline mode는 기준 인덱스를 읽고 현재 worktree의 변경 경로를 별도로 표시합니다.

CodeGraph의 공식 installer와 uninstaller가 이미 marker 기반 cleanup을 제공하므로, v1 Kit은 그 위에 팀 표준 인터페이스만 얇게 얹습니다.
