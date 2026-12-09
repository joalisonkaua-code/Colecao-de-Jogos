import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';

// Ambiente de teste: banco em memória e segredo aleatório (nada fixo no código).
process.env.DATABASE_PATH = ':memory:';
process.env.JWT_SECRET = randomBytes(32).toString('hex');
process.env.JWT_EXPIRES_IN = '1h';

const { default: app } = await import('../src/app.js');
const { default: db } = await import('../src/database/connection.js');

// No projeto quem aplica as migrations é o dbmate (npm run db:up). No teste, o
// banco é em memória, então aplicamos aqui o trecho "migrate:up" de cada arquivo.
const pastaMigrations = new URL('../db/migrations/', import.meta.url);
function aplicarMigrations() {
  for (const arquivo of readdirSync(pastaMigrations).filter((f) => f.endsWith('.sql')).sort()) {
    const sql = readFileSync(new URL(arquivo, pastaMigrations), 'utf8');
    db.exec(sql.split('-- migrate:down')[0].replace('-- migrate:up', ''));
  }
}

let servidor;
let base;

before(() => {
  aplicarMigrations();
  servidor = app.listen(0);
  base = `http://localhost:${servidor.address().port}`;
});

after(() => servidor.close());

async function chamar(metodo, caminho, { corpo, token, bruto, headers = {} } = {}) {
  const cabecalhos = { ...headers };
  if (token) cabecalhos.Authorization = `Bearer ${token}`;
  let body;
  if (bruto !== undefined) {
    body = bruto;
    cabecalhos['Content-Type'] = 'application/json';
  } else if (corpo !== undefined) {
    body = JSON.stringify(corpo);
    cabecalhos['Content-Type'] = 'application/json';
  }
  const res = await fetch(base + caminho, { method: metodo, headers: cabecalhos, body });
  const texto = await res.text();
  return { status: res.status, corpo: texto ? JSON.parse(texto) : null, texto };
}

async function criarUsuario(nome) {
  const email = `${nome.toLowerCase()}@exemplo.com`;
  const cad = await chamar('POST', '/auth/cadastro', {
    corpo: { nome, email, senha: 'senha123' },
  });
  const log = await chamar('POST', '/auth/login', { corpo: { email, senha: 'senha123' } });
  return { id: cad.corpo.id, token: log.corpo.token, email };
}

let ana;
let beto;

before(async () => {
  ana = await criarUsuario('Ana');
  beto = await criarUsuario('Beto');
});

// ---------------- autenticação ----------------

test('cadastro: 201, sem senha na resposta, hash bcrypt no banco', async () => {
  const r = await chamar('POST', '/auth/cadastro', {
    corpo: { nome: 'Carla', email: 'Carla@Exemplo.com', senha: 'segredo1' },
  });
  assert.equal(r.status, 201);
  assert.deepEqual(Object.keys(r.corpo), ['id', 'nome', 'email']);
  assert.equal(r.corpo.email, 'carla@exemplo.com');
  assert.ok(!r.texto.includes('segredo1'));
  const linha = db.prepare('SELECT senha_hash FROM usuarios WHERE id = ?').get(r.corpo.id);
  assert.match(linha.senha_hash, /^\$2[aby]\$/);
});

test('cadastro: entradas inválidas dão 400', async () => {
  const casos = [
    [{ email: 'a@a.com', senha: '123456' }, 'Campo obrigatório ausente: nome'],
    [{ nome: 'X', senha: '123456' }, 'Campo obrigatório ausente: email'],
    [{ nome: 'X', email: 'a@a.com' }, 'Campo obrigatório ausente: senha'],
    [{ nome: 'X', email: 'invalido', senha: '123456' }, 'Email inválido'],
    [{ nome: 'X', email: 'a@a.com', senha: '123' }, 'A senha deve ter pelo menos 6 caracteres'],
    [{ nome: 'X', email: 'a@a.com', senha: 'a'.repeat(73) }, 'A senha deve ter no máximo 72 bytes'],
    [{ nome: 5, email: 'a@a.com', senha: '123456' }, 'Campo obrigatório ausente: nome'],
    [{ nome: 'X', email: { $ne: 1 }, senha: '123456' }, 'Campo obrigatório ausente: email'],
    [{ nome: 'Ana', email: ana.email, senha: '123456' }, 'Email já cadastrado'],
  ];
  for (const [corpo, erro] of casos) {
    const r = await chamar('POST', '/auth/cadastro', { corpo });
    assert.equal(r.status, 400, JSON.stringify(corpo));
    assert.equal(r.corpo.erro, erro);
  }
});

