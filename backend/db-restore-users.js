const { db } = require('./src/models/database');

// 看看现有用户还有哪些
const existing = db.prepare('SELECT username FROM users').all().map(r => r.username);
console.log('现有用户:', existing);

const { v4: uuidv4 } = require('uuid');
const bcrypt = require('bcryptjs');
const salt = bcrypt.genSaltSync(10);

const defaultUsers = [
  { id: "adc9db97-e01e-44f2-8801-092b99fcaf83", username: 'reporter1', password: 'reporter123', displayName: '记者甲', role: 'reporter' },
  { id: "9226d400-2671-4590-8515-d4233eda8cd6", username: 'reviewer1', password: 'reviewer123', displayName: '审核员', role: 'reviewer' },
  { id: "61e93113-c076-48ef-ad8d-40371a4a17c4", username: 'commander1', password: 'commander123', displayName: '指挥长', role: 'commander' }
];

const insert = db.prepare('INSERT OR IGNORE INTO users (id, username, password, display_name, role) VALUES (?, ?, ?, ?, ?)');
for (const u of defaultUsers) {
  const hashed = bcrypt.hashSync(u.password, salt);
  insert.run(u.id, u.username, hashed, u.displayName, u.role);
  console.log(`用户 ${u.username} (${u.role}) 已恢复`);
}

// Verify
const all = db.prepare('SELECT username, role FROM users ORDER BY role').all();
console.log('\n当前用户列表:');
all.forEach(r => console.log(`  ${r.username} - ${r.role}`));
