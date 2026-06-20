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

async function startServer() {
  try {
    loadDatabase();
    console.log('数据库初始化成功');
    
    const PORT = process.env.PORT || 3000;
    server.listen(PORT, () => {
      console.log(`服务器运行在 http://localhost:${PORT}`);
    });
  } catch (error) {
    console.error('服务器启动失败:', error);
    process.exit(1);
  }
}

startServer();
