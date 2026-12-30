const express = require('express');
const TemplateModel = require('../models/Template');
const { requireRole } = require('../middleware/auth');

const router = express.Router();

// 模板只有管理员能改动，其余角色只读
router.get('/', (req, res) => res.json(TemplateModel.list()));
router.get('/default', (req, res) => res.json(TemplateModel.getDefault()));

router.post('/', requireRole('admin'), (req, res) => {
  const { name, config, createdBy } = req.body;
  if (!name || !config) {
    return res.status(400).json({ error: '缺少必要字段' });
  }
  res.json(TemplateModel.create({ name, config, createdBy }));
});

router.post('/:id/default', requireRole('admin'), (req, res) => {
  TemplateModel.setDefault(req.params.id);
  res.json({ success: true });
});

router.put('/:id', requireRole('admin'), (req, res) => {
  const { name, config } = req.body;
  if (!name || !config) return res.status(400).json({ error: '缺少必要字段' });
  const t = TemplateModel.update(req.params.id, { name, config });
  if (!t) return res.status(404).json({ error: '模板不存在' });
  res.json(t);
});

router.delete('/:id', requireRole('admin'), (req, res) => {
  TemplateModel.delete(req.params.id);
  res.json({ success: true });
});

module.exports = router;
