---
title: 설정
description: 설정 우선순위, CLI 플래그, 비밀이 아닌 환경 변수, 데이터 디렉터리, 상태 엔드포인트, 콘솔에 저장되는 설정을 설명합니다.
---

# 설정

Hermes Router는 다음 순서로 설정을 읽습니다:

**CLI 인수 > 환경 변수 > 설정 파일(`--config`) > 기본값.**

설정 파일은 JSON이며 선택적 `jwt_secret`과 `channel_secret`을 포함합니다. 환경 변수가 우선합니다. 설정 파일이 없어도 오류가 아닙니다. 대부분의 운영 설정은 런타임에 콘솔에서 바꿀 수 있습니다. 이런 설정은 데이터베이스에 저장되며 구현이 허용하는 범위에서 재시작 없이 적용됩니다.

## CLI

| 플래그 | 의미 |
|---|---|
| `--db <path>` | SQLite 데이터베이스 경로. 기본값: 작업 디렉터리의 `hermes-router.db`. |
| `--config <path>` | 선택적 설정 파일. |
| `--bind <addr>` | 수신 주소. 기본값: `0.0.0.0`. |
| `--port <port>` | 수신 포트. 기본값: `2017`. |
| `--public-base-url <url>` | 링크와 OAuth 콜백에 사용할 공개 오리진. 비어 있으면 요청 호스트에서 유도합니다. |
| `--console-base-url <url>` | OAuth 리다이렉트와 결제 반환 URL에 사용할 콘솔 오리진. |
| `--trusted-proxy <cidr>` | 신뢰할 리버스 프록시 CIDR. 반복 지정할 수 있으며 추가됩니다. 루프백은 항상 신뢰합니다. |
| `migrate [--dry-run\|--status]` | 오프라인 데이터베이스 생성/마이그레이션(세대 38, 체인 35→38). 서버는 런타임에 생성하거나 마이그레이션하지 않습니다. |
| `restore` | 중지 중 업로드된 대기 복원을 적용. |
| `retention` | 외부 스케줄러용 1회 보존 정리 실행. |

```bash
./hermes-router migrate --db /data/hermes-router.db
./hermes-router --db /data/hermes-router.db --bind 127.0.0.1 --port 2017
```

## 콘솔 분리 배포

내장 배포는 `VITE_API_BASE_URL`을 비워 동일 출처를 사용합니다. **0.0.4** 정적 배포는 빌드 시 게이트웨이 출처 하나(예: `https://api.example.com`)를 설정합니다. 게이트웨이 설정 예시는 다음과 같습니다.

```dotenv
HERMES_ROUTER_PUBLIC_BASE_URL=https://api.example.com
HERMES_ROUTER_CONSOLE_BASE_URL=https://console.example.com
HERMES_ROUTER_CORS_ALLOWED_ORIGINS=https://console.example.com,https://ops.example.com
```

CORS는 쉼표로 구분한 콘솔 출처(스킴, 호스트, 포트)와 정확히 일치해야 합니다. 경로와 와일드카드는 허용하지 않으며 사전 요청 캐시는 600초입니다. `HERMES_ROUTER_CONSOLE_BASE_URL`은 OAuth 및 결제 후 브라우저 복귀 주소일 뿐 CORS를 켜지 않습니다.

**개발 버전 전용:** `VITE_API_BASE_URL`에 동일 배포의 신뢰할 수 있는 출처만 우선순위대로 쉼표로 구분해 지정합니다. 먼저 익명으로 `/ready`를 검사해 성공하고 JSON이 `ready: true`인 첫 후보를 선택합니다. 사용자는 주소를 변경할 수 없습니다. 장애 시 안전한 읽기만 재시도하며 쓰기는 다시 보내지 않습니다.

## 환경 변수

일반적인 배포에 중요한 키들입니다. 주석이 포함된 전체 목록은 저장소의 `.env.example`에 있습니다.

