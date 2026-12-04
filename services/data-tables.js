/**
 * services/data-tables.js — list, add, edit and delete records in any table.
 *
 * WHY one generic service: the design has 59 tables. Column types, required fields, links
 * between tables and allowed values are already in PostgreSQL, so the screens read them from
 * there and stay right when a column is added. data/data-tables.js decides what staff may change.
 *
 * SAFETY: table and column names only ever come from the database catalog or our own config,
 * never from the request; values are always bound parameters; every change writes AUDITLOG
 * in the same transaction.
 */
const fs = require('node:fs');
const path = require('node:path');
const db = require('./db');
const groups = require('../data/data-tables');
const options = require('../data/options');
const { audit } = require('./auth');

class DataError extends Error {}
const config = Object.assign({}, ...groups.map((g) => g.tables));
const PAGE = 50;
const ACRONYMS = { sbdperusd: 'SBD per USD', milestonenum: 'Milestone number' };

// "TeamLeadFirst" -> "Team lead first". PostgreSQL stores names in lowercase, so the readable
// version comes from the create script (falls back to the lowercase name if it's missing).
const readable = {};
try {
  const sql = fs.readFileSync(path.join(__dirname, '..', 'database', 'srca_create.sql'), 'utf8');
  for (const [, name] of sql.matchAll(/^ {4}([A-Z][A-Za-z]+) +[A-Z]/gm)) {
    const words = name.replace(/ID$/, '').replace(/Staff$/, '').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/USD/g, ' USD').trim();
    readable[name.toLowerCase()] = words.charAt(0) + words.slice(1).replace(/\b(?!USD)[A-Z]/g, (c) => c.toLowerCase());
  }
} catch { /* labels fall back to column names */ }
const labelFor = (col) => ACRONYMS[col] || readable[col] || col;

// What a linked record is called in lists and dropdowns. `t` is the linked table's alias.
// Tables not named here use their first text column.
const NAMES = {
  contact: (t) => `COALESCE(NULLIF(CONCAT_WS(' ', ${t}.contactfirst, ${t}.contactlast), '') || ' (' || ${t}.email || ')', ${t}.email)`,
  staffuser: (t) => `${t}.stafffirst || ' ' || ${t}.stafflast`,
  boardmember: (t) => `${t}.memberfirst || ' ' || ${t}.memberlast`,
  volunteer: (t) => `(SELECT CONCAT_WS(' ', c.contactfirst, c.contactlast) FROM contact c WHERE c.contactid = ${t}.contactid)`,
  inquiry: (t) => `(SELECT '#' || ${t}.inquiryid || ' ' || CONCAT_WS(' ', c.contactfirst, c.contactlast) FROM contact c WHERE c.contactid = ${t}.contactid)`,
  application: (t) => `(SELECT tm.teamname || ': ' || op.problemtitle FROM team tm, openproblem op WHERE tm.teamid = ${t}.teamid AND op.problemid = ${t}.problemid)`,
  fieldentry: (t) => `'#' || ${t}.fieldentryid || ' ' || TO_CHAR(${t}.entrydate, 'YYYY-MM-DD')`,
  donorupdate: (t) => `TO_CHAR(${t}.periodstart, 'YYYY-MM-DD') || ' to ' || TO_CHAR(${t}.periodend, 'YYYY-MM-DD')`,
};

