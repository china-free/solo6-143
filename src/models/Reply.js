const { getDb, saveDatabase, getNextId, now } = require('../config/database');

class Reply {
  static create({ bottleId, userId, content }) {
    const db = getDb();
    
    const reply = {
      id: getNextId('replies'),
      bottle_id: parseInt(bottleId),
      user_id: userId,
      content,
      created_at: now()
    };
    
    db.replies.push(reply);
    saveDatabase();
    
    return this.findById(reply.id);
  }

  static findById(id) {
    const db = getDb();
    const reply = db.replies.find(r => r.id === parseInt(id));
    if (!reply) return null;
    
    const replier = db.users.find(u => u.id === reply.user_id);
    return {
      ...reply,
      replier_nickname: replier ? replier.nickname : '匿名用户'
    };
  }

  static findByBottleId(bottleId) {
    const db = getDb();
    const id = parseInt(bottleId);
    return db.replies
      .filter(r => r.bottle_id === id)
      .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
      .map(reply => {
        const replier = db.users.find(u => u.id === reply.user_id);
        return {
          ...reply,
          replier_nickname: replier ? replier.nickname : '匿名用户'
        };
      });
  }

  static getCountByBottleId(bottleId) {
    const db = getDb();
    const id = parseInt(bottleId);
    return db.replies.filter(r => r.bottle_id === id).length;
  }

  static getCountByUserId(userId) {
    const db = getDb();
    return db.replies.filter(r => {
      const bottle = db.bottles.find(b => b.id === r.bottle_id);
      return bottle && bottle.user_id === userId;
    }).length;
  }
}

module.exports = Reply;
