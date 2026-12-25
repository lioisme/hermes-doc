---
title: 설치
description: Docker, 8개 대상의 릴리스 바이너리, Android Magisk 모듈, 소스 빌드. 업그레이드, 백업, systemd 관련 참고 사항을 포함합니다.
---

# 설치

호스트에 맞는 배포 형태를 고르세요. 모두 같은 바이너리를 실행하고 같은 데이터 디렉터리 구조를 만듭니다.

## Docker (권장)

```bash
docker volume create hermes-router-data
docker run --rm -v hermes-router-data:/data ghcr.io/lioisme/hermes-router:latest migrate
docker run -d --name hermes-router \
  -p 127.0.0.1:2017:2017 -v hermes-router-data:/data \
  ghcr.io/lioisme/hermes-router:latest
```

- 멀티 아키텍처: `linux/amd64` 및 `linux/arm64`.
- 환경 변수가 필요 없습니다. 마스터 키와 JWT 키는 볼륨 안에서 자동 생성됩니다. 데이터베이스는 위 `migrate` 명령으로 한 번 생성해야 합니다(서버는 런타임에 생성하거나 마이그레이션하지 않습니다).
- 게시된 이미지는 `scratch` 베이스에 미리 빌드한 바이너리를 얹어 조립합니다. 저장소의 `Dockerfile`은 소스 빌드와 CI용이며 프로덕션에 필요하지 않습니다.
- 상태 확인: `GET /ready`. `scratch` 릴리스 이미지에는 셸이 없으므로 오케스트레이터에서 프로브를 설정하세요. 소스 빌드용 `Dockerfile`에는 30초 시작 유예가 있습니다.

데이터베이스 경로나 바인드 주소를 덮어써야 한다면 플래그나 환경 변수를 추가하세요. [설정](./configure.md)을 참고합니다.

## 릴리스 바이너리

