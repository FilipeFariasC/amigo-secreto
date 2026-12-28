# Amigo Secreto

[English](README.en.md)

O **Amigo Secreto** é um organizador privado de sorteio de presentes no estilo Secret Santa. Crie um evento, convide o grupo com links de uso único, defina o prazo para aceitar e sortee os nomes somente quando o organizador decidir. Cada participante vê apenas o próprio amigo secreto — por padrão, nem o organizador vê o mapa completo.

A interface está em português brasileiro. A documentação técnica em `docs/` está em inglês.

## Recursos

- Login com Google (OIDC Authorization Code + PKCE) e sessões no servidor. A estrutura de identidade é neutra em relação ao provedor (`auth_identities`), pronta para futuros logins sociais e PIN de uso único por e-mail — apenas Google e login de desenvolvimento estão implementados.
- Identidade visual **editorial calm** com o logotipo em pixel art fornecido pelo projeto, fonte Atkinson Hyperlegible Next auto-hospedada, papel claro, tinta e uma única ação em vermelhão; página inicial pública `/` com cache HTTP curto, páginas públicas `/privacy` e `/terms` e o restante da aplicação privado após login.
- Vários eventos por organizador.
- Links de convite únicos, com hash no banco e uso único, ou um link aberto reutilizável por várias pessoas até o prazo. É necessário entrar com o Google antes de usar o link; visitas não autenticadas são redirecionadas para o login e voltam à confirmação.
- Compartilhamento de convites ativos pelo WhatsApp: o organizador abre o WhatsApp com uma mensagem pronta (título e prazo do evento, nome de quem organiza e o link). A ação acontece no navegador, sem envio pelo servidor e sem coletar números de telefone.
- Prazo de aceitação por evento. Com pelo menos quatro participantes, o organizador pode sortear antes do prazo; o sorteio encerra os convites pendentes então existentes.
- Faixa de presente opcional em reais (BRL) definida pelo organizador, bloqueada após o sorteio, e pistas (listas de desejos) por participante: a sua fica sempre visível para você, e o organizador escolhe se o grupo pode ver as dos outros.
- Mínimo de quatro participantes (contando o organizador) para sortear; remoções e saídas não são bloqueadas pelo mínimo.
- Sorteio atômico e idempotente: atribuições um a um, sem tirar a si mesmo, com um único ciclo. O resultado fica visível na página do evento assim que os nomes são sorteados.
- Confirmação do sorteio: o organizador pode refazer ou reparar os nomes depois de mudanças de participantes e só ao confirmar o evento é bloqueado e os e-mails do resultado são liberados. Depois da confirmação, só as pistas e o cancelamento continuam editáveis.
- Enquanto o sorteio está pendente de confirmação, o organizador ainda pode criar convites individuais; eles expiram na data do evento e a entrada de alguém deixa o sorteio pendente de refazer ou reparar.
- Revelação em envelope selado: o nome do amigo secreto e a pista mais recente só aparecem após abrir o envelope, com respeito a `prefers-reduced-motion`.
- Depois da confirmação do sorteio, cada participante recebe por e-mail (via FMail RPC, HTML com a identidade visual) apenas o nome de quem vai presentear; o organizador acompanha o envio e pode verificar/reenviar pendências após confirmação.
- Escolha visual “Quem começa a presentear?”: sorteia localmente a primeira pessoa entre os participantes, sem salvar no banco.
- Atribuições privadas. O mapa para o organizador é opcional, definido antes do sorteio e bloqueado depois dele.
- O organizador pode cancelar o evento: o conteúdo fica somente para leitura, os convites ativos param de funcionar e o painel filtra os eventos por situação (ativos, cancelados, passados) e por papel (organizador ou participante).
- O organizador informa data/hora local e um fuso IANA; o servidor converte para UTC e cada participante vê no próprio fuso.
- O organizador pode reagendar o evento enquanto ele estiver recebendo participantes: data, prazo de aceitação e fuso horário. Os convites pendentes passam a expirar no novo prazo (inclusive links já expirados por tempo, que voltam a valer); aceitos e revogados não mudam. Nenhum e-mail é enviado.
- E-mail de convite opcional via Worker de e-mail por ambiente; se falhar ou o envio estiver desativado, o link ainda é entregue ao organizador.
- 90 dias após o evento, os dados saem da visão do app e são arquivados no R2 com SSE-C (AES-256). Após mais 90 dias, o objeto e os registros são excluídos.

## Stack

