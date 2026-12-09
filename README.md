# Coleção de Jogos — Projeto Final de Web 2

API REST em **Express 5** com SQLite e autenticação JWT. Usuários se cadastram e
registram os jogos que têm; qualquer pessoa vê os jogos, mas só quem cadastrou um
jogo pode alterá-lo ou removê-lo.

O contrato completo (rotas, exemplos de requisição e resposta) está em
[`contrato.json`](contrato.json).

## Como rodar

Mesmo caminho do Tutorial 1: o banco é o **SQLite** (`better-sqlite3`) e as tabelas
são criadas pelo **dbmate** a partir de `db/migrations/`.

```bash
npm install
cp .env.example .env      # no Windows (PowerShell): copy .env.example .env
npm run dev
```

O `npm run dev` (e o `npm start`) roda `dbmate up` antes de subir, então as tabelas
são criadas sozinhas. A API sobe em `http://localhost:3000`.

> **Troque o `JWT_SECRET` no `.env`.** O `.env.example` traz só um valor de exemplo.
> Gere um segredo de verdade com:
> `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`

| Variável         | Para quê                                                 |
|------------------|----------------------------------------------------------|
| `PORT`           | Porta do servidor (padrão `3000`)                        |
| `DATABASE_URL`   | Arquivo do banco, lido pelo dbmate                       |
| `DATABASE_PATH`  | O mesmo arquivo, lido pelo nosso código                  |
| `JWT_SECRET`     | Segredo que assina os tokens. **Obrigatório**            |
| `JWT_EXPIRES_IN` | Validade do token, ex.: `15m`, `1h`, `7d` (padrão `1h`)  |

Sem `JWT_SECRET` o servidor se recusa a subir. O `.env` e o banco
(`db/database.sqlite3`) não vão para o Git.

| Comando               | O que faz                                   |
|-----------------------|---------------------------------------------|
| `npm run db:new nome` | Cria uma migration nova                     |
| `npm run db:up`       | Aplica as migrations pendentes              |
| `npm run db:rollback` | Desfaz a última migration                   |
| `npm run db:status`   | Mostra quais migrations já foram aplicadas  |

Para testar manualmente, abra o `requests.http` (extensão REST Client) e envie as
requisições de cima para baixo: cada uma indica o status esperado.

## Testes

```bash
npm test
```

Usam o runner nativo do Node, com banco em memória (aplicam o trecho `migrate:up` das migrations). Cobrem todos os exemplos do
`contrato.json`, os três níveis de acesso, a ordem das checagens (404 → 403 → 400)
e entradas malformadas (nunca devem gerar 500).

## Endpoints

| Verbo  | Rota             | Quem pode chamar | Sucesso | Erros            |
|--------|------------------|------------------|---------|------------------|
| POST   | `/auth/cadastro` | Aberto           | 201     | 400              |
| POST   | `/auth/login`    | Aberto           | 200     | 400, 401         |
| GET    | `/auth/perfil`   | Logado           | 200     | 401              |
| GET    | `/jogos`         | Aberto           | 200     | —                |
| GET    | `/jogos/:id`     | Aberto           | 200     | 404              |
| POST   | `/jogos`         | Logado           | 201     | 400, 401         |
| PUT    | `/jogos/:id`     | Dono             | 200     | 400, 401, 403, 404 |
| DELETE | `/jogos/:id`     | Dono             | 204     | 401, 403, 404    |

Rotas protegidas exigem o cabeçalho `Authorization: Bearer <token>`.
Todo erro responde `{ "erro": "mensagem" }`.

### Autenticação

```bash
# cadastro  ->  201 { id, nome, email }
curl -X POST localhost:3000/auth/cadastro -H 'Content-Type: application/json' \
  -d '{"nome":"Ana","email":"ana@exemplo.com","senha":"abc123"}'

# login  ->  200 { token, usuario }
curl -X POST localhost:3000/auth/login -H 'Content-Type: application/json' \
  -d '{"email":"ana@exemplo.com","senha":"abc123"}'

# perfil  ->  200 { id, nome, email }
curl localhost:3000/auth/perfil -H "Authorization: Bearer $TOKEN"
```

### Jogos

Campos: `titulo` (obrigatório), `plataforma` (obrigatório), `nota` (opcional, de 0 a 10,
`null` se omitida) e `zerado` (opcional, booleano, `false` se omitido). O PUT
substitui o jogo inteiro, então ele exige os mesmos campos obrigatórios do POST.

```bash
curl -X POST localhost:3000/jogos -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{"titulo":"Hollow Knight","plataforma":"PC","nota":9.5,"zerado":true}'
```

## Estrutura em camadas

```
rota  →  controller  →  service  →  repository  →  SQLite
```

| Camada     | Pasta               | Pergunta que responde                                  |
|------------|---------------------|--------------------------------------------------------|
| Rota       | `src/routes/`       | Qual URL e verbo chamam qual controller? Onde entra o `autenticar`? |
| Controller | `src/controllers/`  | O que chegou e o que eu respondo? (lê `req`, escolhe o status) |
| Service    | `src/services/`    | Isso pode ser feito? (valida, aplica regras, confere o dono) |
| Repository | `src/repositories/` | Onde está o dado? (**único** lugar com SQL)            |

```
db/migrations/        tabelas criadas por migrations do dbmate (.sql)
requests.http         requisições de teste (REST Client)
src/config/env.js     confere o .env na subida (exige o JWT_SECRET)
src/database/         connection.js: conexão com o SQLite
src/errors/           AppError(status, message)
src/middlewares/      autenticar (JWT) e errorHandler
src/app.js            monta o Express (sem listen, para poder testar)
src/server.js         sobe o servidor
test/                 testes da API
```

Erros esperados são lançados com `throw new AppError(status, mensagem)` e tratados
em um único lugar, o `errorHandler` (o Express 5 já encaminha erros de funções
`async` para ele, por isso não há `try/catch` nas camadas).

### Por que a verificação de dono fica no service?

"Esse usuário pode mexer nesse jogo?" é uma **regra de negócio**, não um detalhe de
HTTP. O controller só traduz o mundo HTTP (lê `req`, escolhe o status) e não deve
decidir permissões. No service a regra existe em um só lugar, vale para qualquer
porta de entrada que chame aquela função, pode ser testada sem subir servidor e
fica ao lado das outras checagens, na ordem correta: existe (404) → é do dono (403)
→ dados válidos (400). O id do dono vem de `req.usuario.id` (lido do token pelo
`autenticar`), nunca do corpo: se viesse do corpo, qualquer um poderia se passar
por outro usuário.

## Decisões de implementação

- Senhas são guardadas com **bcrypt** (biblioteca `bcryptjs`) e nunca aparecem em respostas: o repository de
  usuários só seleciona `senha_hash` na consulta usada pelo login.
- E-mail repetido no cadastro responde **400** (a tabela do enunciado só prevê 400
  para o cadastro).
- O token (JWT) leva `sub` (id do usuário, como texto) e `nome`; nunca a senha.
- Login com e-mail inexistente ou senha errada responde a mesma mensagem (401), para
  não revelar quais e-mails existem. O login devolve só `{ "token": "..." }`.
- Um `:id` que não é número inteiro (ex.: `/jogos/abc`) não pode existir, então
  responde 404.
- JSON malformado ou corpo que não é objeto responde 400, nunca 500.
