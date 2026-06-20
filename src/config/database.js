const fs = require('fs');
const path = require('path');

const DB_PATH = path.join(__dirname, '../../database/drift-bottle.json');

let db = {
  users: [],
  bottles: [],
  replies: [],
  reports: [],
  dailyStats: [],
  sequences: {
    users: 0,
    bottles: 0,
    replies: 0,
    reports: 0,
    dailyStats: 0
  }
};

function loadDatabase() {
  if (fs.existsSync(DB_PATH)) {
    try {
      const data = fs.readFileSync(DB_PATH, 'utf-8');
      db = JSON.parse(data);
    } catch (e) {
      console.warn('数据库文件损坏，使用空数据库');
      initDatabase();
    }
  } else {
    initDatabase();
  }
}

function initDatabase() {
  db = {
    users: [],
    bottles: [],
    replies: [],
    reports: [],
    dailyStats: [],
    sequences: {
      users: 0,
      bottles: 0,
      replies: 0,
      reports: 0,
      dailyStats: 0
    }
  };
  saveDatabase();
}

function saveDatabase() {
  fs.writeFileSync(DB_PATH, JSON.stringify(db, null, 2));
}

function getNextId(sequence) {
  return ++db.sequences[sequence];
}

function now() {
  return new Date().toISOString();
}

module.exports = {
  loadDatabase,
  saveDatabase,
  getDb: () => db,
  getNextId,
  now
};
