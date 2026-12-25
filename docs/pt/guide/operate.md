---
title: Operar e monitorizar
description: Endpoints de saúde e prontidão, métricas Prometheus, registos estruturados, cópia de segurança e restauro, migração de esquema offline e o modelo de operação de instância única.
---

# Operar e monitorizar

O Hermes Router foi concebido para ser operado como um pequeno servidor: um processo, um diretório de dados, um escritor da base de dados. Esta página é a lista de verificação.

## Saúde

| Endpoint | O que prova |
|---|---|
| `GET /health` | O processo está vivo e a servir. Devolve sempre 200; a consulta do número de provedores devolve `-1` quando a base de dados não está disponível. |
| `GET /ready` | Uma ida e volta real à base de dados. `503` quando a base de dados não está disponível ou está ocupada. Reporta também `master_secret_source`, `master_secret_degraded`, saltos de desencriptação de correio/OAuth e o número de provedores ativos. |
| `GET /metrics` | Formato de texto Prometheus. Loopback por omissão; o acesso remoto requer um token. |

Use `/health` apenas para verificar se o processo está ativo. Para aceitar tráfego, exija sucesso em `GET /ready` e `ready: true` no JSON. Se o processo de escrita de utilização parar, pode receber HTTP 200 com `ready: false`.

```bash
curl -fsS http://127.0.0.1:2017/ready
curl -fsS http://127.0.0.1:2017/metrics
```

Se `/ready` reportar `master_secret_degraded: true`, pare e corrija a chave mestra antes de servir tráfego. As credenciais upstream cifradas com a chave em falta não podem ser desencriptadas.

## Registos

- Cada resposta inclui `x-request-id`; use-o para correlacionar linhas de utilização e registos de administração. Os registos gerais de pedidos não o incluem necessariamente.
- `HERMES_ROUTER_LOG_FORMAT=json` emite linhas JSON.
- `HERMES_ROUTER_LOG_MODE` seleciona `stdout`, `file` ou `both` (padrão `both` quando `HERMES_ROUTER_LOG_DIR` está definido). `HERMES_ROUTER_LOG_RETAIN_DAYS` (padrão 14, intervalo 1–90) remove ficheiros expirados no arranque.
- `RUST_LOG=info` é o filtro predefinido. Aumente-o apenas para uma investigação delimitada; os registos de depuração podem incluir metadados de pedidos.

Os registos não são um registo de faturação. Os factos das chamadas e os extratos da carteira são.

## Cópias de segurança

Há duas formas corretas de fazer uma cópia de segurança e uma incorreta.

### 1. Cópia de segurança da aplicação (instância em execução)

`POST /api/v1/admin/backup` com um JWT de administrador devolve um snapshot SQLite consistente. Faz checkpoint do WAL e compacta para um novo ficheiro. É a forma mais fácil de obter uma cópia da base de dados sem parar o serviço.

**Não** inclui `hermes-router.secret` nem `hermes-router.jwt-secret`.

### 2. Cópia completa do diretório de dados (recomendada antes de atualizações)

```bash
# stop the service first
cp -a /data /data.bak-$(date +%F)
```

Isto inclui a base de dados e os dois ficheiros de chaves. Guarde a cópia de segurança num local que não seja o volume de dados.

### 3. Incorreto: copiar apenas o ficheiro da base de dados de um volume em execução

Uma cópia direta de ficheiros sem checkpoint pode perder páginas do WAL, e uma base de dados sem a chave mestra não consegue desencriptar credenciais. Evite-o.

## Restauro

`POST /api/v1/admin/restore` aceita um fluxo de bytes SQLite (máximo de 512 MB) e valida:

- a assinatura mágica SQLite e `integrity_check`
- a geração do esquema exatamente igual à do binário em execução
- a presença de `users`, `channels` e `call_logs`

Escreve um marcador de restauro pendente e devolve `pending_restart`; o arranque seguinte do processo assume atomicamente, mantendo a base de dados anterior como um ficheiro `.bak-*`.

O restauro só aceita uma cópia de segurança do Hermes da mesma geração de esquema. Não é um caminho de importação de NewAPI/one-api.

## Migração de esquema offline

```bash
# stop the service
./hermes-router migrate --db /data/hermes-router.db
```

- Uma base em falta é criada a partir da linha de base (geração 38).
- Gerações existentes 35–37 sobem pela cadeia 35→36→37→38 numa transação; qualquer outra geração é rejeitada e falha fechado.
- `--dry-run` corre a cadeia e faz rollback; `--status` reporta a geração atual sem escrever.

Não há migração automática em tempo de execução. Iniciar um binário contra uma geração mais antiga falha de forma segura.

## Modelo de instância única

- O WAL do SQLite tem um escritor. Um lease `{db}.lock` é obtido antes dos caminhos de escrita.
- Um segundo processo apontado para a mesma base de dados falha rapidamente. Não execute um gateway e um script de manutenção contra o mesmo ficheiro ao mesmo tempo.
- Os exemplos Kubernetes usam `replicas: 1` e um volume `ReadWriteOnce` por esta razão.
- A operação multi-nó não é suportada. Não coloque duas réplicas atrás de um balanceador de carga.

## Lista de verificação de monitorização

| Sinal | Porquê |
|---|---|
| Estado de `/ready` | Acessibilidade da base de dados e saúde da chave mestra. |
| `provider_instances_active_total` | Zero significa que nenhum upstream está configurado ou que todos os provedores estão inativos. |
| Taxa de erros de inferência por classe de falha | Distinguir erros do cliente de falhas de credenciais, capacidade e upstream. |
| Saúde das credenciais | As credenciais em arrefecimento/desativadas reduzem a capacidade antes de os utilizadores notarem. |
| Integridade / reconciliação da carteira | Um desvio é um incidente financeiro, não um aviso de painel. |
| Utilização de disco | Crescimento do SQLite mais cópias de segurança; o volume não é uma cache. |
| RSS e CPU | Compare com a sua própria linha de base; os orçamentos publicados são portas, não promessas. |

O projeto publica métodos de medição e orçamentos em `docs/OPERATIONS.md`. Não trate um número sintético como uma garantia de capacidade para o seu hardware e mistura de upstreams.

## Lista de verificação de atualização

1. Leia o registo de alterações e a geração do esquema.
2. Pare o serviço.
3. Copie o diretório de dados completo.
4. Execute `hermes-router migrate --db …`.
5. Inicie o novo binário.
6. Verifique `/ready` e um pedido canário com uma chave real.
7. Mantenha o binário antigo e a cópia de segurança até o canário estar estável.

## Seguinte

- [Configuração](./configure.md) — flags e variáveis de ambiente.
- [Faturação e carteira](./../concepts/billing.md) — reconciliação e conservação.
