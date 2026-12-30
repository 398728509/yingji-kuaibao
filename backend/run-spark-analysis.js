// 用讯飞分析，超时加大
const { askSpark } = require('/home/ubuntu/yingji-kuaibao/backend/src/services/sparkAI');
const fs = require('fs');

async function main() {
  const input = JSON.parse(fs.readFileSync('/tmp/spark-analysis-input.json', 'utf8'));
  
  const docSummaries = input.referenceDocs.slice(0, 3).map(d => {
    const clean = d.content.replace(/\s+/g, ' ').substring(0, 800);
    return `${d.title}: ${clean}\n`;
  }).join('\n');

  const reportsInfo = input.currentFormat.reports.map(r => ({
    v: r.version, status: r.status,
    summary: r.summary,
    sections: r.sections.map(s => s.title + ':' + s.items.join('; '))
  }));

  const systemPrompt = '你是应急管理文档分析专家。请分析消防快报内容并给出格式优化建议。回答要简洁、结构化。';

  const userMessage = `【参考文档(消防实际快报)】
${docSummaries}

【当前系统生成的快报结构】${JSON.stringify(reportsInfo, null, 2)}

请分析：
1. 当前格式的3个关键不足
2. 推荐的快报章节结构（JSON格式模板可直接使用）
3. 每个章节的内容格式（表格/列表/段落）

仅输出分析结论和JSON模板配置。`;

  console.log('调用讯飞（超时60s）...');
  
  try {
    const result = await askSpark(systemPrompt, userMessage, { 
      temperature: 0.1, 
      maxTokens: 2048,
      timeout: 60000
    });
    
    fs.writeFileSync('/tmp/analysis-result.txt', result);
    console.log('完成\n');
    console.log(result);
  } catch(e) {
    console.error('失败:', e.message);
  }
}

main();
