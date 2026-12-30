const MaterialModel = require('../models/Material');
const ReportModel = require('../models/Report');
const EventModel = require('../models/Event');
const { generateNarrative, generateSummaryAI, detectConflictsAI } = require('./sparkAI');
const { broadcast } = require('../websocket');

// 叙事段落式快报引擎，版式对照历史快报文档
async function generateReport(eventId) {
  const event = EventModel.getById(eventId);
  if (!event) throw new Error('事件不存在');
  const materials = MaterialModel.listByEvent(eventId);
  const lastReport = ReportModel.getLatestByEvent(eventId);
  const version = ReportModel.getNextVersion(eventId);

  // 挑出有文字内容的素材，按时间排
  const textEntries = [];
  for (const m of materials) {
    let text = null;
    if (m.type === 'text') text = m.content;
    else if (m.type === 'voice') text = m.voice_text;
    else if (m.type === 'photo') text = m.ocr_text || m.content || null;
    if (text && text.trim().length > 2) {
      textEntries.push({ text: text.trim(), user: m.user_name, time: m.created_at, id: m.id });
    }
  }
  textEntries.sort((a, b) => new Date(a.time) - new Date(b.time));

  // 按文本相似度去重，把指挥中心重复播报的过滤掉
  const uniqueEntries = [];
  const seen = new Set();
  for (const entry of textEntries) {
    const key = entry.text.replace(/报告指挥中心/g, '').slice(0, 80);
    if (seen.has(key)) continue;
    seen.add(key);
    uniqueEntries.push(entry);
  }

  // 正文优先走 AI 叙事，拿不到就降级成时间线
  let paragraphs = [];
  if (uniqueEntries.length > 0) {
    const narrativeResult = await generateNarrative(event.title, uniqueEntries, event.location);
    paragraphs = (narrativeResult && narrativeResult.length > 0)
      ? narrativeResult
      : buildFallbackNarrative(event.title, uniqueEntries, event.location);
  } else {
    paragraphs = [
      '宿州支队值班信息快报',
      event.title,
      '暂无现场文字素材，快报将在收到素材后生成。',
      '编辑人：待定',
      '签发人：待定'
    ];
  }

  const narrativeText = paragraphs.join('\n\n');
  const summary = await generateSummaryAI(event.title, narrativeText);

  // 差异说明记本轮新增素材数，有信息矛盾再补一句提醒
  let diffNotes = lastReport
    ? `本周期新增 ${materials.filter(m => new Date(m.created_at) > new Date(lastReport.created_at)).length} 条素材`
    : '首版快报生成';
  const conflicts = await detectConflictsAI(materials);
  if (conflicts.length > 0) {
    diffNotes += ' | ' + conflicts.length + ' 处信息矛盾待核实';
  }

  paragraphs = buildFinalParagraphs(paragraphs, event.title);

  const content = JSON.stringify({
    version: 'narrative-v1',
    title: event.title,
    location: event.location || '',
    paragraphs: paragraphs.map((p, i) => ({ index: i, text: p })),
    sourceIds: uniqueEntries.map(e => e.id)
  });

  const report = ReportModel.create({
    eventId,
    version,
    content,
    summary,
    diffNotes,
    generatedBy: 'ai'
  });

  ReportModel.linkMaterials(report.id, uniqueEntries.map(e => e.id));
  broadcast({ type: 'report_generated', eventId, reportId: report.id, version, summary, diffNotes });

  return report;
}

// AI 不可用时的兜底：按时间线把素材拼进正文
function buildFallbackNarrative(eventTitle, entries, location) {
  if (entries.length === 0) {
    return ['宿州支队值班信息快报', eventTitle, '暂无素材', '签发人：待定', '编辑人：待定'];
  }
  return [
    '宿州支队值班信息快报',
    eventTitle,
    entries[0].text.replace('报告指挥中心：', ''),
    ...entries.slice(1).map(e => e.text.replace('报告指挥中心：', '')),
    '签发人：待定',
    '编辑人：待定'
  ];
}

// 收尾：去掉与标题雷同的段落，补齐签发人/编辑人，顺带去重
function buildFinalParagraphs(paragraphs, eventTitle) {
  if (!paragraphs || paragraphs.length < 3) return paragraphs;

  const result = [];
  for (let i = 0; i < paragraphs.length; i++) {
    let p = paragraphs[i];
    if (!p || !p.trim()) continue;
    p = p.trim();

    if (p === '宿州支队值班信息快报') continue;
    if (p === eventTitle || p.includes(eventTitle)) continue;
    if (p.startsWith('宿州支队值班信息')) continue;
    if (p.endsWith('快报') && p.length < 30) continue;
    if (p.endsWith('快报') && !p.includes('年') && !p.includes('时')) continue;

    if (p.includes('签发人') || p.includes('编辑人')) {
      result.push(p.replace(/XXX/g, '待定'));
      continue;
    }

    // 已收段落里有过分相似的就不重复加
    if (result.length > 2) {
      const isDuplicate = result.some(existing => {
        const e = existing.trim();
        if (!e) return false;
        const overlap = commonPrefixLength(p, e);
        return overlap > 15 && overlap / Math.max(p.length, 1) > 0.3;
      });
      if (isDuplicate) continue;
    }

    result.push(p);
  }

  const final = ['宿州支队值班信息快报', eventTitle, ...result];

  const hasSignoff = final.some(p => p.includes('签发人'));
  const hasEditor = final.some(p => p.includes('编辑人'));
  if (!hasEditor) final.push('编辑人：待定');
  if (!hasSignoff) final.push('签发人：待定');

  // 去掉连续重复的行
  const deduped = [];
  for (const p of final) {
    const last = deduped[deduped.length - 1];
    if (last && last === p) continue;
    deduped.push(p);
  }

  return deduped;
}

function commonPrefixLength(a, b) {
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  return i;
}

module.exports = { generateReport };
