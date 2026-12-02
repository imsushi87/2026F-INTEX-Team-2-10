/**
 * services/db.js — the one shared PostgreSQL connection pool (knex + pg).
 *
 * WHY environment variables: the same code runs on every teammate's laptop
 * (values from their own .env file) and on Elastic Beanstalk (values from
 * environment properties backed by Secrets Manager). No password is ever
 * written in code or committed to GitHub.
 */
const knex = require('knex');
const { types } = require('pg');

// NUMERIC columns (money, hours, metrics) arrive as strings by default so no
// precision is lost; our values fit safely in a JS number, so convert them.
types.setTypeParser(1700, (v) => (v === null ? null : parseFloat(v)));

const db = knex({
  client: 'pg',
  connection: {
    host: process.env.DB_HOST || 'localhost',
    port: Number(process.env.DB_PORT || 5432),
    database: process.env.DB_NAME || 'srca',
    user: process.env.DB_USER || 'postgres',
    password: process.env.DB_PASSWORD || '',
    // AWS RDS requires an encrypted connection; local Postgres usually has none.
    ssl: process.env.DB_SSL === 'true' ? { rejectUnauthorized: false } : false,
  },
  pool: { min: 0, max: 10 },
});

module.exports = db;
