/**
 * npm run db:check — confirms the app can reach PostgreSQL with the settings
 * in .env and that the SRCA tables and sample data are loaded.
 */
require('dotenv').config();
const db = require('../services/db');

(async () => {
  try {
    const { rows } = await db.raw(
      `SELECT COUNT(*)::int AS n FROM information_schema.tables
       WHERE table_schema = current_schema() AND table_name IN ('contact', 'inquiry', 'staffuser', 'fieldentry')`
    );
    const { n } = await db('inquiry').count('* as n').first();
    console.log(`Connected to "${db.client.config.connection.database}" on ${db.client.config.connection.host}.`);
    console.log(`Core tables found: ${rows[0].n} of 4. Inquiries: ${n}.`);
    if (rows[0].n < 4) console.log('Run database/srca_create.sql, then database/srca_populate.sql.');
  } catch (err) {
    console.error('Could not connect:', err.message);
    console.error('Check DB_HOST, DB_PORT, DB_NAME, DB_USER and DB_PASSWORD in your .env file.');
    process.exitCode = 1;
  } finally {
    await db.destroy();
  }
})();
