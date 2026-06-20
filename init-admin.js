require('dotenv').config();
const { loadDatabase, getDb, saveDatabase, getNextId, now } = require('./src/config/database');
const bcrypt = require('bcryptjs');

async function initAdmin() {
  loadDatabase();
  const db = getDb();
  
  const adminUsername = 'admin';
  const adminPassword = process.env.ADMIN_PASSWORD || 'admin123';
  const adminNickname = '系统管理员';
  
  const existing = db.users.find(u => u.username === adminUsername);
  
  if (existing) {
    console.log('管理员账号已存在');
    process.exit(0);
  }
  
  const hashedPassword = await bcrypt.hash(adminPassword, 10);
  
  db.users.push({
    id: getNextId('users'),
    username: adminUsername,
    password: hashedPassword,
    nickname: adminNickname,
    city: null,
    age: null,
    gender: null,
    is_admin: 1,
    created_at: now()
  });
  
  saveDatabase();
  
  console.log(`管理员账号创建成功！`);
  console.log(`用户名: ${adminUsername}`);
  console.log(`密码: ${adminPassword}`);
  console.log(`请登录 http://localhost:${process.env.PORT || 3000}/admin 进入管理后台`);
  
  process.exit(0);
}

initAdmin().catch(err => {
  console.error('初始化失败:', err);
  process.exit(1);
});
