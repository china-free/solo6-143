const { getDb, saveDatabase, getNextId, now } = require('../config/database');

class Report {
  static create({ bottleId, reporterId, reason }) {
    const db = getDb();
    
    const report = {
      id: getNextId('reports'),
      bottle_id: parseInt(bottleId),
      reporter_id: reporterId,
      reason,
      status: 'pending',
      created_at: now()
    };
    
    db.reports.push(report);
    saveDatabase();
    
    return this.findById(report.id);
  }

  static findById(id) {
    const db = getDb();
    const report = db.reports.find(r => r.id === parseInt(id));
    if (!report) return null;
    
    const reporter = db.users.find(u => u.id === report.reporter_id);
    return {
      ...report,
      reporter_nickname: reporter ? reporter.nickname : '匿名用户'
    };
  }

  static findByBottleId(bottleId) {
    const db = getDb();
    const id = parseInt(bottleId);
    return db.reports
      .filter(r => r.bottle_id === id)
      .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
      .map(report => {
        const reporter = db.users.find(u => u.id === report.reporter_id);
        return {
          ...report,
          reporter_nickname: reporter ? reporter.nickname : '匿名用户'
        };
      });
  }

  static findAllPending() {
    const db = getDb();
    return db.reports
      .filter(r => r.status === 'pending')
      .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
      .map(report => {
        const reporter = db.users.find(u => u.id === report.reporter_id);
        const bottle = db.bottles.find(b => b.id === report.bottle_id);
        const bottleAuthor = bottle ? db.users.find(u => u.id === bottle.user_id) : null;
        
        return {
          ...report,
          reporter_nickname: reporter ? reporter.nickname : '匿名用户',
          bottle_content: bottle ? bottle.content : '',
          bottle_type: bottle ? bottle.type : '',
          bottle_author: bottleAuthor ? bottleAuthor.nickname : '匿名用户'
        };
      });
  }

  static updateStatus(id, status) {
    const db = getDb();
    const report = db.reports.find(r => r.id === parseInt(id));
    if (!report) return null;
    
    report.status = status;
    saveDatabase();
    
    return this.findById(id);
  }

  static resolveByBottleId(bottleId, status) {
    const db = getDb();
    const id = parseInt(bottleId);
    db.reports.forEach(r => {
      if (r.bottle_id === id) {
        r.status = status;
      }
    });
    saveDatabase();
  }
}

module.exports = Report;