| Camada   | Escolha                                                                 |
| -------- | ----------------------------------------------------------------------- |
| Frontend | Vue 3 + TypeScript + Vite (`src/`)                                      |
| API      | Cloudflare Worker com assets estáticos (`worker/`)                      |
| Banco    | Cloudflare D1 (`migrations/`)                                           |
| Arquivo  | Cloudflare R2 com SSE-C AES-256                                         |
| Auth     | Google OIDC, cookie de sessão opaco com hash no D1                      |
| E-mail   | Service binding para o Worker de e-mail de cada ambiente                |
| Marca    | Tokens CSS, Fraunces auto-hospedada e SVGs estáticos em `public/brand/` |
| Testes   | Vitest: testes puros + integração no runtime Workers                    |

## Desenvolvimento local

Pré-requisitos: Node.js >= 22.19 (exigido pelo Wrangler) e npm.

```bash
npm ci
cp wrangler.jsonc.example wrangler.jsonc
cp .dev.vars.example .dev.vars
npm run db:migrate:local
npm run build
npm run dev:worker               # http://localhost:8787 (SPA + API)
```

Para HMR no frontend, use dois terminais:

```bash
npm run dev:worker   # API na porta 8787
npm run dev          # Vite na porta 5173, /api proxyado para 8787
```

O login de desenvolvimento fica habilitado com `ALLOW_DEV_LOGIN=true` fora de produção. A página de login mostra um formulário de usuário de teste; credenciais do Google não são necessárias.

O `npm run dev:worker` também inicia um stub local do FMail (`dev/fmail-stub`, usado somente em `env.development`). Com `EMAIL_FROM` não vazio no `.dev.vars`, os e-mails de convite são capturados em memória (nada é enviado) e ficam disponíveis em `http://localhost:8787/api/dev/email-previews`; a URL de cada captura também aparece no terminal. Deixe `EMAIL_FROM` vazio para testar o estado sem e-mail (somente link). O stub e a rota de preview não são implantados em staging/produção.

### Login real com Google (opcional)

1. Crie um cliente OAuth (aplicação Web).
2. Cadastre `http://localhost:8787/api/auth/google/callback` como URI de redirecionamento autorizada.
3. Coloque `GOOGLE_CLIENT_ID` e `GOOGLE_CLIENT_SECRET` em `.dev.vars`.
4. Mantenha `APP_ORIGIN=http://localhost:8787` para que a origem do callback coincida.

## Comandos

| Comando                                        | Finalidade                                                    |
| ---------------------------------------------- | ------------------------------------------------------------- |
| `npm run dev`                                  | Servidor Vite (:5173)                                         |
| `npm run dev:worker`                           | Wrangler local (:8787) com SPA, API e stub de e-mail          |
| `npm run build`                                | Gera o SPA em `dist/`                                         |
| `npm run typecheck`                            | vue-tsc + tsc (app, worker, testes)                           |
| `npm run lint`                                 | ESLint                                                        |
| `npm run format` / `format:check`              | Prettier                                                      |
| `npm run test:unit`                            | Testes de domínio (sorteio, fusos, tokens, regras, segurança) |
| `npm run test:worker`                          | Testes de integração com D1/R2 locais                         |
| `npm run check`                                | Formatação + lint + tipos + testes + build                    |
| `npm run db:migrate:local`                     | Aplica migrações no D1 local                                  |
| `npm run deploy:staging` / `deploy:production` | Build + deploy (substitua os placeholders)                    |
| Pipeline GitLab                                | `staging` deploya staging; `main` deploya produção manual     |

Todos os testes rodam offline. O fluxo real do Google é verificado em staging.

## API

O SPA usa uma API JSON na mesma origem. A sessão é um cookie `HttpOnly` `SameSite=Lax`; mutações exigem `Origin` confiável e `Content-Type: application/json`. Contrato completo: [docs/api.md](docs/api.md).

As mensagens de erro da API permanecem em inglês; a interface traduz apenas o texto do cliente.

## Implantação

| Ambiente | Endereço                                         | Acesso                                                               |
| -------- | ------------------------------------------------ | -------------------------------------------------------------------- |
| Produção | `https://amigosecreto.filipefariasc.dev`         | Público para convidados; sem Cloudflare Access                       |
| Staging  | `https://amigosecreto-staging.filipefariasc.dev` | Cloudflare Access (login Google + allowlist) e verificação no Worker |
| Local    | `http://localhost:8787`                          | Login de desenvolvimento local                                       |

