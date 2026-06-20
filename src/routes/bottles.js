const express = require('express');
const Bottle = require('../models/Bottle');
const Reply = require('../models/Reply');
const Report = require('../models/Report');
const User = require('../models/User');
const { authenticateToken, requireAdmin } = require('../middleware/auth');
const upload = require('../config/upload');

const router = express.Router();
const DAILY_LIMIT = parseInt(process.env.DAILY_LIMIT) || 5;

const BOTTLE_TYPES = ['心情分享', '提问求助', '树洞倾诉', '许愿祝福'];
const recentPickedBottles = {};

function handleUpload(req, res, next) {
  const contentType = req.headers['content-type'] || '';
  if (contentType.includes('multipart/form-data')) {
    return upload.fields([{ name: 'image', maxCount: 1 }, { name: 'audio', maxCount: 1 }])(req, res, next);
  }
  next();
}

router.post('/', authenticateToken, handleUpload, (req, res) => {
  try {
    const { content, type, targetCity, targetAgeMin, targetAgeMax } = req.body;
    const today = new Date().toISOString().split('T')[0];
    
    const currentCount = User.getDailyThrowCount(req.user.id, today);
    if (currentCount >= DAILY_LIMIT) {
      return res.status(429).json({ 
        error: `今日漂流瓶投递次数已达上限 (${DAILY_LIMIT}次)，请明天再试` 
      });
    }

    if (!content || !content.trim()) {
      return res.status(400).json({ error: '漂流瓶内容不能为空' });
    }

    if (!BOTTLE_TYPES.includes(type)) {
      return res.status(400).json({ error: '无效的漂流瓶类型' });
    }

    let imagePath = null;
    let audioPath = null;
    
    if (req.files) {
      if (req.files.image && req.files.image[0]) {
        imagePath = `/uploads/${req.files.image[0].filename}`;
      }
      if (req.files.audio && req.files.audio[0]) {
        audioPath = `/uploads/${req.files.audio[0].filename}`;
      }
    }

    const bottle = Bottle.create({
      userId: req.user.id,
      content: content.trim(),
      type,
      imagePath,
      audioPath,
      targetCity: targetCity || null,
      targetAgeMin: targetAgeMin || null,
      targetAgeMax: targetAgeMax || null
    });

    User.incrementDailyThrow(req.user.id, today);

    const io = req.app.get('io');
    if (io) {
      const onlineUsers = req.app.get('onlineUsers') || {};
      const onlineUserIds = Object.keys(onlineUsers).map(id => parseInt(id));
      
      for (const userId of onlineUserIds) {
        if (userId !== req.user.id) {
          const user = User.findById(userId);
          if (user) {
            const matchesTarget = checkTargetMatch(bottle, user);
            if (matchesTarget) {
              io.to(onlineUsers[userId]).emit('newBottle', {
                message: '大海里漂来了一个新的漂流瓶~',
                bottleId: bottle.id
              });
            }
          }
        }
      }
    }

    res.json({ bottle });
  } catch (error) {
    console.error('创建漂流瓶错误:', error);
    res.status(500).json({ error: '创建漂流瓶失败，请稍后重试' });
  }
});

function checkTargetMatch(bottle, user) {
  if (bottle.target_city && bottle.target_city !== user.city) {
    return false;
  }
  if (bottle.target_age_min && user.age < bottle.target_age_min) {
    return false;
  }
  if (bottle.target_age_max && user.age > bottle.target_age_max) {
    return false;
  }
  return true;
}