| 변수 | 기본값 | 참고 |
|---|---|---|
| `DATABASE_URL` | `hermes-router.db` | SQLite 파일 경로. |
| `BIND_ADDR` | `0.0.0.0` | 수신 주소. |
| `PORT` | `2017` | 수신 포트. |
| `HERMES_ROUTER_ENV` | `dev` | `production`은 `Secure` 쿠키를 설정하고 데이터 분기 가드를 켭니다. 로깅은 별도로 설정합니다. |
| `HERMES_ROUTER_DEPLOYMENT_ROLE` | `standalone` | `standalone`, `staging`, `test-replica`; `/ready`가 노출합니다. |
| `HERMES_ROUTER_PUBLIC_BASE_URL` | 비어 있음 | 외부 오리진. 잘못된 값은 시작 시 실패합니다. |
| `HERMES_ROUTER_CONSOLE_BASE_URL` | 비어 있음 | OAuth 리다이렉트와 결제 반환 URL의 콘솔 오리진. |
| `HERMES_ROUTER_CORS_ALLOWED_ORIGINS` | 비어 있음 | 쉼표로 구분한 허용 오리진. 비어 있으면 교차 출처 비활성. |
| `HERMES_ROUTER_WEBUI_ENABLED` | `true` | `false`는 REST API만 제공하고 문서 라우트에 JSON 404를 반환합니다. |
| `HERMES_ROUTER_TRUSTED_PROXIES` | 비어 있음 | 쉼표로 구분한 CIDR. |
| `HERMES_ROUTER_CHANNEL_SECRET` | 자동 | 업스트림 자격 증명, 결제, 메일 암호문의 마스터 키. 비어 있으면 `hermes-router.secret`을 생성합니다. |
| `JWT_SECRET` | 자동 | HS256 서명 키. 비어 있으면 `hermes-router.jwt-secret`을 생성합니다. |
| `JWT_SECRET_OLD` | 비어 있음 | 키 교체 중 액세스 토큰에 허용되는 이전 JWT 키. 리프레시 토큰은 현재 키가 필요합니다. |
| `DB_MAX_CONNECTIONS` | `8` | SQLite 연결 풀. |
| `HERMES_ROUTER_DB_BUSY_TIMEOUT_MS` | `10000` | 단일 쓰기자를 기다리는 시간. |
| `HERMES_ROUTER_METRICS_TOKEN` | 비어 있음 | 원격 `/metrics`용 Bearer 토큰. 비어 있으면 루프백만 허용합니다. |
| `HERMES_ROUTER_LOG_FORMAT` | text | `json`이면 구조화 로그. |
| `HERMES_ROUTER_LOG_MODE` | 로그 디렉터리가 있으면 `both`, 아니면 `stdout` | `stdout`, `file`, `both`. |
| `HERMES_ROUTER_LOG_DIR` | 비어 있음 | 일별로 순환하는 로그 디렉터리. 비어 있으면 파일 쓰기 비활성. |
| `HERMES_ROUTER_LOG_RETAIN_DAYS` | `14` | 순환 파일 보존 일수(1–90). 시작 시 만료 파일을 정리합니다. |
| `STATIC_DIR` | 비어 있음 | 내장 복사본 대신 파일 시스템 디렉터리에서 콘솔을 제공합니다. |
| `HERMES_ROUTER_ARCHIVE_ENABLED` | `true` | 핫 예산 초과 시 정산된 호출 로그를 콜드 아카이브. |
| `HERMES_ROUTER_ARCHIVE_DIR` | `<db 디렉터리>/archive` | 콜드 아카이브 디렉터리. |
| `RUST_LOG` | `info` | 트레이싱 필터. |
| `MIMALLOC_PURGE_DELAY` | — | `0`은 메모리를 즉시 반환합니다. 예측 가능한 RSS에 유용합니다. |

::: danger 비밀 값은 데이터 디렉터리에 남습니다
`HERMES_ROUTER_CHANNEL_SECRET`과 `JWT_SECRET`은 데이터베이스에서 복구할 수 없습니다. 데이터베이스와 함께 `hermes-router.secret`과 `hermes-router.jwt-secret`을 백업하세요. 마스터 키 없이 복원하면 업스트림 자격 증명을 복호화할 수 없습니다.
:::

## 우선순위 예시

```bash
# 환경 변수 2018, CLI 2019.
PORT=2018 ./hermes-router --port 2019
# listens on 2019
```

## 데이터 디렉터리

| 파일 | 용도 |
|---|---|
| `hermes-router.db` | SQLite 데이터베이스(WAL 모드). |
| `hermes-router.db-wal`, `-shm` | WAL 및 공유 메모리 파일. |
| `hermes-router.secret` | 자격 증명, 결제, 메일 암호문의 마스터 키. |
| `hermes-router.jwt-secret` | JWT 서명 키. |
| `{db}.lock` | 단일 인스턴스 파일 임대. |
| `{db}.pending-restore` | 재시작을 기다리는 업로드된 데이터베이스. |

