require('dotenv').config();
const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');
const path = require('path');
const { loadDatabase } = require('./src/config/database');
const authRoutes = require('./src/routes/auth');
const bottleRoutes = require('./src/routes/bottles');
const jwt = require('jsonwebtoken');
const User = require('./src/models/User');
const Bottle = require('./src/models/Bottle');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: "*"
  }
});

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

const onlineUsers = {};

io.on('connection', (socket) => {
  const token = socket.handshake.auth.token;
  
  if (!token) {
    socket.disconnect();
    return;
  }

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    const user = User.findById(decoded.id);
    
    if (!user) {
      socket.disconnect();
      return;
    }

    onlineUsers[user.id] = socket.id;
    app.set('onlineUsers', onlineUsers);
    
    console.log(`用户 ${user.nickname} 已连接`);

    socket.on('disconnect', () => {
      delete onlineUsers[user.id];
      app.set('onlineUsers', onlineUsers);
      console.log(`用户 ${user.nickname} 已断开`);
    });

    socket.on('ping', () => {
      socket.emit('pong', Date.now());
    });

  } catch (err) {
    socket.disconnect();
  }
});

app.set('io', io);
app.set('onlineUsers', onlineUsers);

app.use('/api/auth', authRoutes);
app.use('/api/bottles', bottleRoutes);

app.get('/api/online-count', (req, res) => {
  res.json({ count: Object.keys(onlineUsers).length });
});

app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.get('/admin', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'admin.html'));
});

function startExpiredCleanupJob() {
  const CLEANUP_INTERVAL_MS = 30 * 1000;
  
  const job = setInterval(() => {
    try {
      const changed = Bottle.releaseExpired();
      if (changed) {
        console.log(`[清理任务] 已释放超时的漂流瓶`);
      }
    } catch (error) {
      console.error('[清理任务] 清理超时漂流瓶失败:', error);
    }
  }, CLEANUP_INTERVAL_MS);
  
  job.unref();
  console.log(`超时瓶子清理任务已启动（每 ${CLEANUP_INTERVAL_MS / 1000} 秒执行一次）`);
}

async function startServer() {
  try {
    loadDatabase();
    console.log('数据库初始化成功');
    
    startExpiredCleanupJob();
    
    const PORT = process.env.PORT || 3000;
    server.listen(PORT, () => {
      console.log(`服务器运行在 http://localhost:${PORT}`);
      console.log(`漂流瓶超时时间: ${Bottle.getPickTimeout() / 60000} 分钟`);
    });
  } catch (error) {
    console.error('服务器启动失败:', error);
    process.exit(1);
  }
}

startServer();
