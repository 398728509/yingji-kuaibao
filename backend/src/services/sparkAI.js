// 讯飞星火 AI，负责快报内容分析与生成
const crypto = require('crypto');
const { URL } = require('url');
const path = require('path');

let WebSocket;
try { WebSocket = require('ws'); } catch {
  try { WebSocket = require(path.join(__dirname, 'ws')); } catch {}
}

// 讯飞星火凭据从环境变量读取（backend/.env），避免硬编码泄露
const APP_ID = process.env.SPARK_APP_ID || '';
const API_KEY = process.env.SPARK_API_KEY || '';
const API_SECRET = process.env.SPARK_API_SECRET || '';

if (!APP_ID || !API_KEY || !API_SECRET) {
  console.warn('[warn]: 讯飞星火凭据未配置 (SPARK_APP_ID / SPARK_API_KEY / SPARK_API_SECRET)，AI 生成功能不可用');
}
const WS_URL = 'wss://spark-api.xf-yun.com/v4.0/chat';
const DOMAIN = '4.0Ultra';

function getAuthUrl() {
  const parsed = new URL(WS_URL);
  const host = parsed.host;
  const pathname = parsed.pathname;
  const now = new Date().toUTCString();
  const tmp = `host: ${host}\ndate: ${now}\nGET ${pathname} HTTP/1.1`;
  const sha = crypto.createHmac('sha256', API_SECRET).update(tmp).digest('base64');
  const authorizationOrigin = `api_key="${API_KEY}", algorithm="hmac-sha256", headers="host date request-line", signature="${sha}"`;
  const authorization = Buffer.from(authorizationOrigin).toString('base64');
  return `${WS_URL}?authorization=${authorization}&date=${encodeURIComponent(now)}&host=${host}`;
}

async function askSpark(systemPrompt, userMessage, options = {}) {
  if (!WebSocket) throw new Error('WebSocket 模块未安装');
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(getAuthUrl());
    let answer = '';
    let timedOut = false;
    const timeout = setTimeout(() => {
      timedOut = true;
      try { ws.close(); } catch {}
      reject(new Error('星火API请求超时'));
    }, options.timeout || 45000);

    ws.on('open', () => {
      ws.send(JSON.stringify({
        header: { app_id: APP_ID, uid: 'yingji-kuaibao' },
        parameter: { chat: { domain: DOMAIN, temperature: options.temperature ?? 0.1, max_tokens: options.maxTokens || 4096, top_k: 4 } },
        payload: { message: { text: [
          ...(systemPrompt ? [{ role: 'system', content: systemPrompt }] : []),
          { role: 'user', content: userMessage }
        ]}}
      }));
    });

    ws.on('message', (data) => {
      if (timedOut) return;
      const res = JSON.parse(data.toString());
      if (res.header.code !== 0) { ws.close(); reject(new Error(`星火API错误 ${res.header.code}: ${res.header.message}`)); return; }
      const texts = res.payload?.choices?.text || [];
      for (const t of texts) answer += t.content || '';
      if (res.header.status === 2) { clearTimeout(timeout); ws.close(); resolve(answer.trim()); }
    });
    ws.on('error', (e) => { clearTimeout(timeout); reject(e); });
  });
}

// 叙事段落式快报的生成提示词，输入已预处理过
const NARRATIVE_PROMPT = [
  '你是一名应急快报值班编辑。请根据下方提供的汇总信息，编写一篇完整的应急快报。',
  '',
  '## 输出格式',
  '每段用 ||| 分隔，严格按以下顺序：',
  '第1段：宿州支队值班信息快报',
  '第2段：事件标题（从事件标题和素材提取）',
  '第3段及以后：正文段落（按时间顺序叙述）',
  '倒数第2段：编辑人：XXX',
  '最后1段：签发人：XXX',
  '',
  '## 正文写作要求',
  '- 第1段正文必须完整描述：报警时间、报警内容、所有调派力量汇总',
  '- 各消防站出动信息合并叙述（不要逐条罗列）',
  '- 关键时间节点单独成段',
  '- 使用新闻通稿语气，客观简洁',
  '- 禁止使用引号、列表符号、编号',
  '- 禁止输出素材原文',
  '- 每个段落为连贯的完整句子'
].join('\n');

async function generateNarrative(eventTitle, uniqueEntries, location) {
  // 把素材合并成一段，交给模型
  const materialSummary = uniqueEntries.map(e => e.text).join('\n');
  
  if (!materialSummary.trim()) return null;

  const userMsg = [
    '事件标题：' + eventTitle,
    '地点：' + (location || '未知'),
    '',
    '现场上报的素材（已按时间排序）：',
    materialSummary,
    '',
    '请按格式要求生成快报。'
  ].join('\n');

  try {
    const result = await askSpark(NARRATIVE_PROMPT, userMsg, { 
      temperature: 0.1, 
      maxTokens: 4096, 
      timeout: 60000 
    });
    
    const paragraphs = result.split('|||').map(p => p.trim()).filter(Boolean);
    return paragraphs.length > 0 ? paragraphs : null;
  } catch {
    return null;
  }
}

const CONFLICT_PROMPT = `你是一名应急信息审核员。检查以下素材列表中是否存在信息矛盾（如时间矛盾、力量数据矛盾、伤亡数字矛盾等）。
请对比分析，如果发现矛盾，列出每条矛盾并说明矛盾的具体内容和建议修正方式。
如果没有矛盾，回复"无矛盾"。
按格式输出每条：矛盾内容 | 矛盾详情 | 建议处理方式`;

async function detectConflictsAI(materials) {
  if (!materials || materials.length < 2) return [];
  const texts = materials.map((m, i) => {
    const t = m.type === 'text' ? m.content : (m.ocr_text || m.voice_text || '');
    return '[' + (i+1) + '] ' + t;
  }).filter(t => t.length > 10).join('\n');
  if (!texts) return [];
  try {
    const result = await askSpark(CONFLICT_PROMPT, texts, { temperature: 0.1, maxTokens: 1024, timeout: 20000 });
    if (result.includes('无矛盾')) return [];
    return result.split('\n').filter(l => l.includes('|')).map(l => {
      const parts = l.split('|');
      return { content: (parts[0] || '').trim(), detail: (parts[1] || '').trim(), suggestion: (parts[2] || '').trim() };
    });
  } catch { return []; }
}

async function generateSummaryAI(eventTitle, narrativeText) {
  const prompt = '请根据以下快报内容，生成一段不超过80字的简明摘要，格式如：【地点】时间，核心摘要。直接输出摘要内容。';
  try {
    const input = '事件：' + eventTitle + '\n快报内容：' + (typeof narrativeText === 'string' ? narrativeText.slice(0, 2000) : JSON.stringify(narrativeText).slice(0, 2000));
    const result = await askSpark(prompt, input, { temperature: 0.1, maxTokens: 300, timeout: 20000 });
    return result.trim().slice(0, 300);
  } catch { return '【' + eventTitle + '】快报已生成。'; }
}

module.exports = { askSpark, generateNarrative, generateSummaryAI, detectConflictsAI };
