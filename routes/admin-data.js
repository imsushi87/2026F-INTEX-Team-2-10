/**
 * routes/admin-data.js — the Data screens (/admin/data): look after every table without SQL.
 * Admins and Editors can view, add and edit (manageData, checked where this router is mounted);
 * only Admins can delete. What each table allows is set in data/data-tables.js.
 */
const express = require('express');
const data = require('../services/data-tables');
const { requirePermission } = require('../middleware/auth');

const router = express.Router();
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

router.get('/', wrap(async (req, res) => res.render('admin/data-home', { title: 'Data', groups: await data.overview() })));

// Every other route needs a table from our list; anything else is a 404.
router.param('table', (req, res, next, name) => {
  data.getTable(name).then((t) => { req.table = t; next(t ? undefined : 'route'); }, next);
});
const url = (t, rest = '') => `/admin/data/${t.name}${rest}`;

router.get('/:table', wrap(async (req, res) => {
  const t = req.table;
  const q = String(req.query.q || '').trim().slice(0, 100);
  const page = Math.min(Math.max(Number.parseInt(req.query.page, 10) || 1, 1), 1000);
  res.render('admin/data-list', { title: t.label, t, q, page, columns: data.listColumns(t), ...(await data.list(t, { q, page })) });
}));

// One form for adding and editing. After a mistake it comes back with what they typed.
async function renderForm(req, res, row, values, error = null) {
  const t = req.table;
  res.render('admin/data-edit', {
    title: row ? `${t.label}: record ${row[t.pk]}` : `${t.label}: new record`, t, row, values, error,
    locked: data.isLocked(t, row), choices: await data.choices(t), related: row ? await data.related(t, row[t.pk]) : [],
    listColumns: data.listColumns, today: new Date().toISOString().slice(0, 10),
  });
}
router.get('/:table/new', wrap(async (req, res, next) => {
  const t = req.table;
  if (t.mode !== 'edit' || t.fixed) return next();
  const values = {};
  for (const c of t.fields) {
    values[c.name] = typeof req.query[c.name] === 'string' ? req.query[c.name] // "Add" under another record fills in the link
      : c.preset === 'today' ? new Date().toISOString().slice(0, 10) : c.preset ?? '';
  }
  return renderForm(req, res, null, values);
}));
router.get('/:table/:id', wrap(async (req, res, next) => {
  const row = await data.get(req.table, req.params.id);
  return row ? renderForm(req, res, row, row) : next();
}));

router.post('/:table/:id', wrap(async (req, res, next) => {
  const t = req.table;
  const isNew = req.params.id === 'new';
  const row = isNew ? null : await data.get(t, req.params.id);
  if (isNew ? t.mode !== 'edit' || t.fixed : !row) return next();
  try {
    const id = await data.save(t, row ? row[t.pk] : null, req.body, req.staff.id);
    req.session.flash = { type: 'success', text: row ? 'Saved.' : 'Record added.' };
    return res.redirect(303, url(t, `/${id}`));
  } catch (err) {
    if (!(err instanceof data.DataError)) throw err;
    const values = { ...row, ...req.body };
    for (const c of t.fields) if (c.type === 'boolean') values[c.name] = req.body[c.name] === 'yes';
    return renderForm(req, res.status(422), row, values, err.message);
  }
}));

router.post('/:table/:id/delete', requirePermission('deleteData'), wrap(async (req, res, next) => {
  const t = req.table;
  const row = await data.get(t, req.params.id);
  if (!row) return next();
  try {
    if (req.body.confirm !== 'yes') throw new data.DataError('Tick the box to confirm you want to delete this record.');
    await data.remove(t, row[t.pk], req.staff.id);
    req.session.flash = { type: 'success', text: 'Record deleted.' };
    return res.redirect(303, url(t));
  } catch (err) {
    if (!(err instanceof data.DataError)) throw err;
    req.session.flash = { type: 'error', text: err.message };
    return res.redirect(303, url(t, `/${row[t.pk]}`));
  }
}));

module.exports = router;