test('login: 200 com token; senha errada e e-mail inexistente dão 401; vazio dá 400', async () => {
  const ok = await chamar('POST', '/auth/login', { corpo: { email: ana.email, senha: 'senha123' } });
  assert.equal(ok.status, 200);
  assert.deepEqual(Object.keys(ok.corpo), ['token']);
  assert.ok(!ok.texto.includes('senha'));

  const errada = await chamar('POST', '/auth/login', { corpo: { email: ana.email, senha: 'errada!' } });
  const inexistente = await chamar('POST', '/auth/login', { corpo: { email: 'x@x.com', senha: 'senha123' } });
  assert.equal(errada.status, 401);
  assert.equal(inexistente.status, 401);
  assert.deepEqual(errada.corpo, inexistente.corpo);
  assert.deepEqual(errada.corpo, { erro: 'Email ou senha inválidos' });

  assert.equal((await chamar('POST', '/auth/login', { corpo: {} })).status, 400);
});

test('perfil: 200 com token, 401 sem token / token ruim / token expirado, sem senha', async () => {
  const ok = await chamar('GET', '/auth/perfil', { token: ana.token });
  assert.equal(ok.status, 200);
  assert.deepEqual(ok.corpo, { id: ana.id, nome: 'Ana', email: ana.email });

  assert.equal((await chamar('GET', '/auth/perfil')).status, 401);
  assert.equal((await chamar('GET', '/auth/perfil', { token: 'lixo' })).status, 401);
  assert.equal(
    (await chamar('GET', '/auth/perfil', { headers: { Authorization: 'Basic abc' } })).status,
    401
  );

  const jwt = (await import('jsonwebtoken')).default;
  const expirado = jwt.sign({ sub: String(ana.id) }, process.env.JWT_SECRET, { expiresIn: -10 });
  assert.equal((await chamar('GET', '/auth/perfil', { token: expirado })).status, 401);
  const outroSegredo = jwt.sign({ sub: String(ana.id) }, 'outro-segredo');
  assert.equal((await chamar('GET', '/auth/perfil', { token: outroSegredo })).status, 401);
  const semAlg = jwt.sign({ sub: String(ana.id) }, '', { algorithm: 'none' });
  assert.equal((await chamar('GET', '/auth/perfil', { token: semAlg })).status, 401);
});

// ---------------- jogos: exemplos do contrato.json ----------------

let jogo1;

test('POST /jogos: 201 completo, dono vem do token (ignora usuarioId do corpo)', async () => {
  const r = await chamar('POST', '/jogos', {
    token: ana.token,
    corpo: { titulo: 'Hollow Knight', plataforma: 'PC', nota: 9.5, zerado: true, usuarioId: 9999, id: 777 },
  });
  assert.equal(r.status, 201);
  assert.deepEqual(r.corpo, {
    id: r.corpo.id,
    titulo: 'Hollow Knight',
    plataforma: 'PC',
    nota: 9.5,
    zerado: true,
    usuarioId: ana.id,
  });
  assert.notEqual(r.corpo.id, 777);
  jogo1 = r.corpo;
});

test('POST /jogos: 201 com dados mínimos (nota null, zerado false)', async () => {
  const r = await chamar('POST', '/jogos', {
    token: beto.token,
    corpo: { titulo: 'Celeste', plataforma: 'Nintendo Switch' },
  });
  assert.equal(r.status, 201);
  assert.equal(r.corpo.nota, null);
  assert.equal(r.corpo.zerado, false);
  assert.equal(r.corpo.usuarioId, beto.id);
});

test('POST /jogos: 400 com as mensagens do contrato; 401 sem token', async () => {
  const casos = [
    [{ titulo: 'Hollow Knight', nota: 9.5, zerado: true }, 'Campo obrigatório ausente: plataforma'],
    [{ plataforma: 'PC', nota: 9.5, zerado: true }, 'Campo obrigatório ausente: titulo'],
    [{ titulo: 'Hollow Knight', plataforma: 'PC', nota: 11, zerado: true }, 'Nota deve estar entre 0 e 10'],
    [{ titulo: 'H', plataforma: 'PC', nota: 'dez' }, 'Nota deve ser um número'],
    [{ titulo: 'H', plataforma: 'PC', zerado: 'sim' }, 'Zerado deve ser verdadeiro ou falso'],
    [{ titulo: '   ', plataforma: 'PC' }, 'Campo obrigatório ausente: titulo'],
    [{ titulo: 123, plataforma: 'PC' }, 'Título deve ser um texto'],
    [{ titulo: 'x'.repeat(201), plataforma: 'PC' }, 'Título deve ter no máximo 200 caracteres'],
  ];
  for (const [corpo, erro] of casos) {
    const r = await chamar('POST', '/jogos', { token: ana.token, corpo });
    assert.equal(r.status, 400, JSON.stringify(corpo));
    assert.equal(r.corpo.erro, erro);
  }
  const semToken = await chamar('POST', '/jogos', {
    corpo: { titulo: 'Hollow Knight', plataforma: 'PC', nota: 9.5, zerado: true },
  });
  assert.equal(semToken.status, 401);
  assert.deepEqual(semToken.corpo, { erro: 'Token ausente ou inválido' });
});

