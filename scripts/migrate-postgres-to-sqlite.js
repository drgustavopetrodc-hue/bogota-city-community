const { Client } = require('pg');
const { DatabaseSync } = require('node:sqlite');
const fs = require('fs');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const sourceUrl = process.env.SOURCE_DATABASE_URL;
if (!sourceUrl) {
  throw new Error('Configura SOURCE_DATABASE_URL con la URL de PostgreSQL que se va a importar.');
}

const targetPath = path.join(__dirname, '..', 'bot', 'data', 'bot.db');
fs.mkdirSync(path.dirname(targetPath), { recursive: true });
const source = new Client({ connectionString: sourceUrl });
const target = new DatabaseSync(targetPath);
const tables = [
  ['Citizen', ['id', 'discordId', 'discordTag', 'robloxUsername', 'robloxAvatarUrl', 'nuip', 'nombres', 'apellidos', 'fechaNacimiento', 'lugarNacimiento', 'estatura', 'rh', 'sexo', 'expedicion', 'efectivo', 'banco', 'multas', 'createdAt', 'updatedAt']],
  ['Transaction', ['id', 'citizenId', 'tipo', 'monto', 'detalle', 'createdAt']],
  ['Registro', ['id', 'citizenId', 'entidad', 'tipo', 'descripcion', 'monto', 'estado', 'emisor', 'createdAt']],
  ['License', ['id', 'citizenId', 'categoria', 'estado', 'emisor', 'createdAt']],
  ['Vehicle', ['id', 'citizenId', 'placa', 'marca', 'modelo', 'color', 'estado', 'emisor', 'createdAt']],
  ['CourtCase', ['id', 'radicado', 'citizenId', 'titulo', 'descripcion', 'estado', 'sentencia', 'emisor', 'createdAt', 'updatedAt']],
  ['AuditLog', ['id', 'actor', 'actorId', 'accion', 'detalle', 'createdAt']],
];

function sqliteValue(value) {
  return value instanceof Date ? value.toISOString() : value;
}

async function migrate() {
  const citizenTable = target.prepare(
    "SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'Citizen'",
  ).get();
  if (!citizenTable) {
    throw new Error('Primero ejecuta npm run db:sync para preparar la base SQLite destino.');
  }

  await source.connect();
  target.exec('PRAGMA foreign_keys=OFF; BEGIN IMMEDIATE;');
  try {
    for (const [table, columns] of tables) {
      const result = await source.query(`SELECT ${columns.map((column) => `"${column}"`).join(', ')} FROM "${table}"`);
      const insert = target.prepare(
        `INSERT OR IGNORE INTO "${table}" (${columns.map((column) => `"${column}"`).join(', ')}) VALUES (${columns.map(() => '?').join(', ')})`,
      );
      let inserted = 0;
      for (const row of result.rows) {
        inserted += Number(insert.run(...columns.map((column) => sqliteValue(row[column]))).changes);
      }
      console.log(`${table}: ${inserted} registros importados.`);
    }
    target.exec('COMMIT; PRAGMA foreign_keys=ON;');
  } catch (error) {
    target.exec('ROLLBACK; PRAGMA foreign_keys=ON;');
    throw error;
  } finally {
    target.close();
    await source.end();
  }
}

migrate().catch((error) => {
  console.error('No se pudo importar PostgreSQL a SQLite:', error.message);
  process.exitCode = 1;
});
