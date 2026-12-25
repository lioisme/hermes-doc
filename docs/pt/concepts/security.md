---
title: Credenciais e segurança
description: Sessões JWT, chaves de API por utilizador, credenciais upstream cifradas, papéis de administração, predicados de proprietário, verificação de callbacks de pagamento e a oferta de código-fonte AGPL.
---

# Credenciais e segurança

O gateway fica entre os chamadores e as chaves upstream. Por isso guarda dois tipos diferentes de segredos: as chaves que os chamadores usam e as chaves que ele usa upstream. São armazenados de forma diferente.

## Autenticação dos chamadores

| Mecanismo | Onde funciona | Detalhes |
|---|---|---|
| Token JWT de acesso | Consola, APIs de conta e inferência do gateway | Curto (15 minutos por omissão), assinado HS256, leva um `sid` que aponta a uma linha `user_sessions`. |
| Token de atualização | `/api/v1/auth/refresh` | 7 dias por omissão. O refresh roda o `jti` guardado; as sessões podem ser revogadas individualmente, por logout ou `revoke-all`. |
| Chave de API | `/v1/*`, `/v1beta/*` e rotas de usage/catalog do gateway (GatewayAuth) | Por utilizador; o proprietário pode revelar o valor completo mais tarde. Prefixo predefinido `sk`. |
| `x-api-key` | Toda a entrada do gateway | Estilo SDK Anthropic; mesma cadeia de autenticação. |
| `x-goog-api-key` | Toda a entrada do gateway | Estilo SDK Gemini; mesma cadeia de autenticação. |

As chaves de API não conseguem gerir chaves, carteiras ou recursos de administração. As chamadas de gestão requerem um JWT.

Qualquer gateway configurado pode receber tokens de sessão. Use apenas origens HTTPS de confiança da mesma implementação. Autorize as origens exatas da consola em `HERMES_ROUTER_CORS_ALLOWED_ORIGINS`, não no URL de regresso. Consulte a [configuração](../guide/configure.md) para os limites de VLESS e o alojamento separado.

Um JWT é validado contra o registo do utilizador, o indicador de ativo, `token_version` e a linha `user_sessions` indicada por `sid`. Uma linha de sessão revogada ou expirada rejeita o token imediatamente. Alterar uma palavra-passe, desativar um utilizador ou revogar sessões invalida os tokens de acesso existentes no pedido seguinte.

::: info As sessões são linhas
Cada início de sessão cria uma linha `user_sessions` (no máximo 100 por utilizador; as mais antigas são descartadas). Os tokens de acesso e refresh levam `sid`; o refresh roda o `jti` guardado. `POST /api/v1/auth/logout` revoga a sessão atual, enquanto `revoke-all` incrementa `token_version` e revoga todas as linhas. Tokens emitidos antes da atualização de sessões são rejeitados, pelo que os utilizadores iniciam sessão uma vez após atualizar.
:::

## Chaves de API por utilizador

- Formato: `{prefix}-` + 43 caracteres base64url (32 bytes aleatórios). O prefixo é a definição `api_key_prefix`, predefinição `sk` (1–8 minúsculas).
- A base de dados guarda um hash SHA-256 para pesquisa e uma cópia cifrada para revelação self-service.
- A chave completa é devolvida na criação e o proprietário pode revelá-la mais tarde; a lista mostra apenas `sk-xxxxxx…abcd`.
- Limite predefinido: 10 chaves ativas por utilizador (`max_api_keys_per_user`, máximo 100).
- As chaves não têm lista de modelos permitidos, lista de IPs permitidos, expiração ou quota por chave. Esses conceitos não estão implementados. Em vez disso, desative ou elimine a chave.

## Credenciais upstream

- Chaves de API, material OAuth e proxies de saída do provedor são cifrados com AES-256-GCM antes de armazenar. O proxy de saída é selado em `provider_instances.proxy_url_cipher` com o id da linha no AAD e devolvido apenas como `proxy_url_hint` mascarado; revelar o texto simples é um endpoint de administração dedicado e auditado. Proxies inválidos ou não suportados (incluindo formas `vless://`) falham fechados com `proxy_misconfigured` ou `proxy_unsupported` e nunca recorrem a ligação direta.
- O texto cifrado está ligado a um AAD específico do domínio, pelo que não pode ser reproduzido noutro domínio.
- A chave mestra vem de `HERMES_ROUTER_CHANNEL_SECRET` ou é gerada como `hermes-router.secret` no diretório de dados.
- A desencriptação acontece no invoker, no caminho de revelação de administração, nos caminhos de revelação/sonda da própria credencial do utilizador, nos handlers de validação/saldo de credenciais e nos fluxos OAuth upstream.
- Falhas de desencriptação de correio/OAuth no arranque são fail-closed e expostas por `/ready`; credenciais de provedor são desencriptadas por pedido. Uma base de dados com texto cifrado mas sem chave mestra não é silenciosamente "vazia".
- A chave mestra pode ser rodada com o endpoint admin rotate-secret; os domínios de texto cifrado são recifrados em conjunto.