test('GET /jogos e /jogos/:id são abertos; 404 com mensagem do contrato', async () => {
  const lista = await chamar('GET', '/jogos');
  assert.equal(lista.status, 200);
  assert.ok(Array.isArray(lista.corpo));
  assert.ok(lista.corpo.length >= 2);

  const um = await chamar('GET', `/jogos/${jogo1.id}`);
  assert.equal(um.status, 200);
  assert.deepEqual(um.corpo, jogo1);

  for (const id of ['99999', 'abc', '-1', '1.5', '99999999999999999999', '1;DROP']) {
    const r = await chamar('GET', `/jogos/${encodeURIComponent(id)}`);
    assert.equal(r.status, 404, id);
    assert.deepEqual(r.corpo, { erro: 'Jogo não encontrado' });
  }
});

test('PUT /jogos/:id: dono altera (200)', async () => {
  const r = await chamar('PUT', `/jogos/${jogo1.id}`, {
    token: ana.token,
    corpo: { titulo: 'Hollow Knight', plataforma: 'PC', nota: 10, zerado: true },
  });
  assert.equal(r.status, 200);
  assert.deepEqual(r.corpo, { ...jogo1, nota: 10 });
  jogo1 = r.corpo;
});

test('PUT /jogos/:id: 400, 401, 403 (e registro não muda), 404', async () => {
  const valido = { titulo: 'Hollow Knight', plataforma: 'PC', nota: 10, zerado: true };

  let r = await chamar('PUT', `/jogos/${jogo1.id}`, { token: ana.token, corpo: { ...valido, nota: -1 } });
  assert.equal(r.status, 400);
  assert.equal(r.corpo.erro, 'Nota deve estar entre 0 e 10');

  r = await chamar('PUT', `/jogos/${jogo1.id}`, { token: ana.token, corpo: { ...valido, zerado: 'sim' } });
  assert.equal(r.status, 400);
  assert.equal(r.corpo.erro, 'Zerado deve ser verdadeiro ou falso');

  r = await chamar('PUT', `/jogos/${jogo1.id}`, { corpo: valido });
  assert.equal(r.status, 401);

  r = await chamar('PUT', `/jogos/${jogo1.id}`, {
    token: beto.token,
    corpo: { ...valido, titulo: 'HACKEADO', usuarioId: beto.id },
  });
  assert.equal(r.status, 403);
  assert.deepEqual(r.corpo, { erro: 'Sem permissão para alterar este jogo' });
  const intacto = await chamar('GET', `/jogos/${jogo1.id}`);
  assert.deepEqual(intacto.corpo, jogo1);

  r = await chamar('PUT', '/jogos/99999', { token: ana.token, corpo: valido });
  assert.equal(r.status, 404);
  assert.deepEqual(r.corpo, { erro: 'Jogo não encontrado' });
});

test('ordem das checagens no service: 404 antes de 403 antes de 400', async () => {
  // Inexistente + corpo inválido => 404 (e não 400)
  let r = await chamar('PUT', '/jogos/99999', { token: ana.token, corpo: {} });
  assert.equal(r.status, 404);
  // Não é dono + corpo inválido => 403 (e não 400)
  r = await chamar('PUT', `/jogos/${jogo1.id}`, { token: beto.token, corpo: {} });
  assert.equal(r.status, 403);
  // Dono + corpo inválido => 400
  r = await chamar('PUT', `/jogos/${jogo1.id}`, { token: ana.token, corpo: {} });
  assert.equal(r.status, 400);
});

