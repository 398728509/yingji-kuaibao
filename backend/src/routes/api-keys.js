const express = require('express');
const { v4: uuidv4 } = require('uuid');
const crypto = require('crypto');
const { db } = require('../models/database');
const { authMiddleware, requireRole } = require('../middleware/auth');

const router = express.Router();

db.exec(
  "CREATE TABLE IF NOT EXISTS api_keys (" +
  "  id TEXT PRIMARY KEY," +
  "  name TEXT NOT NULL," +
  "  api_key TEXT NOT NULL UNIQUE," +
  "  prefix TEXT NOT NULL," +
  "  created_by TEXT," +
  "  created_at TEXT DEFAULT (datetime('now','localtime'))," +
  "  last_used_at TEXT," +
  "  status TEXT DEFAULT 'active' CHECK(status IN ('active','revoked'))," +
  "  permission TEXT DEFAULT 'read' CHECK(permission IN ('read','write','admin'))" +
  ")"
);

router.get('/', authMiddleware, requireRole('admin'), (req, res) => {
  try {
    const apiKeys = db.prepare(
      "SELECT ak.id, ak.name, ak.prefix, ak.created_at, ak.last_used_at, ak.status, ak.permission," +
      "  u.display_name as created_by_name" +
      " FROM api_keys ak" +
      " LEFT JOIN users u ON ak.created_by = u.id" +
      " ORDER BY ak.created_at DESC"
    ).all();
    res.json(apiKeys);
  } catch (err) {
    console.error('查询API密钥列表失败:', err);
    res.status(500).json({ error: 'Failed to list API keys' });
  }
});

router.post('/', authMiddleware, requireRole('admin'), (req, res) => {
  try {
    const { name, permission = 'read' } = req.body;
    if (!name || !name.trim()) {
      return res.status(400).json({ error: 'Please provide a key name' });
    }
    const id = uuidv4();
    const rawKey = 'yk_' + crypto.randomBytes(24).toString('hex');
    const prefix = rawKey.substring(0, 14) + '...';
    db.prepare(
      "INSERT INTO api_keys (id, name, api_key, prefix, created_by, permission) VALUES (?,?,?,?,?,?)"
    ).run(id, name.trim(), rawKey, prefix, req.user.id, permission);
    res.json({
      success: true,
      id, name: name.trim(), apiKey: rawKey, prefix, permission,
      message: 'API key created. Save it now - it will not be shown again.'
    });
  } catch (err) {
    console.error('创建API密钥失败:', err);
    res.status(500).json({ error: 'Failed to create API key' });
  }
});

router.delete('/:id', authMiddleware, requireRole('admin'), (req, res) => {
  try {
    db.prepare("UPDATE api_keys SET status = ? WHERE id = ?").run('revoked', req.params.id);
    res.json({ success: true });
  } catch (err) {
    console.error('撤销API密钥失败:', err);
    res.status(500).json({ error: 'Failed to revoke' });
  }
});

router.post('/verify', authMiddleware, (req, res) => {
  try {
    const { apiKey } = req.body;
    if (!apiKey) return res.status(400).json({ error: 'Missing apiKey' });
    const keyRecord = db.prepare(
      "SELECT id, name, permission FROM api_keys WHERE api_key = ? AND status = ?"
    ).get(apiKey, 'active');
    if (!keyRecord) return res.status(403).json({ error: 'Invalid or revoked key' });
    db.prepare("UPDATE api_keys SET last_used_at = datetime('now','localtime') WHERE id = ?").run(keyRecord.id);
    res.json({ valid: true, id: keyRecord.id, name: keyRecord.name, permission: keyRecord.permission });
  } catch (err) {
    console.error('校验API密钥失败:', err);
    res.status(500).json({ error: 'Verification failed' });
  }
});

// 接入方不用翻代码，看这份清单就能直接对接
router.get('/endpoints', authMiddleware, requireRole('admin'), (req, res) => {
  const eps = [];
  const push = (method, path, desc, auth) => eps.push({ method, path, desc, auth });

  push('GET',    '/api/auth/me',                'Current user info', 'JWT');
  push('POST',   '/api/auth/login',             'Login', 'None');
  push('POST',   '/api/auth/register',          'Register (invite code)', 'None');
  push('GET',    '/api/events',                 'List events', 'JWT');
  push('GET',    '/api/events/:id',             'Event detail', 'JWT');
  push('POST',   '/api/events',                 'Create event', 'JWT');
  push('PUT',    '/api/events/:id',             'Update event', 'JWT');
  push('POST',   '/api/events/:id/close',       'Close event', 'JWT');
  push('GET',    '/api/materials/event/:id',    'List materials', 'JWT');
  push('POST',   '/api/materials',              'Upload material', 'JWT');
  push('DELETE', '/api/materials/:id',          'Delete material', 'JWT');
  push('GET',    '/api/reports/event/:id',      'List reports', 'JWT');
  push('POST',   '/api/reports/generate/:id',   'Generate report', 'JWT');
  push('POST',   '/api/reports/:id/finalize',   'Finalize report', 'JWT');
  push('GET',    '/api/reports/:id/export/word', 'Export Word', 'JWT');
  push('GET',    '/api/reports/:id/export/html', 'Export HTML', 'JWT');
  push('GET',    '/api/users',                  'List users', 'JWT+Admin');
  push('PUT',    '/api/users/:id',              'Update user', 'JWT+Admin');
  push('GET',    '/api/templates',              'List templates', 'JWT');
  push('POST',   '/api/templates',              'Create template', 'JWT+Admin');
  push('GET',    '/api/auth/invite-codes',      'List invite codes', 'JWT+Admin');
  push('POST',   '/api/auth/invite-codes',      'Generate invite codes', 'JWT+Admin');
  push('GET',    '/api/auth/pending-users',     'List pending users', 'JWT+Admin');
  push('PUT',    '/api/auth/pending-users/:id', 'Review pending user', 'JWT+Admin');
  push('GET',    '/api/api-keys',               'List API keys', 'JWT+Admin');
  push('POST',   '/api/api-keys',               'Create API key', 'JWT+Admin');
  push('DELETE', '/api/api-keys/:id',           'Revoke API key', 'JWT+Admin');
  push('POST',   '/api/upload',                 'Upload file', 'JWT');

  res.json(eps);
});

module.exports = router;