router.get('/pick', authenticateToken, (req, res) => {
  try {
    const userId = req.user.id;
    const excludeIds = recentPickedBottles[userId] || [];
    
    const releasedCount = Bottle.releaseExpired();
    
    let bottle = Bottle.findRandomForUser(req.user, excludeIds);
    
    if (!bottle && excludeIds.length > 0) {
      recentPickedBottles[userId] = [];
      bottle = Bottle.findRandomForUser(req.user, []);
    }

    if (!bottle) {
      return res.json({ 
        bottle: null, 
        message: '大海里暂时没有漂流瓶了，稍后再试试吧~',
        releasedCount: releasedCount
      });
    }

    const pickedBottle = Bottle.pick(bottle.id, userId);
    
    if (!pickedBottle) {
      return res.json({ 
        bottle: null, 
        message: '这个漂流瓶刚刚被别人捡走了，再试一次吧~' 
      });
    }
    
    if (!recentPickedBottles[userId]) {
      recentPickedBottles[userId] = [];
    }
    recentPickedBottles[userId].push(bottle.id);
    
    if (recentPickedBottles[userId].length > 50) {
      recentPickedBottles[userId] = recentPickedBottles[userId].slice(-50);
    }

    res.json({ 
      bottle: pickedBottle,
      pickTimeoutMs: Bottle.getPickTimeout(),
      releasedCount: releasedCount
    });
  } catch (error) {
    console.error('捡取漂流瓶错误:', error);
    res.status(500).json({ error: '捡取漂流瓶失败，请稍后重试' });
  }
});

router.post('/:id/reply', authenticateToken, (req, res) => {
  try {
    const { id } = req.params;
    const { content } = req.body;

    if (!content || !content.trim()) {
      return res.status(400).json({ error: '回复内容不能为空' });
    }

    Bottle.releaseExpired();

    const bottle = Bottle.findById(id);
    if (!bottle) {
      return res.status(404).json({ error: '漂流瓶不存在' });
    }

    if (bottle.status === 'floating') {
      return res.status(403).json({ error: '漂流瓶已超时释放，请重新捡取后再回复' });
    }

    if (bottle.status === 'replied') {
      return res.status(403).json({ error: '该漂流瓶已被回复' });
    }

    if (bottle.picked_by !== req.user.id) {
      return res.status(403).json({ error: '你没有权限回复这个漂流瓶' });
    }

    const reply = Reply.create({
      bottleId: id,
      userId: req.user.id,
      content: content.trim()
    });

    Bottle.markReplied(id);

    const io = req.app.get('io');
    if (io) {
      const onlineUsers = req.app.get('onlineUsers') || {};
      const authorSocketId = onlineUsers[bottle.user_id];
      if (authorSocketId) {
        io.to(authorSocketId).emit('newReply', {
          message: '你扔出的漂流瓶收到了新回复！',
          bottleId: bottle.id,
          replyId: reply.id
        });
      }
    }

    res.json({ reply });
  } catch (error) {
    console.error('回复漂流瓶错误:', error);
    res.status(500).json({ error: '回复失败，请稍后重试' });
  }
});

router.post('/:id/throw-back', authenticateToken, (req, res) => {
  try {
    const { id } = req.params;

    Bottle.releaseExpired();

    const bottle = Bottle.findById(id);
    if (!bottle) {
      return res.status(404).json({ error: '漂流瓶不存在' });
    }

    if (bottle.status === 'floating') {
      return res.status(403).json({ error: '漂流瓶已超时释放，自动回到大海中了~' });
    }

    if (bottle.status === 'replied') {
      return res.status(403).json({ error: '该漂流瓶已被回复，无法扔回' });
    }

    if (bottle.picked_by !== req.user.id) {
      return res.status(403).json({ error: '你没有权限操作这个漂流瓶' });
    }

    const updatedBottle = Bottle.throwBack(id);

    res.json({ bottle: updatedBottle });
  } catch (error) {
    console.error('扔回漂流瓶错误:', error);
    res.status(500).json({ error: '操作失败，请稍后重试' });
  }
});

router.get('/pick-timeout', authenticateToken, (req, res) => {
  res.json({ 
    timeoutMs: Bottle.getPickTimeout(),
    description: '捡取后如果在超时时间内不回复或扔回，漂流瓶将自动回到大海'
  });
});

