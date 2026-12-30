const ReportModel = require('../models/Report');
const EventModel = require('../models/Event');
const PizZip = require('pizzip');
const path = require('path');
const fs = require('fs');

// 叙事段落 → Word OpenXML，版式对照历史快报文档
function contentToWordXml(contentData, event, report) {
  const title = contentData.title || event.title;
  const location = contentData.location || event.location || '';
  const paragraphs = (contentData.paragraphs || []).map(p => p.text || p);

  let xml = '';

  xml += `<w:p><w:pPr><w:jc w:val="center"/><w:spacing w:before="200" w:after="100"/></w:pPr><w:r><w:rPr><w:b/><w:sz w:val="32"/><w:color w:val="2B579A"/></w:rPr><w:t>宿州支队值班信息快报</w:t></w:r></w:p>`;

  xml += `<w:p><w:pPr><w:jc w:val="center"/><w:spacing w:after="200"/></w:pPr><w:r><w:rPr><w:sz w:val="22"/><w:color w:val="666666"/></w:rPr><w:t>（${report.version > 0 ? `第${report.version}期` : ''}）</w:t></w:r></w:p>`;

  xml += `<w:p><w:pPr><w:jc w:val="center"/><w:spacing w:after="200"/></w:pPr><w:r><w:rPr><w:b/><w:sz w:val="24"/><w:color w:val="333333"/></w:rPr><w:t>${escapeXml(title)}</w:t></w:r></w:p>`;

  xml += `<w:p><w:pPr><w:pBdr><w:bottom w:val="single" w:sz="6" w:space="1" w:color="CCCCCC"/></w:pBdr></w:pPr></w:p>`;
  if (report.summary) {
    xml += `<w:p><w:pPr><w:spacing w:before="80" w:after="80"/></w:pPr><w:r><w:rPr><w:i/><w:sz w:val="20"/><w:color w:val="2B579A"/></w:rPr><w:t>${escapeXml(report.summary)}</w:t></w:r></w:p>`;
    xml += `<w:p><w:r><w:rPr><w:sz w:val="20"/></w:rPr><w:t></w:t></w:r></w:p>`;
  }

  let paraCount = 0;
  for (const para of paragraphs) {
    // 跳过空段落和标题行
    if (!para || !para.trim()) continue;
    const trimmed = para.trim();

    // 签发/编辑信息用特殊格式
    if (trimmed.startsWith('签发人') || trimmed.startsWith('审核人') || trimmed.startsWith('编辑人')) {
      xml += `<w:p><w:pPr><w:spacing w:before="40" w:after="40"/></w:pPr><w:r><w:rPr><w:b/><w:sz w:val="20"/><w:color w:val="555555"/></w:rPr><w:t>${escapeXml(trimmed)}</w:t></w:r></w:p>`;
      continue;
    }

    // 普通段落
    xml += `<w:p><w:pPr><w:spacing w:before="80" w:after="80" w:line="360" w:lineRule="auto"/><w:ind w:firstLine="480"/></w:pPr><w:r><w:rPr><w:sz w:val="20"/></w:rPr><w:t>${escapeXml(trimmed)}</w:t></w:r></w:p>`;
    paraCount++;
  }

  xml += `<w:p><w:pPr><w:pBdr><w:top w:val="single" w:sz="6" w:space="1" w:color="CCCCCC"/></w:pBdr></w:pPr></w:p>`;
  const genTime = new Date().toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai', hour12: false });
  xml += `<w:p><w:r><w:rPr><w:sz w:val="16"/><w:color w:val="999999"/></w:rPr><w:t>生成时间：${escapeXml(genTime)}</w:t></w:r></w:p>`;

  return xml;
}

function escapeXml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function exportWord(reportId) {
  const report = ReportModel.getById(reportId);
  if (!report) throw new Error('快报不存在');
  const event = EventModel.getById(report.event_id);
  if (!event) throw new Error('事件不存在');

  let contentData = {};
  try { contentData = JSON.parse(report.content); } catch { contentData = {}; }

  // 兼容旧版7板块内容
  if (Array.isArray(contentData)) {
    contentData = convertOldContent(contentData);
  }

  const bodyXml = contentToWordXml(contentData, event, report);
  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"
            xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<w:body>${bodyXml}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:bottom="1440" w:left="1440" w:right="1440"/></w:sectPr></w:body></w:document>`;

  const contentTypeXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`;

  const _rels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`;

  const wordRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"/>`;

  const zip = new PizZip();
  zip.file('[Content_Types].xml', contentTypeXml);
  zip.file('_rels/.rels', _rels);
  zip.file('word/_rels/document.xml.rels', wordRels);
  zip.file('word/document.xml', documentXml);

  return zip.generate({ type: 'nodebuffer' });
}

