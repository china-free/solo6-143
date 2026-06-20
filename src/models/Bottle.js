const { getDb, saveDatabase, getNextId, now } = require('../config/database');

function parseTimeout(envValue) {
  if (!envValue) return 10 * 60 * 1000;
  const v = Number(envValue);
  if (Number.isNaN(v)) return 10 * 60 * 1000;
  if (v < 1000) return v * 60 * 1000;
  return v;
}

const PICK_TIMEOUT_MS = parseTimeout(process.env.PICK_TIMEOUT_MS);

class Bottle {
  static create({ userId, content, type, imagePath, audioPath, targetCity, targetAgeMin, targetAgeMax }) {
    const db = getDb();
    
    const bottle = {
      id: getNextId('bottles'),
      user_id: userId,
      content,
      type,
      image_path: imagePath || null,
      audio_path: audioPath || null,
      target_city: targetCity || null,
      target_age_min: targetAgeMin || null,
      target_age_max: targetAgeMax || null,
      status: 'floating',
      picked_by: null,
      picked_at: null,
      created_at: now()
    };
    
    db.bottles.push(bottle);
    saveDatabase();
    
    return this.findById(bottle.id);
  }

  static findById(id) {
    const db = getDb();
    const bottle = db.bottles.find(b => b.id === parseInt(id));
    if (!bottle) return null;
    
    const author = db.users.find(u => u.id === bottle.user_id);
    return {
      ...bottle,
      author_nickname: author ? author.nickname : '匿名用户'
    };
  }

  static releaseExpired() {
    const db = getDb();
    const nowTime = Date.now();
    let changed = false;
    
    for (const bottle of db.bottles) {
      if (bottle.status === 'picked' && bottle.picked_at) {
        const pickedTime = new Date(bottle.picked_at).getTime();
        if (nowTime - pickedTime > PICK_TIMEOUT_MS) {
          bottle.status = 'floating';
          bottle.picked_by = null;
          bottle.picked_at = null;
          changed = true;
        }
      }
    }
    
    if (changed) {
      saveDatabase();
    }
    
    return changed;
  }

  static findRandomForUser(user, excludeIds = []) {
    const db = getDb();
    
    this.releaseExpired();
    
    let candidates = db.bottles.filter(b => {
      if (b.status !== 'floating') return false;
      if (b.user_id === user.id) return false;
      if (excludeIds.includes(b.id)) return false;
      
      if (b.target_city && user.city) {
        if (b.target_city !== user.city) return false;
      }
      
      if (b.target_age_min && user.age) {
        if (user.age < b.target_age_min) return false;
      }
      
      if (b.target_age_max && user.age) {
        if (user.age > b.target_age_max) return false;
      }
      
      return true;
    });
    
    if (candidates.length === 0) return null;
    
    const randomIndex = Math.floor(Math.random() * candidates.length);
    const bottle = candidates[randomIndex];
    
    const author = db.users.find(u => u.id === bottle.user_id);
    return {
      ...bottle,
      author_nickname: author ? author.nickname : '匿名用户'
    };
  }

  static findByUserId(userId) {
    const db = getDb();
    const bottles = db.bottles
      .filter(b => b.user_id === userId)
      .sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
    
    return bottles.map(bottle => {
      const replyCount = db.replies.filter(r => r.bottle_id === bottle.id).length;
      return { ...bottle, reply_count: replyCount };
    });
  }

  static findPickedByUserId(userId) {
    const db = getDb();
    const bottles = db.bottles
      .filter(b => b.picked_by === userId)
      .sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
    
    return bottles.map(bottle => {
      const author = db.users.find(u => u.id === bottle.user_id);
      return {
        ...bottle,
        author_nickname: author ? author.nickname : '匿名用户'
      };
    });
  }

  static pick(id, userId) {
    const db = getDb();
    const bottle = db.bottles.find(b => b.id === parseInt(id));
    if (!bottle || bottle.status !== 'floating') return null;
    
    bottle.status = 'picked';
    bottle.picked_by = userId;
    bottle.picked_at = now();
    saveDatabase();
    
    return this.findById(id);
  }

  static throwBack(id) {
    const db = getDb();
    const bottle = db.bottles.find(b => b.id === parseInt(id));
    if (!bottle) return null;
    
    bottle.status = 'floating';
    bottle.picked_by = null;
    bottle.picked_at = null;
    saveDatabase();
    
    return this.findById(id);
  }

  static markReplied(id) {
    const db = getDb();
    const bottle = db.bottles.find(b => b.id === parseInt(id));
    if (!bottle) return null;
    
    bottle.status = 'replied';
    bottle.picked_at = null;
    saveDatabase();
    
    return this.findById(id);
  }

  static delete(id) {
    const db = getDb();
    const bottleId = parseInt(id);
    db.replies = db.replies.filter(r => r.bottle_id !== bottleId);
    db.reports = db.reports.filter(r => r.bottle_id !== bottleId);
    db.bottles = db.bottles.filter(b => b.id !== bottleId);
    saveDatabase();
  }

  static getAllWithReports() {
    const db = getDb();
    const pendingReports = db.reports.filter(r => r.status === 'pending');
    const bottleIds = [...new Set(pendingReports.map(r => r.bottle_id))];
    
    return bottleIds.map(bottleId => {
      const bottle = db.bottles.find(b => b.id === bottleId);
      if (!bottle) return null;
      
      const author = db.users.find(u => u.id === bottle.user_id);
      const reports = db.reports.filter(r => r.bottle_id === bottleId && r.status === 'pending');
      const reportReasons = reports.map(r => r.reason).join('; ');
      
      return {
        ...bottle,
        author_nickname: author ? author.nickname : '匿名用户',
        report_count: reports.length,
        report_reasons: reportReasons
      };
    }).filter(Boolean).sort((a, b) => b.report_count - a.report_count);
  }

  static getPickTimeout() {
    return PICK_TIMEOUT_MS;
  }
}

module.exports = Bottle;
