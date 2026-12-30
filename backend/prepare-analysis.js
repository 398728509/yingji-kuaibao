// 用讯飞分析已上传的快报文档，总结格式规范并给出优化建议
const { db } = require('./src/models/database');
const fs = require('fs');
const path = require('path');

// 提取上传的 DOCX 文件文本
async function extractDocxText(filePath) {
  try {
    const fullPath = path.join('/home/ubuntu/yingji-kuaibao/backend', filePath);
    if (!fs.existsSync(fullPath)) return '【文件不存在】';
    
    // 解包 DOCX，抽取 word/document.xml 正文
    const { execSync } = require('child_process');
    const result = execSync(`cd /tmp && unzip -p "${fullPath}" word/document.xml 2>/dev/null | node -e "let d='';process.stdin.on('data',c=>d+=c);process.stdin.on('close',()=>{const m=d.match(/<w:t[^>]*>([^<]+)<\\/w:t>/g);if(!m)process.stdout.write('');else process.stdout.write(m.map(x=>x.replace(/<[^>]+>/g,'')).join(''))})"`, { timeout: 10000 });
    return result.toString().trim().substring(0, 5000);
  } catch(e) {
    return `【提取失败: ${e.message}】`;
  }
}

async function main() {
  // 先读已上传文档记录
  const recordsPath = '/home/ubuntu/yingji-kuaibao/backend/uploads/reports/_records.json';
  let docs = [];
  if (fs.existsSync(recordsPath)) {
    docs = JSON.parse(fs.readFileSync(recordsPath, 'utf8'));
  }

  // 逐个提取正文
  const docContents = [];
  for (let i = 0; i < docs.length; i++) {
    const d = docs[i];
    const text = await extractDocxText(d.filePath);
    docContents.push({
      title: d.title || d.originalName,
      content: text
    });
    console.log(`提取完成: ${d.title}`);
  }

  // 读系统已有快报
  const reports = db.prepare('SELECT version, status, summary, content FROM reports ORDER BY version').all();
  
  // 读当前模板
  const template = db.prepare('SELECT * FROM templates').all();


  const analysisInput = {
    referenceDocs: docContents.slice(0, 4), // 用前4个做分析
    currentFormat: {
      template,
      reports: reports.map(r => ({
        version: r.version,
        status: r.status,
        summary: r.summary,
        sections: JSON.parse(r.content || '[]')
      }))
    }
  };

  fs.writeFileSync('/tmp/spark-analysis-input.json', JSON.stringify(analysisInput, null, 2));
  console.log('ANALYSIS_INPUT_READY');
  console.log('Docs:', docContents.length);
  console.log('Reports:', reports.length);
}

main().catch(e => {
  console.error(e.message);
  process.exit(1);
});
