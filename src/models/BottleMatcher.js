const { getDb } = require('../config/database');

class BottleMatcher {
  static checkTargetMatch(bottle, user) {
    if (!bottle || !user) return false;
    
    if (bottle.target_city && user.city) {
      if (bottle.target_city !== user.city) return false;
    }
    
    if (bottle.target_age_min && user.age) {
      if (user.age < bottle.target_age_min) return false;
    }
    
    if (bottle.target_age_max && user.age) {
      if (user.age > bottle.target_age_max) return false;
    }
    
    return true;
  }

  static checkBaseEligibility(bottle, user, excludeIds = []) {
    if (!bottle || !user) return false;
    
    if (bottle.status !== 'floating') return false;
    if (bottle.user_id === user.id) return false;
    if (excludeIds.includes(bottle.id)) return false;
    
    return true;
  }

  static checkFullMatch(bottle, user, excludeIds = []) {
    return this.checkBaseEligibility(bottle, user, excludeIds) &&
           this.checkTargetMatch(bottle, user);
  }

  static filterCandidates(user, excludeIds = []) {
    const db = getDb();
    return db.bottles.filter(b => this.checkFullMatch(b, user, excludeIds));
  }

  static enrichWithAuthor(bottle) {
    if (!bottle) return null;
    const db = getDb();
    const author = db.users.find(u => u.id === bottle.user_id);
    return {
      ...bottle,
      author_nickname: author ? author.nickname : '匿名用户'
    };
  }

  static pickOneRandom(user, excludeIds = []) {
    const candidates = this.filterCandidates(user, excludeIds);
    if (candidates.length === 0) return null;
    const randomIndex = Math.floor(Math.random() * candidates.length);
    return this.enrichWithAuthor(candidates[randomIndex]);
  }

  static findMatchingOnlineUsers(bottle, onlineUsers = {}) {
    const db = getDb();
    const matches = [];
    
    for (const [userIdStr, socketId] of Object.entries(onlineUsers)) {
      const userId = parseInt(userIdStr);
      if (userId === bottle.user_id) continue;
      
      const user = db.users.find(u => u.id === userId);
      if (user && this.checkTargetMatch(bottle, user)) {
        matches.push({ userId, socketId, user });
      }
    }
    
    return matches;
  }
}

module.exports = BottleMatcher;