test('DELETE /jogos/:id: 401, 403 (registro continua), 404, 204 e depois 404', async () => {
  let r = await chamar('DELETE', `/jogos/${jogo1.id}`);
  assert.equal(r.status, 401);

  r = await chamar('DELETE', `/jogos/${jogo1.id}`, { token: beto.token });
  assert.equal(r.status, 403);
  assert.deepEqual(r.corpo, { erro: 'Sem permissão para remover este jogo' });
  assert.equal((await chamar('GET', `/jogos/${jogo1.id}`)).status, 200);

  r = await chamar('DELETE', '/jogos/99999', { token: ana.token });
  assert.equal(r.status, 404);

  r = await chamar('DELETE', `/jogos/${jogo1.id}`, { token: ana.token });
  assert.equal(r.status, 204);
  assert.equal(r.texto, '');
  assert.equal((await chamar('GET', `/jogos/${jogo1.id}`)).status, 404);
});

// ---------------- robustez: nunca 500 ----------------

test('JSON malformado e corpos estranhos nunca geram 500', async () => {
  const rotas = [
    ['POST', '/auth/cadastro'],
    ['POST', '/auth/login'],
    ['POST', '/jogos', ana.token],
    [ 'PUT', `/jogos/${(await chamar('POST', '/jogos', { token: ana.token, corpo: { titulo: 'T', plataforma: 'P' } })).corpo.id}`, ana.token],
  ];
  for (const [metodo, caminho, token] of rotas) {
    for (const bruto of ['{quebrado', '{"titulo":', 'null', '[1,2]', '"texto"', '42']) {
      const r = await chamar(metodo, caminho, { bruto, token });
      assert.equal(r.status, 400, `${metodo} ${caminho} ${bruto}`);
      assert.ok(r.corpo.erro);
    }
    // sem corpo nenhum
    const vazio = await chamar(metodo, caminho, { token });
    assert.equal(vazio.status, 400, `${metodo} ${caminho} sem corpo`);
  }
});

test('JSON malformado: mensagem específica; rota inexistente: 404 em JSON', async () => {
  const r = await chamar('POST', '/jogos', { token: ana.token, bruto: '{quebrado' });
  assert.deepEqual(r.corpo, { erro: 'JSON inválido' });
  const nf = await chamar('GET', '/nao-existe');
  assert.equal(nf.status, 404);
  assert.ok(nf.corpo.erro);
});

test('token válido de usuário que não existe mais: 401 (não 500)', async () => {
  const jwt = (await import('jsonwebtoken')).default;
  const fantasma = jwt.sign({ sub: '424242' }, process.env.JWT_SECRET);
  const r = await chamar('POST', '/jogos', { token: fantasma, corpo: { titulo: 'T', plataforma: 'P' } });
  assert.equal(r.status, 401);
  assert.equal((await chamar('GET', '/auth/perfil', { token: fantasma })).status, 401);
});

test('senha nunca aparece em nenhuma resposta e GET /ok continua funcionando', async () => {
  const respostas = [
    await chamar('GET', '/auth/perfil', { token: ana.token }),
    await chamar('GET', '/jogos'),
    await chamar('POST', '/auth/login', { corpo: { email: ana.email, senha: 'senha123' } }),
  ];
  for (const r of respostas) {
    assert.ok(!/senha|hash|\$2[aby]\$/i.test(r.texto), r.texto);
  }
  assert.deepEqual((await chamar('GET', '/ok')).corpo, { status: 'ok' });
});

test('app não sobe sem JWT_SECRET (sem valor padrão)', async () => {
  const { spawnSync } = await import('node:child_process');
  const env = { ...process.env, DB_PATH: ':memory:' };
  delete env.JWT_SECRET;
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', "await import('./src/config/env.js')"], {
    env,
    encoding: 'utf8',
  });
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /JWT_SECRET não definido/);
});

test('token tem o payload do Tutorial 2 (sub como texto + nome), sem senha', async () => {
  const jwt = (await import('jsonwebtoken')).default;
  const payload = jwt.verify(ana.token, process.env.JWT_SECRET);
  assert.equal(payload.sub, String(ana.id));
  assert.equal(payload.nome, 'Ana');
  assert.ok(payload.exp > payload.iat);
  assert.ok(!('senha' in payload) && !('senha_hash' in payload));
});

test('migrations estão no formato do dbmate (migrate:up / migrate:down)', () => {
  const arquivos = readdirSync(pastaMigrations).filter((f) => f.endsWith('.sql')).sort();
  assert.ok(arquivos.length >= 2);
  for (const arquivo of arquivos) {
    assert.match(arquivo, /^\d{14}_[a-z_]+\.sql$/);
    const sql = readFileSync(new URL(arquivo, pastaMigrations), 'utf8');
    assert.match(sql, /^-- migrate:up/m);
    assert.match(sql, /^-- migrate:down/m);
  }
});