router.get('/mine', authenticateToken, (req, res) => {
  try {
    const bottles = Bottle.findByUserId(req.user.id);
    res.json({ bottles });
  } catch (error) {
    console.error('获取我的漂流瓶错误:', error);
    res.status(500).json({ error: '获取失败，请稍后重试' });
  }
});

router.get('/picked', authenticateToken, (req, res) => {
  try {
    const bottles = Bottle.findPickedByUserId(req.user.id);
    res.json({ bottles });
  } catch (error) {
    console.error('获取捡到的漂流瓶错误:', error);
    res.status(500).json({ error: '获取失败，请稍后重试' });
  }
});

router.get('/:id/replies', authenticateToken, (req, res) => {
  try {
    const { id } = req.params;
    const bottle = Bottle.findById(id);
    
    if (!bottle) {
      return res.status(404).json({ error: '漂流瓶不存在' });
    }

    if (bottle.user_id !== req.user.id && bottle.picked_by !== req.user.id) {
      return res.status(403).json({ error: '你没有权限查看这些回复' });
    }

    const replies = Reply.findByBottleId(id);
    res.json({ replies });
  } catch (error) {
    console.error('获取回复错误:', error);
    res.status(500).json({ error: '获取失败，请稍后重试' });
  }
});

router.post('/:id/report', authenticateToken, (req, res) => {
  try {
    const { id } = req.params;
    const { reason } = req.body;

    if (!reason || !reason.trim()) {
      return res.status(400).json({ error: '请填写举报原因' });
    }

    const bottle = Bottle.findById(id);
    if (!bottle) {
      return res.status(404).json({ error: '漂流瓶不存在' });
    }

    if (bottle.user_id === req.user.id) {
      return res.status(400).json({ error: '不能举报自己的漂流瓶' });
    }

    const report = Report.create({
      bottleId: id,
      reporterId: req.user.id,
      reason: reason.trim()
    });

    res.json({ report, message: '举报已提交，管理员会尽快审核' });
  } catch (error) {
    console.error('举报错误:', error);
    res.status(500).json({ error: '举报失败，请稍后重试' });
  }
});

router.get('/stats/daily', authenticateToken, (req, res) => {
  try {
    const today = new Date().toISOString().split('T')[0];
    const count = User.getDailyThrowCount(req.user.id, today);
    res.json({ 
      count, 
      limit: DAILY_LIMIT, 
      remaining: Math.max(0, DAILY_LIMIT - count)
    });
  } catch (error) {
    console.error('获取统计错误:', error);
    res.status(500).json({ error: '获取失败，请稍后重试' });
  }
});

router.get('/admin/reports', authenticateToken, requireAdmin, (req, res) => {
  try {
    const reports = Report.findAllPending();
    res.json({ reports });
  } catch (error) {
    console.error('获取举报列表错误:', error);
    res.status(500).json({ error: '获取失败，请稍后重试' });
  }
});

router.delete('/admin/bottles/:id', authenticateToken, requireAdmin, (req, res) => {
  try {
    const { id } = req.params;
    Bottle.delete(id);
    Report.resolveByBottleId(id, 'resolved');
    res.json({ message: '漂流瓶已删除' });
  } catch (error) {
    console.error('删除漂流瓶错误:', error);
    res.status(500).json({ error: '删除失败，请稍后重试' });
  }
});

router.post('/admin/reports/:id/resolve', authenticateToken, requireAdmin, (req, res) => {
  try {
    const { id } = req.params;
    const { status } = req.body;
    
    if (!['resolved', 'dismissed'].includes(status)) {
      return res.status(400).json({ error: '无效的状态' });
    }
    
    const report = Report.updateStatus(id, status);
    res.json({ report });
  } catch (error) {
    console.error('处理举报错误:', error);
    res.status(500).json({ error: '处理失败，请稍后重试' });
  }
});

module.exports = router;