## Papéis e autorização

| Papel | Âmbito |
|---|---|
| `super_admin` | API de administração; o administrador inicial também gere a rotação de segredos. |
| `finance_admin` | API de administração; pode aprovar uma emissão pedida por outro administrador. |
| `finance_operator` | API de administração; a guarda de rotas não a restringe mais hoje. |
| `none` | Utilizador comum; sem superfície de administração. |

A **primeira conta registada** torna-se `super_admin` e é marcada como administrador inicial. Não pode ser eliminada nem desativada a partir da consola. Criar um segundo administrador não está exposto através da API ou da consola; requer uma operação na base de dados pelo operador. A guarda de administração admite os três papéis sem restringir rotas por papel; `rotate-secret` está limitado ao administrador inicial e a aprovação de emissões recusa autoaprovação. Planeie isso antes de precisar de aprovação por duas pessoas em ajustes grandes da carteira.

As linhas pertencentes ao utilizador são lidas e escritas com um predicado de proprietário no SQL. O acesso entre proprietários devolve `404`, não `403`, para que a API não confirme que o objeto de outro utilizador existe.

## Segurança de pagamentos e webhooks

- Os callbacks de pagamento não são autenticados por conceção, mas são verificados por assinatura e restritos aos CIDRs de origem configurados.
- A verificação de assinatura acontece antes de qualquer escrita de pedido, carteira ou livro; os callbacks rejeitados continuam a ser registados no livro de tentativas.
- O montante notificado é comparado com o montante congelado do pedido; não é aceite como um novo preço.
- As repetições são idempotentes e registadas num livro-razão de tentativas de callback com um conjunto fechado de resultados.
- Os remetentes de correio, canais de pagamento e segredos de clientes OAuth são cifrados como as credenciais upstream.

## Transporte e exposição

- Coloque TLS à frente do gateway. O binário serve HTTP; use um proxy inverso ou uma rede privada.
- Defina `--trusted-proxy` com o CIDR do proxy; o loopback é de confiança por omissão.
- `/metrics` é apenas acessível por loopback, a menos que `HERMES_ROUTER_METRICS_TOKEN` esteja definido. Envie-o como `Authorization: Bearer …` ou `x-metrics-token`.
- Não exponha o diretório de dados. Contém a base de dados e ambos os ficheiros de chaves.
- Um processo por base de dados. O lease de ficheiro impede um segundo escritor, mas não o protege de copiar um ficheiro de base de dados em execução sem checkpoint.

## O que isto não é

- Sem armazenamento de chaves suportado por hardware. A chave mestra é um ficheiro, a menos que a injete a partir do seu próprio gestor de segredos.
- Sem quotas por chave, listas de IPs permitidos ou listas de modelos permitidos.
- Sem isolamento multi-inquilino além da propriedade ao nível da aplicação e dos papéis de administração.
- Sem destino de registos externo apenas de adição com qualidade de auditoria; a consola e a base de dados são o registo.

## Licença e nome

O Hermes Router está licenciado como **AGPL-3.0-only**. Os utilizadores de rede podem obter o código-fonte correspondente no repositório do projeto. O `NOTICE` regista os direitos de autor e as ligações ao código-fonte.

O Hermes Router é um projeto independente. **Não está associado, aprovado ou ligado ao Hermes Agent** nem a qualquer outro produto que use o nome “Hermes”. A partilha do nome é coincidência.

## Reportar uma vulnerabilidade

Não abra um issue público para uma suspeita de vulnerabilidade. Siga o `SECURITY.md` do repositório e contacte o mantenedor em privado. Inclua a versão, uma reprodução e o impacto; evite incluir segredos reais.

## Seguinte

- [Faturação e carteira](./billing.md) — os invariantes financeiros.
- [Operar e monitorizar](./../guide/operate.md) — cópias de segurança e rotação de chaves na prática.
