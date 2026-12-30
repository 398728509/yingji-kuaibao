const express = require('express');
const MaterialModel = require('../models/Material');
const { broadcast } = require('../websocket');
const { triggerGenerate } = require('../services/reportScheduler');

const router = express.Router();

router.get('/event/:eventId', (req, res) => {
  const materials = req.query.since
    ? MaterialModel.listByEventSince(req.params.eventId, req.query.since)
    : MaterialModel.listByEvent(req.params.eventId);
  res.json(materials);
});

router.get('/:id', (req, res) => {
  const material = MaterialModel.getById(req.params.id);
  if (!material) return res.status(404).json({ error: '素材不存在' });
  res.json(material);
});

router.post('/', (req, res) => {
  const { eventId, userId, type, content, filePath, fileSize, duration, thumbnailPath, tags } = req.body;
  if (!eventId || !userId || !type) {
    return res.status(400).json({ error: '缺少必要字段：eventId, userId, type' });
  }
  if (!['text', 'photo', 'voice', 'video'].includes(type)) {
    return res.status(400).json({ error: '类型必须为 text/photo/voice/video' });
  }
  const material = MaterialModel.create({
    eventId, userId, type, content, filePath, fileSize, duration, thumbnailPath, tags
  });

  broadcast({ type: 'material_created', eventId, materialId: material.id, userId, type });

  // 上报新素材就触发一次自动生成，30秒去抖
  triggerGenerate(eventId);

  // 图片走后台上 OCR，识别出来的文字会追加成一条 text 素材
  if (type === 'photo' && filePath) {
    processImageOcr(material.id, filePath, eventId, userId).catch(err => {
      console.error('后台OCR处理失败:', err.message);
    });
  }

  res.json(material);
});

async function processImageOcr(materialId, filePath, eventId, userId) {
  const cleanPath = filePath.startsWith('/') ? filePath.substring(1) : filePath;
  const fullPath = path.join(UPLOAD_BASE, cleanPath);

  if (!fs.existsSync(fullPath)) {
    console.log('OCR跳过: 文件不存在', fullPath);
    return;
  }

  try {
    const { data } = await Tesseract.recognize(fullPath, 'chi_sim+eng', {
      logger: () => {}
    });
    const ocrText = (data.text || '').trim();

    console.log('OCR识别结果:', ocrText ? ocrText.substring(0, 80) + (ocrText.length > 80 ? '...' : '') : '(无文字)');

    MaterialModel.updateOcrText(materialId, ocrText);

    if (ocrText && ocrText.length > 3) {
      const textMaterial = MaterialModel.create({
        eventId, userId,
        type: 'text',
        content: '[图片识别] ' + ocrText,
        tags: 'OCR'
      });

      broadcast({
        type: 'material_created',
        eventId,
        materialId: textMaterial.id,
        userId,
        type: 'text'
      });

      console.log('OCR文字素材已创建');
    }
  } catch (err) {
    console.error('OCR处理异常:', err.message);
  }
}

router.put('/:id/voice-text', (req, res) => {
  res.json(MaterialModel.updateVoiceText(req.params.id, req.body.text));
});
router.put('/:id/ocr-text', (req, res) => {
  res.json(MaterialModel.updateOcrText(req.params.id, req.body.text));
});
router.delete('/:id', (req, res) => {
  MaterialModel.delete(req.params.id);
  res.json({ success: true });
});

module.exports = router;