let cached = null;
/** Every table's columns, keys, links and allowed values. Re-read every 5 minutes (after a migration). */
async function schema() {
  if (cached && Date.now() - cached.at < 5 * 60 * 1000) return cached.tables;
  const [cols, cons] = await Promise.all([
    db.raw(`SELECT table_name, column_name, data_type, is_nullable, column_default, character_maximum_length AS max
            FROM information_schema.columns WHERE table_schema = current_schema() ORDER BY table_name, ordinal_position`),
    db.raw(`SELECT c.relname AS tbl, k.contype, a.attname AS col, f.relname AS ref, k.confdeltype AS ondelete, pg_get_constraintdef(k.oid) AS def
            FROM pg_constraint k JOIN pg_class c ON c.oid = k.conrelid JOIN pg_namespace n ON n.oid = c.relnamespace
            JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum = k.conkey[1] LEFT JOIN pg_class f ON f.oid = k.confrelid
            WHERE n.nspname = current_schema() AND k.contype IN ('p', 'f', 'c') AND ARRAY_LENGTH(k.conkey, 1) = 1`),
  ]);
  const tables = {};
  for (const r of cols.rows) {
    if (!config[r.table_name]) continue; // anything not in our list (e.g. sessions) can't be reached
    const t = tables[r.table_name] ||= { name: r.table_name, ...config[r.table_name], columns: [] };
    const type = /int|numeric/.test(r.data_type) ? (r.data_type === 'numeric' ? 'numeric' : 'integer')
      : r.data_type === 'boolean' ? 'boolean' : r.data_type === 'date' ? 'date'
        : r.data_type.startsWith('timestamp') ? 'timestamp' : r.max ? 'text' : 'longtext';
    t.columns.push({
      name: r.column_name, label: labelFor(r.column_name), type, max: r.max, required: r.is_nullable === 'NO',
      preset: /current_date/i.test(r.column_default || '') ? 'today' : r.column_default === 'true' ? true : (/^'([^']*)'::/.exec(r.column_default || '') || [])[1],
    });
  }
  for (const k of cons.rows) {
    const t = tables[k.tbl];
    const c = t && t.columns.find((x) => x.name === k.col);
    if (!c) continue;
    if (k.contype === 'p') { t.pk = k.col; c.pk = true; }
    if (k.contype === 'f') { c.ref = k.ref; c.cascade = k.ondelete === 'c'; }
    if (k.contype === 'c' && /ANY/.test(k.def)) c.choices = [...k.def.matchAll(/'((?:[^']|'')*)'::/g)].map((m) => m[1].replace(/''/g, "'"));
  }
  for (const t of Object.values(tables)) {
    t.nameCol = (t.columns.find((c) => c.type === 'text' && !c.choices) || {}).name;
    t.fields = t.columns.filter((c) => !c.pk && !(t.auto || []).includes(c.name));
  }
  cached = { at: Date.now(), tables };
  return tables;
}

/** A table staff can open on the Data screens, or null ('own' tables have their own screen). */
async function getTable(name) {
  const tables = await schema();
  const t = Object.hasOwn(tables, name) ? tables[name] : null;
  return t && t.mode !== 'own' ? t : null;
}

const nameSql = (tables, ref, alias) => (NAMES[ref] ? NAMES[ref](alias) : `${alias}.${tables[ref].nameCol}`);

/** Table list for the Data home page, with record counts. */
async function overview() {
  const tables = await schema();
  const names = Object.keys(tables);
  const { rows } = await db.raw(names.map((n) => `SELECT '${n}' AS name, COUNT(*)::int AS count FROM ${n}`).join(' UNION ALL '));
  const counts = Object.fromEntries(rows.map((r) => [r.name, r.count]));
  return groups.map((g) => ({ group: g.group, tables: Object.keys(g.tables).filter((n) => tables[n]).map((n) => ({ ...tables[n], count: counts[n] })) }));
}

// Linked IDs become names; dates become plain text so time zones can't shift them by a day.
function selectList(tables, t) {
  return t.columns.map((c) => {
    if (c.ref) return `t.${c.name}, (SELECT ${nameSql(tables, c.ref, 'r')} FROM ${c.ref} r WHERE r.${tables[c.ref].pk} = t.${c.name}) AS ${c.name}__name`;
    if (c.type === 'date') return `TO_CHAR(t.${c.name}, 'YYYY-MM-DD') AS ${c.name}`;
    if (c.type === 'timestamp') return `TO_CHAR(t.${c.name}, 'YYYY-MM-DD HH24:MI') AS ${c.name}`;
    return `t.${c.name}`;
  }).join(', ');
}

/** One page of records, newest first. `q` searches text columns and the names of linked records. */
async function list(t, { q = '', page = 1, where = null, limit = PAGE } = {}) {
  const tables = await schema();
  const inner = `SELECT ${selectList(tables, t)} FROM ${t.name} t${where ? ` WHERE t.${where.col} = ?` : ''}`;
  const searchable = t.columns.filter((c) => c.ref || ['text', 'longtext'].includes(c.type)).map((c) => (c.ref ? `${c.name}__name` : c.name));
  const search = q && searchable.length;
  const { rows } = await db.raw(
    `SELECT * FROM (${inner}) x ${search ? `WHERE ${searchable.map((c) => `x.${c}::text ILIKE ?`).join(' OR ')}` : ''}
     ORDER BY x.${t.pk} DESC LIMIT ${limit + 1} OFFSET ${(page - 1) * limit}`,
    [...(where ? [where.id] : []), ...(search ? searchable.map(() => `%${q.replace(/[\\%_]/g, '\\$&')}%`) : [])]);
  return { rows: rows.slice(0, limit), hasMore: rows.length > limit };
}

