const express = require('express');
const path = require('path');
const fs = require('fs');
const multer = require('multer');
const uuidv4 = require('uuid').v4;
const ReportModel = require('../models/Report');
const { generateReport } = require('../services/reportGenerator');
const { exportWord, exportHtml } = require('../services/exportService');

const router = express.Router();

// 管理员上传的快报文档统一落在 uploads/reports，用一份 _records.json 记账
const REPORT_UPLOAD_DIR = path.join(__dirname, '..', '..', 'uploads', 'reports');
if (!fs.existsSync(REPORT_UPLOAD_DIR)) fs.mkdirSync(REPORT_UPLOAD_DIR, { recursive: true });

const reportUpload = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => cb(null, REPORT_UPLOAD_DIR),
    filename: (req, file, cb) => cb(null, uuidv4() + (path.extname(file.originalname).toLowerCase() || '.bin'))
  }),
  limits: { fileSize: 50 * 1024 * 1024, files: 1 }
});

const recordsFile = () => path.join(REPORT_UPLOAD_DIR, '_records.json');
const readRecords = () => {
  if (!fs.existsSync(recordsFile())) return [];
  try { return JSON.parse(fs.readFileSync(recordsFile(), 'utf8')); } catch { return []; }
};
const writeRecords = (list) => fs.writeFileSync(recordsFile(), JSON.stringify(list, null, 2));

router.get('/event/:eventId', (req, res) => {
  res.json(ReportModel.listByEvent(req.params.eventId));
});

router.get('/event/:eventId/latest', (req, res) => {
  const report = req.query.final === 'true'
    ? ReportModel.getLatestFinalByEvent(req.params.eventId)
    : ReportModel.getLatestByEvent(req.params.eventId);
  if (!report) return res.json(null);
  report.materials = ReportModel.getLinkedMaterials(report.id);
  res.json(report);
});

// 导出路由必须先注册，否则会被 /:id 抢走
router.get('/:id/export/word', (req, res) => {
  try {
    const buf = exportWord(req.params.id);
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
    res.setHeader('Content-Disposition', `attachment; filename="report_v1.docx"`);
    res.send(buf);
  } catch (err) {
    res.status(404).json({ error: err.message });
  }
});

router.get('/:id/export/pdf', (req, res) => {
  try {
    const html = exportHtml(req.params.id);
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Content-Disposition', `inline; filename="report_v1.html"`);
    res.send(html);
  } catch (err) {
    res.status(404).json({ error: err.message });
  }
});

router.get('/:id/export/html', (req, res) => {
  try {
    const html = exportHtml(req.params.id);
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.send(html);
  } catch (err) {
    res.status(404).json({ error: err.message });
  }
});

router.post('/upload-doc', reportUpload.single('file'), (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: '请选择要上传的文件' });
    const originalName = Buffer.from(req.file.originalname, 'latin1').toString('utf8');
    const fileInfo = {
      id: uuidv4(),
      filePath: '/uploads/reports/' + req.file.filename,
      originalName,
      size: req.file.size,
      mimetype: req.file.mimetype,
      title: req.body.title || originalName.replace(/\.[^/.]+$/, ''),
      eventId: req.body.eventId || null,
      uploadedBy: req.user?.id || null,
      created_at: new Date().toISOString()
    };
    const records = readRecords();
    records.push(fileInfo);
    writeRecords(records);
    console.log('管理员上传快报文档:', originalName);
    res.json(fileInfo);
  } catch (err) {
    res.status(500).json({ error: err.message || '上传失败' });
  }
});

router.get('/uploaded-docs', (req, res) => {
  const records = readRecords();
  res.json(records.sort((a, b) => new Date(b.created_at) - new Date(a.created_at)));
});

router.delete('/upload-doc/:id', (req, res) => {
  const records = readRecords();
  const idx = records.findIndex(r => r.id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: '记录不存在' });
  const docFilePath = path.join(__dirname, '..', '..', records[idx].filePath);
  if (fs.existsSync(docFilePath)) fs.unlinkSync(docFilePath);
  records.splice(idx, 1);
  writeRecords(records);
  res.json({ success: true });
});

router.get('/:id', (req, res) => {
  const report = ReportModel.getById(req.params.id);
  if (!report) return res.status(404).json({ error: '快报不存在' });
  report.materials = ReportModel.getLinkedMaterials(report.id);
  res.json(report);
});

router.post('/generate/:eventId', async (req, res) => {
  try {
    res.json(await generateReport(req.params.eventId));
  } catch (err) {
    console.error('手动生成快报失败:', err.message);
    res.status(500).json({ error: err.message });
  }
});

router.post('/:id/finalize', (req, res) => {
  res.json(ReportModel.finalize(req.params.id, req.body.reviewerId));
});

module.exports = router;
