-- migrate:up
CREATE TABLE jogos (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  titulo     TEXT NOT NULL,
  plataforma TEXT NOT NULL,
  nota       REAL CHECK (nota IS NULL OR (nota >= 0 AND nota <= 10)),
  zerado     INTEGER NOT NULL DEFAULT 0 CHECK (zerado IN (0, 1)),
  usuario_id INTEGER NOT NULL REFERENCES usuarios (id) ON DELETE CASCADE
);

-- migrate:down
DROP TABLE jogos;
