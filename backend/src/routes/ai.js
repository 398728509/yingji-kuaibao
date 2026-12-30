const express = require('express');
const path = require('path');
const fs = require('fs');
const MaterialModel = require('../models/Material');
const { voiceToText, imageOcr, classifyMaterial, detectConflicts } = require('../services/huaweiAI');
const { broadcast } = require('../websocket');

const router = express.Router();

// 素材文件都在 backend/uploads 下，这里拼出绝对路径交给 AI 服务
function assetPath(relative) {
  return path.join(__dirname, '..', '..', relative);
}

router.post('/voice-to-text/:materialId', async (req, res) => {
  try {
    const material = MaterialModel.getById(req.params.materialId);
    if (!material) return res.status(404).json({ error: '素材不存在' });
    if (material.type !== 'voice') return res.status(400).json({ error: '素材不是语音类型' });

    const text = await voiceToText(assetPath(material.file_path));
    if (text) {
      MaterialModel.updateVoiceText(material.id, text);
      broadcast({ type: 'voice_transcribed', materialId: material.id, eventId: material.event_id, text });
    }
    res.json({ materialId: material.id, text });
  } catch (err) {
    console.error('语音转文字失败:', err);
    res.status(500).json({ error: '处理失败' });
  }
});

router.post('/ocr/:materialId', async (req, res) => {
  try {
    const material = MaterialModel.getById(req.params.materialId);
    if (!material) return res.status(404).json({ error: '素材不存在' });
    if (material.type !== 'photo') return res.status(400).json({ error: '素材不是图片类型' });
    const text = await imageOcr(assetPath(material.file_path));
    if (text) MaterialModel.updateOcrText(material.id, text);
    res.json({ materialId: material.id, text });
  } catch (err) {
    console.error('图片OCR失败:', err);
    res.status(500).json({ error: '处理失败' });
  }
});

// 把事件下还没处理的语音、图片一次性全跑完，返回统计和失败明细
router.post('/batch-process/:eventId', async (req, res) => {
  try {
    const jobs = [];
    for (const m of MaterialModel.listByEvent(req.params.eventId)) {
      if (m.type === 'voice' && !m.voice_text) jobs.push({ type: 'voice', m });
      else if (m.type === 'photo' && !m.ocr_text) jobs.push({ type: 'photo', m });
    }

    const results = { transcribed: 0, ocr: 0, errors: [] };
    for (const { type, m } of jobs) {
      try {
        const filePath = assetPath(m.file_path);
        if (!fs.existsSync(filePath)) continue;
        const text = type === 'voice' ? await voiceToText(filePath) : await imageOcr(filePath);
        if (!text) continue;
        if (type === 'voice') {
          MaterialModel.updateVoiceText(m.id, text);
          results.transcribed++;
        } else {
          MaterialModel.updateOcrText(m.id, text);
          results.ocr++;
        }
      } catch (err) {
        results.errors.push({ materialId: m.id, error: err.message });
      }
    }
    res.json(results);
  } catch (err) {
    console.error('批量处理失败:', err);
    res.status(500).json({ error: '批量处理失败' });
  }
});

router.post('/detect-conflicts/:eventId', (req, res) => {
  const conflicts = detectConflicts(MaterialModel.listByEvent(req.params.eventId));
  res.json({ eventId: req.params.eventId, conflicts });
});

router.post('/classify', (req, res) => {
  const { text } = req.body;
  if (!text) return res.status(400).json({ error: '缺少 text 参数' });
  res.json({ text: text.substring(0, 50), category: classifyMaterial(text) });
});

module.exports = router;