플랫폼용 아카이브를 [Releases](https://github.com/lioisme/hermes-router/releases)에서 내려받으세요. 여덟 개 대상이 게시됩니다:

| OS | 아키텍처 | 참고 |
|---|---|---|
| Linux | amd64, arm64 | 정적 musl 바이너리 |
| macOS | amd64, arm64 | — |
| Windows | amd64, arm64 | — |
| Android | amd64, arm64 | 아카이브에 `libc++_shared.so` 포함 |

```bash
tar xzf hermes-router-server-linux-amd64.tar.gz
cd hermes-router-server-linux-amd64
./hermes-router migrate
./hermes-router --port 2017
```

Android에서는 공유 C++ 런타임이 라이브러리 경로에 있어야 합니다:

```bash
cd hermes-router-server-android-arm64
LD_LIBRARY_PATH=. ./hermes-router migrate
LD_LIBRARY_PATH=. ./hermes-router --port 2017
```

## Magisk 모듈 (Android)

1. Magisk 앱에서 `hermes-router-magisk-arm64-v8a.zip`(또는 `x86_64`)을 플래시합니다.
2. 재부팅합니다. 게이트웨이가 부팅 시 시작됩니다.
3. 로그: `/data/adb/hermes-router/server.log`.
4. 선택 설정: `/data/adb/hermes-router/config.env`. 첫 부팅 시 작동하는 기본값으로 생성됩니다.
5. 부팅 후 `/data/adb/modules/hermes-router/verify.sh`를 실행해 `/ready`를 확인하고 로그 끝부분을 출력합니다.

모듈은 Magisk `25000` 이상이 필요하며 설치 시 ABI 불일치를 거부합니다. 업그레이드는 오프라인 스키마 마이그레이션을 먼저 실행하고, 통과하지 못하면 fail-closed로 중단합니다.

## 소스에서 빌드

네 저장소가 형제 디렉터리에 있어야 합니다: `hermes-router`, `hermes-core`, `hermes-driver`, 콘솔 `hermes-web`. 페어 저장소의 리비전은 `.github/hermes-core-revision`, `.github/hermes-driver-revision`, `.github/hermes-web-revision`에 고정되어 있습니다.

```bash
git clone https://github.com/lioisme/hermes-router.git hermes-router
git clone https://github.com/lioisme/hermes-core.git hermes-core
git clone https://github.com/lioisme/hermes-driver.git hermes-driver
git clone https://github.com/lioisme/hermes-web.git hermes-web
cd hermes-router
git -C ../hermes-core checkout --detach "$(tr -d '\r\n' < .github/hermes-core-revision)"
git -C ../hermes-driver checkout --detach "$(tr -d '\r\n' < .github/hermes-driver-revision)"
git -C ../hermes-web checkout --detach "$(tr -d '\r\n' < .github/hermes-web-revision)"
(cd ../hermes-web && npm ci && npm run build)
node scripts/webui_sync.mjs --from ../hermes-web/dist
cargo build --release -p hermes-router-server
# binary: target/release/hermes-router
```

::: warning 프런트엔드를 먼저 빌드하세요
`webui/dist`는 `rust-embed`의 컴파일 시점 입력이며, 빌드된 `hermes-web`에서 `scripts/webui_sync.mjs`가 생성합니다 — 직접 편집하지 마세요. 콘솔 소스를 바꾼 뒤에는 `hermes-web`을 다시 빌드하고 동기화 스크립트를 다시 실행한 다음 게이트웨이를 재컴파일해야 합니다.
:::

워크스페이스는 Rust `1.96.0`(`rust-toolchain.toml`에 고정)과 콘솔용 Node.js `>= 22`를 사용합니다.

## systemd에서 실행 (예시)

서비스를 처음 시작하기 전에 서비스 계정으로 데이터베이스를 만드세요.

```bash
sudo -u hermes /opt/hermes-router/hermes-router migrate --db /var/lib/hermes-router/hermes-router.db
```

```ini
[Unit]
Description=Hermes Router
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=hermes
Group=hermes
WorkingDirectory=/var/lib/hermes-router
ExecStart=/opt/hermes-router/hermes-router --db /var/lib/hermes-router/hermes-router.db --bind 127.0.0.1 --port 2017
Restart=on-failure
RestartSec=2
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=strict
ReadWritePaths=/var/lib/hermes-router

[Install]
WantedBy=multi-user.target
```

이 유닛은 예시이며 배포되는 산출물이 아닙니다. 서비스 사용자가 데이터 디렉터리에 쓸 수 있게 유지하고, 같은 데이터베이스에 두 프로세스를 실행하지 마세요.

## 업그레이드

1. 이전 프로세스를 중지합니다. 실행 중인 서버가 데이터베이스 임대를 잡고 있으며 마이그레이션은 오프라인입니다.
2. 데이터베이스만이 아니라 **데이터 디렉터리 전체**를 백업합니다:
   ```bash
   cp -a /data /data.bak-$(date +%F)
   ```
   디렉터리에는 `hermes-router.db`, `hermes-router.secret`, `hermes-router.jwt-secret`이 들어 있습니다. 마스터 키가 없는 데이터베이스 사본은 업스트림 자격 증명을 복호화할 수 없습니다.
3. 기존 데이터베이스에 마이그레이션을 실행합니다:
   ```bash
   ./hermes-router migrate --db /data/hermes-router.db
   ```
   빈 데이터베이스는 베이스라인에서 생성됩니다(세대 38). 기존 35–37 세대는 한 트랜잭션에서 35→36→37→38 체인을 진행합니다. 다른 세대는 거부되고 fail-closed합니다. `--dry-run` / `--status`로 쓰기 없이 확인합니다.
4. 새 바이너리를 시작하고 `GET /ready`를 확인합니다.

Magisk 모듈과 릴리스 절차도 같은 순서를 따릅니다. 런타임 자동 마이그레이션은 없습니다.

## 리버스 프록시 참고 사항

- `--public-base-url`을 외부 오리진으로 설정해 생성 링크와 OAuth 콜백이 올바른 호스트를 사용하게 합니다.
- 프록시 CIDR을 `--trusted-proxy` 또는 `HERMES_ROUTER_TRUSTED_PROXIES` 변수에 넣습니다. 루프백은 항상 신뢰합니다.
- 스트리밍 라우트에서는 응답 버퍼링을 끕니다. Nginx라면 게이트웨이 location에 `proxy_buffering off;`만으로 충분합니다.
- `/metrics`는 `HERMES_ROUTER_METRICS_TOKEN`이 설정되어 Bearer 토큰이나 `x-metrics-token` 헤더로 전송될 때만 루프백 외부에 열립니다.

## 다음

- [설정](./configure.md) — 모든 플래그와 비밀이 아닌 환경 변수.
- [운영과 모니터링](./operate.md) — 상태, 백업, 마이그레이션.
