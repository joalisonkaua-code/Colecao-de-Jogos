import db from '../database/connection.js';

// usuario_id AS usuarioId: mesmo nome do contrato.json.
const COLUNAS = 'id, titulo, plataforma, nota, zerado, usuario_id AS usuarioId';

// No banco "zerado" é 0/1; na API é true/false.
function paraJogo(linha) {
  return linha && { ...linha, zerado: Boolean(linha.zerado) };
}

export function findAll() {
  return db.prepare(`SELECT ${COLUNAS} FROM jogos ORDER BY id`).all().map(paraJogo);
}

export function findById(id) {
  return paraJogo(db.prepare(`SELECT ${COLUNAS} FROM jogos WHERE id = ?`).get(id));
}

export function create({ titulo, plataforma, nota, zerado, usuarioId }) {
  return paraJogo(
    db
      .prepare(
        `INSERT INTO jogos (titulo, plataforma, nota, zerado, usuario_id)
         VALUES (?, ?, ?, ?, ?) RETURNING ${COLUNAS}`
      )
      .get(titulo, plataforma, nota, zerado ? 1 : 0, usuarioId)
  );
}

export function update(id, { titulo, plataforma, nota, zerado }) {
  return paraJogo(
    db
      .prepare(
        `UPDATE jogos SET titulo = ?, plataforma = ?, nota = ?, zerado = ?
         WHERE id = ? RETURNING ${COLUNAS}`
      )
      .get(titulo, plataforma, nota, zerado ? 1 : 0, id)
  );
}

export function remove(id) {
  db.prepare('DELETE FROM jogos WHERE id = ?').run(id);
}