const validId = (id) => /^\d{1,9}$/.test(String(id));
async function get(t, id) {
  if (!validId(id)) return null;
  return (await list(t, { where: { col: t.pk, id: Number(id) }, limit: 1 })).rows[0] || null;
}

/** Dropdown choices for every linked column. */
async function choices(t) {
  const tables = await schema();
  const out = {};
  await Promise.all(t.fields.filter((c) => c.ref).map(async (c) => {
    const r = tables[c.ref];
    const { rows } = await db.raw(`SELECT r.${r.pk} AS id, ${nameSql(tables, c.ref, 'r')} AS name FROM ${c.ref} r ORDER BY 2 LIMIT 2000`);
    out[c.name] = rows;
  }));
  return out;
}

/** Child records shown under a record (an application's scores and milestones). */
async function related(t, id) {
  const tables = await schema();
  return Promise.all((t.related || []).filter((n) => tables[n]).map(async (n) => {
    const child = tables[n];
    const col = child.columns.find((c) => c.ref === t.name).name;
    return { table: child, col, ...(await list(child, { where: { col, id: Number(id) }, limit: 20 })) };
  }));
}

/** True when the website's code depends on this exact value. */
const isLocked = (t, row) => !!row && (!!t.fixed || (t.locked || []).includes(row[t.nameCol]));

// Columns to show in a list: the first few that mean something at a glance.
const listColumns = (t) => t.columns.filter((c) => !c.pk && c.type !== 'longtext').slice(0, 6);

// Turn one submitted value into what the column stores, or throw a message for staff.
function parse(c, raw) {
  if (c.type === 'boolean') return raw === 'yes';
  const s = String(raw ?? '').trim();
  if (!s) {
    if (c.required) throw new DataError(`${c.label} is required.`);
    return null;
  }
  if (c.choices && !c.choices.includes(s)) throw new DataError(`Choose a value from the list for ${c.label}.`);
  if (c.ref && !validId(s)) throw new DataError(`Choose a value from the list for ${c.label}.`);
  if (c.type === 'integer' && !/^-?\d{1,9}$/.test(s)) throw new DataError(`${c.label} must be a whole number.`);
  if (c.type === 'numeric' && !/^-?\d{1,10}(\.\d+)?$/.test(s)) throw new DataError(`${c.label} must be a number, like 1250 or 99.50.`);
  if (c.type === 'date' && (!/^\d{4}-\d{2}-\d{2}$/.test(s) || Number.isNaN(Date.parse(s)) || new Date(s).toISOString().slice(0, 10) !== s)) throw new DataError(`${c.label} must be a real date.`);
  if (c.max && s.length > c.max) throw new DataError(`${c.label} is too long (${c.max} characters at most).`);
  if (c.type === 'longtext' && s.length > 10000) throw new DataError(`${c.label} is too long (10,000 characters at most).`);
  if (c.type === 'integer' || c.type === 'numeric') return Number(s);
  return c.name.endsWith('email') ? s.toLowerCase() : s;
}

// Database rules, in words staff can act on.
const CHECKS = {
  ck_openproblem_project_or_business: 'Choose a project or a business, not both.',
  ck_volunteerhours_project_or_business: 'Choose a project or a business, not both.',
  ck_volunteerhours_hours: 'Hours must be more than 0 and no more than 24.',
  ck_donation_amount: 'The donation must be more than 0.',
  ck_contact_email_format: 'Enter a full email address, like name@example.com.',
  ck_team_email_format: 'Enter a full email address, like name@example.com.',
  ck_newslettersubscriber_dates: 'The unsubscribed date can’t be before the subscribed date.',
  ck_document_year: 'Enter a year between 1990 and 2100.',
};
function friendly(err) {
  if (err instanceof DataError) return err;
  if (err.code === '23505') return new DataError('A record with these details already exists.');
  if (err.code === '23503') return new DataError(/still referenced/.test(err.detail || '') ? 'Other records use this one, so it can’t be deleted.' : 'One of the linked records no longer exists. Choose again.');
  if (err.code === '23514') return new DataError(CHECKS[err.constraint] || 'One of these values isn’t allowed. Check the numbers and dates.');
  if (err.code === '22003') return new DataError('One of the numbers is too large.');
  return err;
}