// 兼容旧版7板块内容 → 叙事段落
function convertOldContent(sections) {
  const paragraphs = [];
  paragraphs.push('宿州支队值班信息快报');
  paragraphs.push('');

  for (const sec of sections) {
    if (!sec.items || sec.items.length === 0) continue;
    paragraphs.push(`【${sec.name || sec.key}】`);
    for (const item of sec.items) {
      paragraphs.push(item);
    }
  }
  paragraphs.push('');
  paragraphs.push('签发人：待定');
  paragraphs.push('编辑人：待定');

  return {
    version: 'narrative-v1',
    title: sections[0]?.name || '',
    location: '',
    paragraphs: paragraphs.map((p, i) => ({ index: i, text: p })),
    sourceIds: []
  };
}

function exportHtml(reportId) {
  const report = ReportModel.getById(reportId);
  if (!report) throw new Error('快报不存在');
  const event = EventModel.getById(report.event_id);
  if (!event) throw new Error('事件不存在');

  let contentData = {};
  try { contentData = JSON.parse(report.content); } catch { contentData = {}; }

  if (Array.isArray(contentData)) {
    contentData = convertOldContent(contentData);
  }

  const title = contentData.title || event.title;
  const location = contentData.location || event.location || '';
  const paragraphs = (contentData.paragraphs || []).map(p => p.text || p);

  const paraHtml = paragraphs
    .filter(p => p && p.trim())
    .map(p => {
      const trimmed = p.trim();
      if (trimmed.startsWith('签发人') || trimmed.startsWith('审核人') || trimmed.startsWith('编辑人')) {
        return `<p class="signoff">${trimmed}</p>`;
      }
      if (trimmed === title || trimmed === '宿州支队值班信息快报') {
        return '';
      }
      return `<p>${trimmed}</p>`;
    })
    .filter(Boolean)
    .join('');

  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<title>应急快报 - ${title} - 第${report.version}期</title>
<style>
  @page { margin: 2.5cm 2cm; }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    font-family: 'SimSun', 'STSong', '宋体', 'PingFang SC', 'Microsoft YaHei', serif;
    color: #333; line-height: 2; padding: 40px; max-width: 750px; margin: 0 auto;
  }
  .header { text-align: center; margin-bottom: 30px; }
  .header h1 { font-size: 24px; color: #2B579A; font-weight: 700; letter-spacing: 2px; }
  .header .issue { font-size: 16px; color: #666; margin-top: 6px; }
  .header .subtitle { font-size: 18px; color: #333; margin-top: 12px; font-weight: 600; }
  .divider { border: none; border-top: 1px solid #ccc; margin: 20px 0; }
  .summary { background: #f5f8ff; padding: 12px 18px; border-radius: 6px; margin-bottom: 20px; font-size: 14px; color: #2B579A; border-left: 3px solid #2B579A; }
  p { text-indent: 2em; margin-bottom: 8px; font-size: 15px; }
  p.signoff { text-indent: 0; font-weight: 600; color: #555; margin-bottom: 4px; }
  .diff-note { background: #fffbe6; padding: 10px 16px; border-radius: 6px; margin-bottom: 20px; font-size: 13px; color: #ad8b00; }
  .footer { margin-top: 30px; padding-top: 16px; border-top: 1px solid #eee; font-size: 12px; color: #999; text-align: center; }
  @media print { body { padding: 0; } }
</style>
</head>
<body>
<div class="header">
  <h1>宿州支队值班信息快报</h1>
  <div class="issue">（第${report.version}期）</div>
  <div class="subtitle">${title}</div>
</div>
<hr class="divider">
${report.diff_notes ? `<div class="diff-note">${report.diff_notes}</div>` : ''}
${report.summary ? `<div class="summary">${report.summary}</div>` : ''}
${paraHtml}
<div class="footer">
  <p>生成时间：${new Date().toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai', hour12: false })} · 应急快报系统自动生成</p>
  ${report.reviewed_at ? `<p>审阅定稿：${report.reviewed_at}</p>` : ''}
</div>
</body>
</html>`;
}

module.exports = { exportWord, exportHtml };
