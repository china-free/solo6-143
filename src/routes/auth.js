const express = require('express');
const User = require('../models/User');
const { authenticateToken, generateToken } = require('../middleware/auth');

const router = express.Router();

router.post('/register', async (req, res) => {
  try {
    const { username, password, nickname, city, age, gender } = req.body;

    if (!username || !password || !nickname) {
      return res.status(400).json({ error: '用户名、密码和昵称不能为空' });
    }

    if (password.length < 6) {
      return res.status(400).json({ error: '密码长度不能少于6位' });
    }

    const existingUser = User.findByUsername(username);
    if (existingUser) {
      return res.status(400).json({ error: '用户名已存在' });
    }

    const user = await User.create({
      username,
      password,
      nickname,
      city: city || null,
      age: age || null,
      gender: gender || null
    });

    const token = generateToken(user);

    res.json({
      token,
      user: {
        id: user.id,
        username: user.username,
        nickname: user.nickname,
        city: user.city,
        age: user.age,
        gender: user.gender,
        is_admin: user.is_admin
      }
    });
  } catch (error) {
    console.error('注册错误:', error);
    res.status(500).json({ error: '注册失败，请稍后重试' });
  }
});

router.post('/login', async (req, res) => {
  try {
    const { username, password } = req.body;

    if (!username || !password) {
      return res.status(400).json({ error: '用户名和密码不能为空' });
    }

    const user = User.findByUsername(username);
    if (!user) {
      return res.status(401).json({ error: '用户名或密码错误' });
    }

    const isValid = await User.verifyPassword(user, password);
    if (!isValid) {
      return res.status(401).json({ error: '用户名或密码错误' });
    }

    const token = generateToken(user);

    res.json({
      token,
      user: {
        id: user.id,
        username: user.username,
        nickname: user.nickname,
        city: user.city,
        age: user.age,
        gender: user.gender,
        is_admin: user.is_admin
      }
    });
  } catch (error) {
    console.error('登录错误:', error);
    res.status(500).json({ error: '登录失败，请稍后重试' });
  }
});

router.get('/me', authenticateToken, (req, res) => {
  res.json({ user: req.user });
});

router.put('/profile', authenticateToken, (req, res) => {
  try {
    const { nickname, city, age, gender } = req.body;
    
    if (!nickname) {
      return res.status(400).json({ error: '昵称不能为空' });
    }

    const user = User.update(req.user.id, {
      nickname,
      city: city || null,
      age: age || null,
      gender: gender || null
    });

    res.json({ user });
  } catch (error) {
    console.error('更新资料错误:', error);
    res.status(500).json({ error: '更新失败，请稍后重试' });
  }
});

module.exports = router;