/** Add (id null) or change a record. Returns its ID. */
async function save(t, id, body, staffId) {
  if (t.mode !== 'edit') throw new DataError('These records can’t be changed here.');
  try {
    const newId = await db.transaction(async (trx) => {
      const before = id ? await trx(t.name).where(t.pk, id).forUpdate().first() : null;
      if (id && !before) throw new DataError('That record no longer exists.');
      if (!id && t.fixed) throw new DataError('The website relies on this list, so new values need a developer.');
      const row = {};
      for (const c of t.fields) {
        if (c.type === 'timestamp' || (c.name === t.nameCol && isLocked(t, before))) continue;
        row[c.name] = parse(c, body[c.name]);
      }
      if (t.name === 'applicationscore') {
        const { maxpoints } = await trx('rubriccriterion').where('criterionid', row.criterionid).first('maxpoints') || {};
        if (row.score < 0 || row.score > maxpoints) throw new DataError(`Score must be between 0 and ${maxpoints} for this criterion.`);
      }
      if (t.name === 'milestone') {
        // Credit whoever released the money; clear it if the release date is removed.
        row.releasedbystaffid = row.fundingreleaseddate ? (before && before.releasedbystaffid) || staffId : null;
      } else if (!id) for (const c of t.auto || []) row[c] = staffId;
      let savedId = id;
      if (id) { if (Object.keys(row).length) await trx(t.name).where(t.pk, id).update(row); }
      else savedId = (await trx(t.name).insert(row).returning(t.pk))[0][t.pk];
      await audit(staffId, id ? 'Update' : 'Create', t.name.toUpperCase(), savedId, trx);
      return savedId;
    });
    await refreshLists(true);
    return newId;
  } catch (err) { throw friendly(err); }
}

/** Delete a record. The database refuses if other records still need it. */
async function remove(t, id, staffId) {
  if (t.mode !== 'edit') throw new DataError('These records can’t be deleted here.');
  try {
    await db.transaction(async (trx) => {
      const row = await trx(t.name).where(t.pk, id).forUpdate().first();
      if (!row) throw new DataError('That record no longer exists.');
      if (isLocked(t, row)) throw new DataError('The website relies on this value, so it can’t be deleted.');
      await trx(t.name).where(t.pk, id).del();
      await audit(staffId, 'Delete', t.name.toUpperCase(), id, trx);
    });
    await refreshLists(true);
  } catch (err) { throw friendly(err); }
}

// The public form's dropdowns live in data/options.js. Keep them matching the tables staff can
// edit: existing order first, new values next, "Other" last. Checked at most once a minute.
let listsAt = 0;
const LISTS = [['countries', 'country', 'country', 'countryid'], ['usStates', 'usstate', 'state', 'stateid'], ['givingRanges', 'givingrange', 'givingrange', 'givingrangeid'],
  ['orgTypes', 'orgtype', 'orgtype', 'orgtypeid'], ['supportTypes', 'supporttype', 'supporttype', 'supporttypeid']];
async function refreshLists(now = false) {
  if (!now && Date.now() - listsAt < 60 * 1000) return;
  listsAt = Date.now();
  try {
    await Promise.all(LISTS.map(async ([key, table, col, pk]) => {
      const stored = await db(table).orderBy(pk).pluck(col);
      const isObj = key === 'supportTypes';
      const text = (o) => (isObj ? o.value : o);
      const kept = options[key].filter((o) => stored.includes(text(o)));
      const added = stored.filter((s) => !kept.some((o) => text(o) === s)).map((s) => (isObj ? { value: s, label: s } : s));
      const all = [...kept, ...added];
      options[key].splice(0, Infinity, ...all.filter((o) => text(o) !== 'Other'), ...all.filter((o) => text(o) === 'Other'));
    }));
  } catch (err) { console.error('Dropdown lists not refreshed:', err.message); } // keep the last good lists
}

module.exports = { DataError, getTable, overview, list, get, choices, related, isLocked, listColumns, save, remove, refreshLists };
