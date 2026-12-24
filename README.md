# WhatsApp Notify

API que avisa o cliente pelo WhatsApp quando o status do pedido muda em uma loja virtual da plataforma iSET.

```
Loja iSET ──webhook──▶ WhatsApp Notify ──consulta o pedido──▶ API da loja
                             │
                             └──envia a mensagem──▶ ChatPro ──▶ WhatsApp do cliente
```

## Como funciona

1. A loja chama `POST /webhook/order-update` quando o status de um pedido muda.
2. A API confere o segredo da URL e valida os dados recebidos.
3. Com o número do pedido, ela busca nome, telefone, produtos e total na API da loja.
4. Ela monta a mensagem do status e envia pelo ChatPro.

## Decisões de projeto

- **O webhook não é fonte de dados.** A plataforma não assina a chamada, então destinatário e conteúdo vêm da API da loja. Um webhook forjado não escolhe para quem a mensagem vai.
- **Mensagem repetida é bloqueada.** A loja pode chamar duas vezes em segundos. O envio é reservado antes de começar e liberado se falhar, para permitir nova tentativa.
- **Token da loja fica no Supabase.** As funções serverless compartilham o mesmo token, renovado quando a API o recusa.
- **Logs sem dados sensíveis.** Tokens e dados do cliente não são gravados quando uma chamada falha.
- **Camadas separadas.** Rotas, regras de negócio e clientes externos não se misturam. Para trocar o ChatPro, basta criar outro provider.

> **Limite conhecido:** o controle de duplicidade fica na memória de cada instância. Se a Vercel atender duas chamadas repetidas em instâncias diferentes, a mensagem pode sair duas vezes.

## Mensagens por status

Têm texto próprio: `RESERVADO`, `RESERVA CONFIRMADA`, `AGUARDANDO PAGAMENTO`, `PAGO`, `PEDIDO RETIRADO` e `EM ASSISTÊNCIA`.
`CANCELADO` não gera mensagem. Os demais usam um texto padrão com o nome do status.

Os textos ficam em `createStatusMessage`, em `api/app/services/order.service.js`.

## Rotas

| Método | Rota | Acesso | Função |
|---|---|---|---|
| GET | `/` | Público | Confirma que a API está no ar |
| GET | `/webhook/health` | Público | Estado do serviço de webhook |
| POST | `/webhook/order-update` | `WEBHOOK_SECRET` | Recebe a mudança de status |
| GET | `/webhook/cache-stats` | `ADMIN_TOKEN` | Números do controle de duplicidade |
| POST | `/test-message` | `ADMIN_TOKEN` | Envia uma mensagem de teste |
| GET | `/chatpro/status` | `ADMIN_TOKEN` | Estado da conexão com o WhatsApp |
| GET | `/chatpro/qrcode` | `ADMIN_TOKEN` | QR code em JSON |
| GET | `/chatpro/qrcode/display` | `ADMIN_TOKEN` | Página para parear o WhatsApp |

- **Webhook:** envie o segredo em `?token=` ou no cabeçalho `x-webhook-token`.
- **Rotas administrativas:** use `Authorization: Bearer <ADMIN_TOKEN>`. No navegador, informe o token como senha.

### Exemplo de webhook

```bash
curl -X POST "http://localhost:3000/webhook/order-update?token=$WEBHOOK_SECRET" \
  -H "Content-Type: application/json" \
  -d '{
    "orderId": 12345,
    "status": { "label": "PAGO" },
    "customer": { "phone": [{ "ddd": "31", "number": "999999999" }] }
  }'
```

Com credenciais reais, este exemplo envia uma mensagem de verdade ao cliente do pedido.

## Como rodar

Requisitos: Node.js 20 ou mais recente, uma instância do ChatPro, acesso à API da loja e um projeto no Supabase.

```bash
npm install
cp .env.example .env   # preencha com as suas credenciais
npm run dev            # http://localhost:3000
npm test
```

| Variável | Uso |
|---|---|
| `ADMIN_TOKEN` | Protege as rotas administrativas. Vazio, elas ficam fechadas |
| `WEBHOOK_SECRET` | Protege o webhook. **Vazio, ele fica aberto: defina sempre em produção** |
| `CHATPRO_API_URL`, `CHATPRO_INSTANCEID`, `CHATPRO_TOKEN` | Conexão com o ChatPro |
| `CUSTOMER_API_BASE_URL`, `CUSTOMER_API_KEY`, `CUSTOMER_STORE_ID` | Conexão com a API da loja |
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | Armazena o token da loja. A service role ignora as regras de acesso: nunca a exponha no front-end |
| `PORT` | Porta local (padrão: 3000) |

Gere os dois segredos com `openssl rand -hex 32`.

### Tabela no Supabase

```sql
create table api_tokens (
  app_name text primary key,
  access_token text not null
);

alter table api_tokens enable row level security;
```

## Deploy

O projeto já está configurado para a Vercel (`vercel.json`). Cadastre as variáveis de ambiente no painel, publique e aponte o webhook da loja para `/webhook/order-update?token=<WEBHOOK_SECRET>`.

## Estrutura

```
api/
  index.js              inicialização (servidor local ou função na Vercel)
  app/
    app.js              rotas e tratamento de erros
    webhook.*.js        entrada e validação do webhook
    chatpro.router.js   status e pareamento do WhatsApp
    middleware/         autenticação
    services/           regras de pedido, produto e notificação
    providers/          contrato de envio pelo WhatsApp
    clients/            ChatPro e API da loja
test/                   testes com o runner nativo do Node
```

## Tecnologias

Node.js, Express, Supabase, Axios, Biome e Vercel.
