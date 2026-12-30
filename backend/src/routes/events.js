const express = require('express');
const EventModel = require('../models/Event');
const { requireRole } = require('../middleware/auth');

const router = express.Router();

// 快报的一切都挂在事件下面，列表在这里顺手把素材数和快报刊数一起算好
router.get('/', (req, res) => {
  res.json(EventModel.list(req.query.status));
});

router.get('/:id', (req, res) => {
  const event = EventModel.getById(req.params.id);
  if (!event) return res.status(404).json({ error: '事件不存在' });
  // 详情页要展示成员，直接拼好，省得前端再发一次
  event.members = EventModel.getMembers(event.id);
  res.json(event);
});

router.post('/', requireRole('admin'), (req, res) => {
  const { title, description, location, longitude, latitude, createdBy } = req.body;
  if (!title || !location || !createdBy) {
    return res.status(400).json({ error: '缺少必要字段：title, location, createdBy' });
  }
  const event = EventModel.create({ title, description, location, longitude, latitude, createdBy });
  // 创建人先按信息员身份加进来，方便在“我的事件”里直接看到
  EventModel.addMember(event.id, createdBy, 'reporter');
  res.json(event);
});

router.put('/:id', (req, res) => {
  const event = EventModel.update(req.params.id, req.body);
  if (!event) return res.status(404).json({ error: '事件不存在' });
  res.json(event);
});

// 关闭和归档走同一套状态流，只是最终落库的状态不同
router.post('/:id/close', (req, res) => {
  res.json(EventModel.close(req.params.id));
});
router.post('/:id/archive', (req, res) => {
  res.json(EventModel.archive(req.params.id));
});

// 成员管理，默认 reporter 角色，支持增删查
router.post('/:id/members', (req, res) => {
  const { userId, role } = req.body;
  EventModel.addMember(req.params.id, userId, role || 'reporter');
  res.json(EventModel.getMembers(req.params.id));
});
router.delete('/:id/members/:userId', (req, res) => {
  EventModel.removeMember(req.params.id, req.params.userId);
  res.json({ success: true });
});
router.get('/:id/members', (req, res) => {
  res.json(EventModel.getMembers(req.params.id));
});

module.exports = router;