1. Crie os projetos Google Cloud `amigo-secreto-staging` (consent screen em teste) e `amigo-secreto-production` (publicado), com clientes OAuth separados e URIs de redirecionamento exatas.
2. Crie os bancos D1 e buckets R2 de staging e produção e substitua os IDs e nomes em `wrangler.jsonc`, incluindo os nomes dos Workers de e-mail (`fmail-staging`/`fmail-production`).
3. Na staging, configure o Cloudflare Access com Google e allowlist, substitua o placeholder `ACCESS_AUD` e mantenha `ACCESS_REQUIRED=true`; a produção fica pública (`ACCESS_REQUIRED=false`).
4. Armazene segredos com `wrangler secret put`: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `ARCHIVE_SSEC_KEY` (64 caracteres hexadecimais).
5. Envie para `staging` (o pipeline aplica as migrações e faz o deploy), faça o smoke test e só então rode o job manual de produção em `main`.

`workers_dev` e `preview_urls` ficam desabilitados; apenas os domínios customizados respondem. A sessão do app na staging expira em 6 horas (`SESSION_TTL_HOURS=6`), acompanhando a sessão do Access.

Guias detalhados: [docs/deploy/README.md](docs/deploy/README.md) · [GitLab CI/CD](docs/deploy/gitlab-ci.md) · [Google OAuth](docs/deploy/google-oauth.md) · [Cloudflare Access](docs/deploy/cloudflare-access.md) · [Infraestrutura](docs/deploy/infrastructure.md) · [Runbook](docs/deploy/runbook.md) · [Checklists](docs/deploy/checklists.md) · [Operações](docs/operations.md).

## Documentação

- [Arquitetura e invariantes](docs/architecture.md)
- [Identidade visual](docs/brand.md)
- [Especificação de marca estruturada](brand/README.md) (provisória; tokens, ativos, voz e inspiração)
- [Autenticação e extensão de provedores](docs/auth.md)
- [API HTTP](docs/api.md)
- [Operações e implantação](docs/operations.md)
- [Guia de implantação](docs/deploy/README.md)
- [Privacidade e retenção](docs/privacy.md)
- ADRs: [Worker único](docs/adr/0001-unified-worker-static-assets.md) · [OIDC](docs/adr/0002-google-oidc-sessions.md) · [convites e sorteio](docs/adr/0003-invitations-and-draw.md) · [arquivamento SSE-C](docs/adr/0004-retention-sse-c.md) · [Cloudflare Access na staging](docs/adr/0005-cloudflare-access-staging.md) · [autenticação neutra de provedor](docs/adr/0006-provider-neutral-auth.md) · [faixa de valores e pistas](docs/adr/0007-gift-rules-and-wishlists.md) · [e-mails do sorteio via FMail RPC](docs/adr/0008-assignment-email-deliveries.md) · [links abertos e reenvio](docs/adr/0009-open-invites-and-email-resend.md) · [rotação de links](docs/adr/0010-invitation-link-rotation.md) · [especificação de marca](docs/adr/0011-brand-specification-package.md) · [R4 como identidade padrão](docs/adr/0012-editorial-calm-r4-default.md) · [pistas do grupo opcionais](docs/adr/0014-group-hints-opt-in.md) · [cancelamento de evento](docs/adr/0015-event-cancellation.md) · [reagendamento do evento](docs/adr/0017-event-reschedule.md) · [confirmação do sorteio](docs/adr/0018-event-confirmation.md)

## Limitações conhecidas

- O fluxo real de OIDC do Google e do Cloudflare Access é verificado apenas em staging; os testes offline cobrem a verificação de JWT com chaves de teste.
- Facebook e PIN de uso único por e-mail ainda não são suportados: existem apenas os contratos de extensão documentados em [docs/auth.md](docs/auth.md).
- Os textos de `/privacy` e `/terms` são um rascunho de produto, não aconselhamento jurídico.
- A faixa de presente suporta apenas BRL; as pistas são texto simples (sem imagens, links ou pré-visualizações).
- A entrega real de e-mails, a allowlist RPC e os limites do FMail precisam ser conferidos em staging; os testes usam um binding FMail falso. `EMAIL_FROM` deve coincidir com `ALLOWED_SENDERS`.
- Regras de WAF/rate limiting são configuradas na Cloudflare, não no Worker.
- Não há suíte E2E com navegador configurada.
- A exportação/exclusão de dados pelo usuário é feita operacionalmente. Veja [docs/privacy.md](docs/privacy.md).

## Licença

Mozilla Public License 2.0. Veja [LICENSE](LICENSE).
