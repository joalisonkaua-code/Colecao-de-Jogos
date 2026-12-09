import Database from 'better-sqlite3';

const db = new Database(process.env.DATABASE_PATH || 'db/database.sqlite3');

// O SQLite vem com a checagem de chaves estrangeiras desligada.
db.pragma('foreign_keys = ON');

export default db;
