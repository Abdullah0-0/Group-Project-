import pg from 'pg';

/** Runs Prisma-style tagged-template raw queries on a real PostgreSQL (so the matching engine's SQL is truly executed). */
export function createPgRaw(url) {
  const pool = new pg.Pool({ connectionString: url, max: 2 });
  const build = (strings, values) => ({
    text: strings.reduce((acc, s, i) => acc + s + (i < values.length ? `$${i + 1}` : ''), ''),
    values,
  });
  return {
    pool,
    async query(strings, ...values) {
      const q = build(strings, values);
      return (await pool.query(q.text, q.values)).rows;
    },
    async execute(strings, ...values) {
      const q = build(strings, values);
      return (await pool.query(q.text, q.values)).rowCount;
    },
    end: () => pool.end(),
  };
}
