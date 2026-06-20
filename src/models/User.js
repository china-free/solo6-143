const { getDb, saveDatabase, getNextId, now } = require('../config/database');
const bcrypt = require('bcryptjs');

class User {
  static async create({ username, password, nickname, city, age, gender }) {
    const db = getDb();
    const hashedPassword = await bcrypt.hash(password, 10);
    
    const user = {
      id: getNextId('users'),
      username,
      password: hashedPassword,
      nickname,
      city: city || null,
      age: age || null,
      gender: gender || null,
      is_admin: 0,
      created_at: now()
    };
    
    db.users.push(user);
    saveDatabase();
    
    return this.findById(user.id);
  }

  static findByUsername(username) {
    const db = getDb();
    return db.users.find(u => u.username === username);
  }

  static findById(id) {
    const db = getDb();
    const user = db.users.find(u => u.id === id);
    if (!user) return null;
    const { password, ...safeUser } = user;
    return safeUser;
  }

  static async verifyPassword(user, password) {
    return bcrypt.compare(password, user.password);
  }

  static findAllOnline(onlineUserIds) {
    const db = getDb();
    if (!onlineUserIds || onlineUserIds.length === 0) return [];
    return db.users
      .filter(u => onlineUserIds.includes(u.id))
      .map(({ password, ...u }) => u);
  }

  static update(id, { nickname, city, age, gender }) {
    const db = getDb();
    const user = db.users.find(u => u.id === id);
    if (!user) return null;
    
    user.nickname = nickname;
    user.city = city || null;
    user.age = age || null;
    user.gender = gender || null;
    
    saveDatabase();
    return this.findById(id);
  }

  static getDailyThrowCount(userId, date) {
    const db = getDb();
    const stat = db.dailyStats.find(s => s.user_id === userId && s.date === date);
    return stat ? stat.throw_count : 0;
  }

  static incrementDailyThrow(userId, date) {
    const db = getDb();
    const existing = db.dailyStats.find(s => s.user_id === userId && s.date === date);
    
    if (existing) {
      existing.throw_count++;
    } else {
      db.dailyStats.push({
        id: getNextId('dailyStats'),
        user_id: userId,
        date,
        throw_count: 1,
        created_at: now()
      });
    }
    saveDatabase();
  }
}

module.exports = User;