이 디렉터리를 캐시로 취급하지 마세요. 삭제하면 사용자, 호출 기록, 지갑 명세, 자격 증명 복호화 능력이 모두 사라집니다.

## 공급자 egress 프록시

공급자 인스턴스는 `config.proxy_url`로 egress 프록시를 가질 수 있습니다. `config`에 저장되지 않고 `provider_instances.proxy_url_cipher`에 봉인되며(AAD는 행 id에 묶임), `proxy_url_hint`(`scheme://host:port`)와 `has_proxy_url`만 반환됩니다. `GET /api/v1/admin/provider-instances/{id}/proxy-url/reveal`은 평문을 반환하고 감사 이벤트를 기록합니다. 드라이버는 `egress_proxy_allowed`를 선언해야 합니다.

- `http://`, `https://`, `socks5://`, `socks5h://`는 드라이버 HTTP 스택으로 전달됩니다.
- `vless://`는 첫 사용 시 프로세스 내 루프백 SOCKS5 브리지를 시작해 TCP 대상에 연결합니다. 전송은 RAW/TCP 또는 WebSocket(`ws`), 보안은 `none`, `tls`, `reality`입니다. REALITY는 `sni`와 `pbk`가 필수이고 `sid`는 선택 사항이며 `pqv`는 지원하지 않습니다. Vision(`xtls-rprx-vision` 또는 `xtls-rprx-vision-udp443`)은 RAW/TCP의 TLS 1.3 또는 REALITY에서만 작동하며 WebSocket이나 UDP는 지원하지 않습니다.
- 잘못되거나 지원되지 않는 값은 `proxy_misconfigured` 또는 `proxy_unsupported`로 fail-closed하며 게이트웨이가 조용히 직접 연결하지 않습니다.

## 상태와 관측성

| 엔드포인트 | 인증 | 의미 |
|---|---|---|
| `GET /health` | 없음 | 라이브니스. 항상 200을 반환하고 버전, 배포 역할, 활성 공급자 수를 보고합니다(집계 쿼리 실패 시 `-1`). |
| `GET /ready` | 없음 | 실제 데이터베이스 왕복. 데이터베이스를 사용할 수 없거나 바쁘면 `503`. 마스터 비밀 값 저하도 보고합니다. |
| `GET /metrics` | 루프백 또는 토큰 | Prometheus 텍스트 형식. |
| `GET /api/v1/public/config` | 없음 | 공개 기능 스위치. |

`/health`는 생존 확인용입니다. 준비 상태는 `GET /ready` 성공과 JSON의 `ready: true`를 함께 확인하세요. 사용량 기록기가 멈추면 HTTP 200이어도 `ready: false`일 수 있습니다.

컨테이너나 로드 밸런서 검사에는 레디니스를 넣으세요. 라이브니스는 공급자 수 쿼리가 실패해도 200을 반환하므로 데이터베이스가 잠깐 흔들릴 때 스스로 회복할 수 있는 프로세스를 재시작하지 않습니다.

## 콘솔에 저장되는 설정

런타임 설정은 데이터베이스에 저장되며 **시스템 설정**에서 편집합니다. 예: 등록 스위치, 사용자 이름 정책, `max_api_keys_per_user`, `models_public`, 프로토콜 변환, 결제 및 출금 스위치, 가격/카탈로그 동기화 주기, 신뢰할 프록시 CIDR. 메트릭 노출은 프로세스 수준 설정(`HERMES_ROUTER_METRICS_TOKEN`)이며 콘솔 설정이 아닙니다.

이 값들의 기준은 콘솔입니다. 환경 변수는 부트스트랩 및 프로세스 수준 설정입니다. 콘솔에서 설정을 바꾼 뒤 충돌하는 환경 변수를 함께 고정하고 환경 변수가 이기기를 기대하지 마세요. 프로세스 수준 값은 시작 시 읽고, 런타임 설정은 요청마다 읽습니다.

## 다음

- [클라이언트 연결](./clients.md) — 각 SDK의 베이스 URL과 헤더.
- [운영과 모니터링](./operate.md) — 백업, 마이그레이션, 모니터링 체크리스트.
