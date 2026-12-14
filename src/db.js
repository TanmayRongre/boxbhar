'use strict';
// Unified async database adapter: uses PostgreSQL (Supabase) when DATABASE_URL is set,
// otherwise falls back to local SQLite (better-sqlite3) for zero-setup dev & offline tests.

function toPgSql(sql) {
  let i = 0, out = '', inStr = false;
  for (let k = 0; k < sql.length; k++) {
    const ch = sql[k];
    if (ch === "'") {
      if (inStr && sql[k + 1] === "'") { out += "''"; k++; continue; }
      inStr = !inStr;
      out += ch;
    } else if (ch === '?' && !inStr) {
      out += '$' + (++i);
    } else {
      out += ch;
    }
  }
  return out;
}

module.exports = function createDb(env, defaultSqlitePath) {
  const url = (env.DATABASE_URL || '').trim();
  if (url) {
    const { Pool, types } = require('pg');
    types.setTypeParser(20, val => (val === null ? null : Number(val))); // BIGINT -> JS number
    const pool = new Pool({
      connectionString: url,
      ssl: /localhost|127\.0\.0\.1/.test(url) ? false : { rejectUnauthorized: false },
      idleTimeoutMillis: 20000,
      connectionTimeoutMillis: 10000,
      keepAlive: true
    });
    pool.on('error', err => console.error('PG pool idle client error:', err.message));
    const wrap = client => ({
      isPg: true,
      async get(sql, params = []) {
        const r = await client.query(toPgSql(sql), params);
        return r.rows[0];
      },
      async all(sql, params = []) {
        const r = await client.query(toPgSql(sql), params);
        return r.rows;
      },
      async run(sql, params = [], opts = {}) {
        const q = opts.returningId ? toPgSql(sql) + ' RETURNING id' : toPgSql(sql);
        const r = await client.query(q, params);
        return { changes: r.rowCount, lastInsertRowid: r.rows[0]?.id };
      },
      async exec(sql) {
        await client.query(sql);
      }
    });
    const base = wrap(pool);
    return {
      ...base,
      async tx(fn) {
        const client = await pool.connect();
        try {
          await client.query('BEGIN');
          const out = await fn(wrap(client));
          await client.query('COMMIT');
          return out;
        } catch (e) {
          try { await client.query('ROLLBACK'); } catch (_) {}
          throw e;
        } finally {
          client.release();
        }
      },
      close: () => pool.end()
    };
  }

  const Database = require('better-sqlite3');
  const sqlite = new Database(env.DB_FILE || defaultSqlitePath);
  sqlite.pragma('journal_mode = WAL');
  let txLock = Promise.resolve();
  const base = {
    isPg: false,
    raw: sqlite,
    prepare: sql => sqlite.prepare(sql),
    async get(sql, params = []) { return sqlite.prepare(sql).get(...params); },
    async all(sql, params = []) { return sqlite.prepare(sql).all(...params); },
    async run(sql, params = []) {
      const r = sqlite.prepare(sql).run(...params);
      return { changes: r.changes, lastInsertRowid: Number(r.lastInsertRowid) };
    },
    async exec(sql) { sqlite.exec(sql); }
  };
  return {
    ...base,
    tx(fn) {
      const run = txLock.then(async () => {
        sqlite.exec('BEGIN IMMEDIATE');
        try {
          const out = await fn(base);
          sqlite.exec('COMMIT');
          return out;
        } catch (e) {
          try { sqlite.exec('ROLLBACK'); } catch (_) {}
          throw e;
        }
      });
      txLock = run.catch(() => {});
      return run;
    },
    close: () => sqlite.close()
  };
};
