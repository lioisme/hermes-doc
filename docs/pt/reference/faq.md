---
title: Perguntas frequentes
description: Primeira versão pública, prontidão para produção, escalabilidade, cópias de segurança, migração de chaves, administradores, subscrições e reporte de falhas de segurança.
---

# FAQ

## O Hermes Router está pronto para produção?

É a **primeira versão pública 0.0.3**, não um 1.0. O caminho principal dos pedidos, o livro-razão da carteira e a consola estão implementados e testados, mas o projeto não reivindica estar completo. Leia [Estado, com honestidade](./../guide/what-is-hermes-router.md#estado-com-honestidade) e as lacunas conhecidas em [Encaminhamento](./../concepts/routing.md#lacunas-conhecidas) antes de lhe confiar cargas de trabalho críticas.

## É necessário Docker?

Não. O Docker é a instalação recomendada, mas são publicados oito alvos de lançamento (Linux, macOS, Windows, Android × amd64/arm64), além de um módulo Magisk para Android. As compilações para Linux são binários musl estáticos.

## Posso executar várias réplicas?

Não. Uma base de dados SQLite tem um escritor, e o processo obtém um lease de ficheiro. É suportada uma instância. A operação multi-nó não está implementada; o exemplo Kubernetes usa deliberadamente `replicas: 1` e um volume `ReadWriteOnce`.

## Como faço uma cópia de segurança?

Faça uma cópia de segurança do **diretório de dados completo**: a base de dados, `hermes-router.secret` e `hermes-router.jwt-secret`. O endpoint de cópia de segurança da aplicação devolve um snapshot consistente da base de dados, mas não inclui os ficheiros de chaves. Uma base de dados sem a chave mestra não consegue desencriptar credenciais upstream.

## Posso importar chaves de API existentes?

Não. As chaves de API são guardadas como hashes e cópias cifradas e não existe um endpoint de importação. As chaves antigas têm de ser reemitidas e os clientes atualizados. Este é o maior custo operacional de uma migração; planeie uma janela de rotação.

## Posso importar utilizadores e as suas palavras-passe?

Pode criar utilizadores através da API de administração, mas os hashes de palavras-passe não podem ser importados. Defina palavras-passe temporárias e deixe os utilizadores redefini-las, ou crie as contas e complete um fluxo de reposição de palavra-passe.

<a id="can-i-have-more-than-one-administrator"></a>

## Posso ter mais do que um administrador?
A primeira conta registada é o `super_admin` inicial. Não existe uma API ou fluxo na consola para conceder direitos de administrador a outro utilizador; requer uma atualização da base de dados pelo operador. Isto também afeta os ajustes grandes de carteira: um único ajuste de **1000 USD ou mais** devolve `202` e precisa de um segundo administrador financeiro para aprovar.

## Suporta subscrições ou planos?

Não. O domínio de subscrições/produtos está retirado. Use a carteira, os códigos de resgate e os cartões de quota. Ao migrar um gateway baseado em subscrições, converta o direito restante em saldo da carteira ou em códigos; não espere um mapeamento de plano 1:1.

## As chaves de API têm quotas, listas de modelos permitidos ou expiração?

Não. Uma chave pode ser ativada, desativada ou eliminada. Os limites de despesa residem na carteira do utilizador; a visibilidade dos modelos é global (`models_public`); não existe quota por chave, lista de modelos permitidos, lista de IP permitidos ou expiração.

## Suporta streaming?

Sim. Os pedidos no mesmo protocolo passam em streaming sem recodificação. O failover não acontece após o primeiro byte, pelo que uma falha a meio do stream é apresentada como um erro terminal no dialeto de entrada em vez de uma mudança silenciosa.

## Funciona com o Claude Code, o Cursor e o Cline?

Sim. O Claude Code usa a entrada Anthropic Messages; o Cursor e o Cline usam o URL base compatível com OpenAI. Consulte [Ligar um cliente](./../guide/clients.md).

## Os preços e a utilização são congelados por pedido?

Sim. É capturado um snapshot de preços no início do pedido. Uma alteração posterior de preços não reescreve o histórico. A utilização é medida a partir da resposta upstream; se o upstream omitir a utilização, a conclusão é estimada e a linha é sinalizada.

## O gateway comunica com o exterior?

Não. Não há telemetria, nem analítica de terceiros no site, nem plano de controlo alojado. A consola é local. As chamadas externas limitam-se aos provedores upstream e às integrações que configurar (catálogo/preços, login OAuth, pagamentos, correio), mais um pedido fixo à API do GitHub usado pelo crachá de estrelas do repositório na consola.

## Como migro a partir do NewAPI ou do Sub2API?

Comece pelas tabelas de mapeamento e pelo importador de simulação:

- [Migrar a partir do NewAPI](./../migrate/newapi.md)
- [Migrar a partir do Sub2API](./../migrate/sub2api.md)
- [Migrar a partir do one-api](./../migrate/one-api.md)

## Onde reporto um problema de segurança?

Siga o `SECURITY.md` no repositório e contacte o responsável pela manutenção em privado. Não abra um issue público com um segredo ativo ou uma vulnerabilidade não reportada.

## Porque se chama Hermes?

Encaminha mensagens entre chamadores e provedores, daí o caduceu. O nome é coincidente: o Hermes Router **não está afiliado ao Hermes Agent** nem a qualquer outro produto que use o nome “Hermes”. Consulte [Licença e nome](./../legal.md#name).
