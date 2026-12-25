---
title: Instalação
description: Docker, binários de lançamento para oito alvos, o módulo Magisk para Android e compilação a partir do código-fonte. Inclui notas de atualização, cópia de segurança e systemd.
---

# Instalação

Escolha a forma de implementação que corresponde ao anfitrião. Todas executam o mesmo binário e criam a mesma estrutura de diretório de dados.

## Docker (recomendado)

```bash
docker volume create hermes-router-data
docker run --rm -v hermes-router-data:/data ghcr.io/lioisme/hermes-router:latest migrate
docker run -d --name hermes-router \
  -p 127.0.0.1:2017:2017 -v hermes-router-data:/data \
  ghcr.io/lioisme/hermes-router:latest
```

- Multi-arquitetura: `linux/amd64` e `linux/arm64`.
- Não são necessárias variáveis de ambiente. A chave mestra e a chave JWT são geradas dentro do volume; a base de dados é criada uma vez pelo comando `migrate` acima (o servidor nunca a cria nem migra em tempo de execução).
- A imagem publicada é montada a partir de um binário pré-compilado sobre uma base `scratch`. O `Dockerfile` do repositório destina-se a compilações a partir do código-fonte e à CI, não sendo necessário em produção.
- Verificação de saúde: `GET /ready`. A imagem de lançamento `scratch` não tem shell, pelo que o probe deve ser configurado no orquestrador; o `Dockerfile` de compilação a partir do código inclui um período de arranque de 30 s.

Se precisar de substituir o caminho da base de dados ou o endereço de escuta, adicione flags ou variáveis de ambiente; consulte [Configuração](./configure.md).

## Binários de lançamento

Descarregue o arquivo para a sua plataforma em [Releases](https://github.com/lioisme/hermes-router/releases). São publicados oito alvos:

| SO | Arquiteturas | Notas |
|---|---|---|
| Linux | amd64, arm64 | Binários musl estáticos |
| macOS | amd64, arm64 | — |
| Windows | amd64, arm64 | — |
| Android | amd64, arm64 | O arquivo inclui `libc++_shared.so` |

```bash
tar xzf hermes-router-server-linux-amd64.tar.gz
cd hermes-router-server-linux-amd64
./hermes-router migrate
./hermes-router --port 2017
```

No Android, o runtime C++ partilhado tem de estar no caminho das bibliotecas:

```bash
cd hermes-router-server-android-arm64
LD_LIBRARY_PATH=. ./hermes-router migrate
LD_LIBRARY_PATH=. ./hermes-router --port 2017
```

## Módulo Magisk (Android)

1. Instale `hermes-router-magisk-arm64-v8a.zip` (ou `x86_64`) na aplicação Magisk.
2. Reinicie. O gateway arranca no arranque do sistema.
3. Registos: `/data/adb/hermes-router/server.log`.
4. Definições opcionais: `/data/adb/hermes-router/config.env`, criado no primeiro arranque com valores predefinidos funcionais.
5. Após o arranque, execute `/data/adb/modules/hermes-router/verify.sh` para verificar `/ready` e imprimir o final do registo.

O módulo requer Magisk `25000` ou mais recente e recusa uma incompatibilidade de ABI no momento da instalação. As atualizações executam primeiro a migração de esquema offline e falham de forma segura se esta não passar.

## Compilar a partir do código-fonte

Quatro repositórios têm de estar lado a lado: `hermes-router`, `hermes-core`, `hermes-driver` e a consola `hermes-web`. As revisões dos repositórios pareados estão fixadas em `.github/hermes-core-revision`, `.github/hermes-driver-revision` e `.github/hermes-web-revision`.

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

::: warning Compile primeiro o frontend
`webui/dist` é uma entrada de compilação para `rust-embed`, gerada por `scripts/webui_sync.mjs` a partir da árvore `hermes-web` compilada — nunca a edite à mão. Depois de alterar o código da consola, reconstrua `hermes-web`, volte a executar o script de sincronização e recompile o gateway.
:::

O workspace usa Rust `1.96.0` (fixado por `rust-toolchain.toml`) e Node.js `>= 22` para a consola.

## Executar sob systemd (exemplo)

Antes do primeiro arranque, crie a base de dados como utilizador do serviço:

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

Esta unidade é um exemplo, não um artefacto distribuído. Mantenha o diretório de dados gravável pelo utilizador do serviço e não execute dois processos contra a mesma base de dados.

## Atualização

1. Pare o processo antigo. O servidor em execução detém um lease da base de dados; as migrações são offline.
2. Faça uma cópia de segurança do diretório de dados **completo**, não apenas da base de dados:
   ```bash
   cp -a /data /data.bak-$(date +%F)
   ```
   O diretório contém `hermes-router.db`, `hermes-router.secret` e `hermes-router.jwt-secret`. Uma cópia da base de dados sem a chave mestra não consegue desencriptar as credenciais upstream.
3. Execute a migração contra a base de dados existente:
   ```bash
   ./hermes-router migrate --db /data/hermes-router.db
   ```
   Uma base em falta é criada a partir da linha de base (geração 38). Gerações existentes 35–37 sobem pela cadeia 35→36→37→38 numa transação; qualquer outra geração é rejeitada e o comando falha fechado. Use `--dry-run` ou `--status` para inspecionar sem escrever.
4. Inicie o novo binário e verifique `GET /ready`.

O módulo Magisk e o processo de lançamento aplicam a mesma ordem. Não há migração automática em tempo de execução.

## Notas sobre proxy inverso

- Defina `--public-base-url` com a origem externa para que as ligações geradas e os callbacks OAuth usem o anfitrião correto.
- Coloque o CIDR do proxy em `--trusted-proxy` ou na variável `HERMES_ROUTER_TRUSTED_PROXIES`; o loopback é sempre de confiança.
- Desative o buffering de respostas para rotas de streaming. Com o Nginx, basta `proxy_buffering off;` na localização do gateway.
- `/metrics` é apenas acessível por loopback, a menos que `HERMES_ROUTER_METRICS_TOKEN` esteja definido e seja enviado como token Bearer ou no cabeçalho `x-metrics-token`.

## Seguinte

- [Configuração](./configure.md) — todas as flags e variáveis de ambiente não secretas.
- [Operar e monitorizar](./operate.md) — saúde, cópias de segurança e migração.
