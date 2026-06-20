const API_BASE = '/api';
let currentUser = null;
let token = localStorage.getItem('drift_bottle_token');
let socket = null;
let selectedType = '心情分享';
let currentPickedBottle = null;
let currentViewingBottleId = null;
let pickCountdownTimer = null;

function showToast(message, type = 'info') {
  const toast = document.createElement('div');
  toast.className = `toast ${type}`;
  toast.textContent = message;
  document.body.appendChild(toast);
  setTimeout(() => toast.remove(), 3000);
}

async function apiRequest(endpoint, options = {}) {
  const headers = {
    'Content-Type': 'application/json',
    ...options.headers
  };
  
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }
  
  try {
    const response = await fetch(`${API_BASE}${endpoint}`, {
      ...options,
      headers
    });
    
    const data = await response.json();
    
    if (!response.ok) {
      throw new Error(data.error || '请求失败');
    }
    
    return data;
  } catch (error) {
    showToast(error.message, 'error');
    throw error;
  }
}

function initSocket() {
  if (socket) {
    socket.disconnect();
  }
  
  socket = io({
    auth: { token }
  });
  
  socket.on('connect', () => {
    console.log('已连接到服务器');
    updateOnlineCount();
  });
  
  socket.on('disconnect', () => {
    console.log('与服务器断开连接');
  });
  
  socket.on('newBottle', (data) => {
    showToast(data.message, 'info');
  });
  
  socket.on('newReply', (data) => {
    showToast(data.message, 'success');
    loadStats();
    loadMyBottles();
  });
}

async function updateOnlineCount() {
  try {
    const data = await fetch('/api/online-count').then(r => r.json());
    document.getElementById('online-count').textContent = `在线: ${data.count}`;
  } catch (e) {}
}

function switchAuthTab(tab) {
  document.querySelectorAll('.auth-tab').forEach(el => el.classList.remove('active'));
  document.querySelector(`[data-tab="${tab}"]`).classList.add('active');
  
  if (tab === 'login') {
    document.getElementById('login-form').classList.remove('hidden');
    document.getElementById('register-form').classList.add('hidden');
  } else {
    document.getElementById('login-form').classList.add('hidden');
    document.getElementById('register-form').classList.remove('hidden');
  }
}

async function handleLogin(e) {
  e.preventDefault();
  const formData = new FormData(e.target);
  const data = Object.fromEntries(formData);
  
  try {
    const result = await apiRequest('/auth/login', {
      method: 'POST',
      body: JSON.stringify(data)
    });
    
    token = result.token;
    currentUser = result.user;
    localStorage.setItem('drift_bottle_token', token);
    
    showToast('登录成功！', 'success');
    showMainPage();
  } catch (e) {}
}

async function handleRegister(e) {
  e.preventDefault();
  const formData = new FormData(e.target);
  const data = Object.fromEntries(formData);
  
  try {
    const result = await apiRequest('/auth/register', {
      method: 'POST',
      body: JSON.stringify(data)
    });
    
    token = result.token;
    currentUser = result.user;
    localStorage.setItem('drift_bottle_token', token);
    
    showToast('注册成功！', 'success');
    showMainPage();
  } catch (e) {}
}

async function handleProfileUpdate(e) {
  e.preventDefault();
  const formData = new FormData(e.target);
  const data = Object.fromEntries(formData);
  
  try {
    const result = await apiRequest('/auth/profile', {
      method: 'PUT',
      body: JSON.stringify(data)
    });
    
    currentUser = result.user;
    showToast('资料已更新', 'success');
  } catch (e) {}
}

function showMainPage() {
  document.getElementById('auth-page').classList.add('hidden');
  document.getElementById('main-page').classList.remove('hidden');
  document.getElementById('user-nickname').textContent = currentUser.nickname;
  
  document.getElementById('profile-nickname').value = currentUser.nickname || '';
  document.getElementById('profile-city').value = currentUser.city || '';
  document.getElementById('profile-age').value = currentUser.age || '';
  document.getElementById('profile-gender').value = currentUser.gender || '';
  
  initSocket();
  loadStats();
  loadMyBottles();
  loadPickedBottles();
  
  setInterval(updateOnlineCount, 30000);
}

function logout() {
  token = null;
  currentUser = null;
  localStorage.removeItem('drift_bottle_token');
  
  if (socket) {
    socket.disconnect();
    socket = null;
  }
  
  document.getElementById('main-page').classList.add('hidden');
  document.getElementById('auth-page').classList.remove('hidden');
  
  document.getElementById('login-form').reset();
  document.getElementById('register-form').reset();
}

async function loadStats() {
  try {
    const [bottles, daily] = await Promise.all([
      apiRequest('/bottles/mine'),
      apiRequest('/bottles/stats/daily')
    ]);
    
    const thrownCount = bottles.bottles.length;
    const replyCount = bottles.bottles.reduce((sum, b) => sum + (b.reply_count || 0), 0);
    
    document.getElementById('stat-thrown').textContent = thrownCount;
    document.getElementById('stat-replies').textContent = replyCount;
    document.getElementById('stat-remaining').textContent = daily.remaining;
    
    const picked = await apiRequest('/bottles/picked');
    document.getElementById('stat-picked').textContent = picked.bottles.length;
  } catch (e) {}
}

function selectType(type) {
  selectedType = type;
  document.querySelectorAll('.type-option').forEach(el => el.classList.remove('active'));
  document.querySelector(`[data-type="${type}"]`).classList.add('active');
}

async function throwBottle(e) {
  e.preventDefault();
  
  const formData = new FormData(e.target);
  formData.append('type', selectedType);
  
  try {
    const headers = {};
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }
    
    const response = await fetch(`${API_BASE}/bottles`, {
      method: 'POST',
      headers,
      body: formData
    });
    
    const data = await response.json();
    
    if (!response.ok) {
      throw new Error(data.error || '扔出失败');
    }
    
    showToast('漂流瓶已扔出大海！🌊', 'success');
    e.target.reset();
    selectedType = '心情分享';
    document.querySelectorAll('.type-option').forEach(el => el.classList.remove('active'));
    document.querySelector('[data-type="心情分享"]').classList.add('active');
    loadStats();
    loadMyBottles();
  } catch (error) {
    showToast(error.message, 'error');
  }
}

async function pickBottle() {
  try {
    const data = await apiRequest('/bottles/pick');
    
    if (!data.bottle) {
      showToast(data.message, 'info');
      return;
    }
    
    currentPickedBottle = data.bottle;
    displayPickedBottle(data.bottle);
    
    if (data.pickTimeoutMs) {
      startPickCountdown(data.pickTimeoutMs);
    }
    
    loadStats();
    loadPickedBottles();
  } catch (e) {}
}

function startPickCountdown(ms) {
  if (pickCountdownTimer) {
    clearInterval(pickCountdownTimer);
  }
  
  let remaining = ms;
  const el = document.getElementById('pick-countdown');
  if (el) {
    el.classList.remove('hidden');
  }
  
  updateCountdownDisplay();
  
  pickCountdownTimer = setInterval(() => {
    remaining -= 1000;
    if (remaining <= 0) {
      clearInterval(pickCountdownTimer);
      pickCountdownTimer = null;
      if (el) {
        el.textContent = '⚠ 瓶子已超时，请重新捡取';
        el.classList.add('timeout');
      }
    } else {
      updateCountdownDisplay();
    }
  }, 1000);
  
  function updateCountdownDisplay() {
    if (!el) return;
    const min = Math.floor(remaining / 60000);
    const sec = Math.floor((remaining % 60000) / 1000);
    el.textContent = `⏱ 请在 ${min}:${String(sec).padStart(2, '0')} 内回复或扔回，否则瓶子会回到大海`;
    el.classList.remove('timeout');
  }
}

function stopPickCountdown() {
  if (pickCountdownTimer) {
    clearInterval(pickCountdownTimer);
    pickCountdownTimer = null;
  }
  const el = document.getElementById('pick-countdown');
  if (el) {
    el.classList.add('hidden');
  }
}

function getTypeClass(type) {
  const map = {
    '心情分享': 'mood',
    '提问求助': 'question',
    '树洞倾诉': 'hole',
    '许愿祝福': 'wish'
  };
  return map[type] || '';
}

function getStatusLabel(status) {
  const map = {
    'floating': '🌊 漂流中',
    'picked': '🔒 被捡取',
    'replied': '✅ 已回复'
  };
  return map[status] || status;
}

function displayPickedBottle(bottle) {
  document.querySelector('.bottle-action').classList.add('hidden');
  document.getElementById('picked-bottle').classList.remove('hidden');
  
  document.getElementById('picked-bottle-type').textContent = bottle.type;
  document.getElementById('picked-bottle-type').className = `bottle-type ${getTypeClass(bottle.type)}`;
  document.getElementById('picked-bottle-date').textContent = formatDate(bottle.created_at);
  
  let contentHtml = escapeHtml(bottle.content);
  if (bottle.image_path) {
    contentHtml += `<br><img src="${bottle.image_path}" alt="图片">`;
  }
  if (bottle.audio_path) {
    contentHtml += `<br><audio controls src="${bottle.audio_path}"></audio>`;
  }
  document.getElementById('picked-bottle-content').innerHTML = contentHtml;
  
  loadBottleReplies(bottle.id, 'picked-bottle-replies');
}

function formatDate(dateStr) {
  const date = new Date(dateStr);
  return date.toLocaleString('zh-CN', {
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
}

function escapeHtml(text) {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

async function loadBottleReplies(bottleId, containerId) {
  try {
    const data = await apiRequest(`/bottles/${bottleId}/replies`);
    const container = document.getElementById(containerId);
    
    if (data.replies.length === 0) {
      container.innerHTML = '<p style="color: #888; text-align: center; padding: 20px;">暂无回复</p>';
      return;
    }
    
    container.innerHTML = data.replies.map(reply => `
      <div class="reply-item">
        <div class="reply-header">
          <span>匿名用户</span>
          <span>${formatDate(reply.created_at)}</span>
        </div>
        <div class="reply-content">${escapeHtml(reply.content)}</div>
      </div>
    `).join('');
  } catch (e) {}
}

async function sendReply() {
  if (!currentPickedBottle) return;
  
  const content = document.getElementById('reply-input').value.trim();
  if (!content) {
    showToast('请输入回复内容', 'error');
    return;
  }
  
  try {
    await apiRequest(`/bottles/${currentPickedBottle.id}/reply`, {
      method: 'POST',
      body: JSON.stringify({ content })
    });
    
    showToast('回复已发送！', 'success');
    document.getElementById('reply-input').value = '';
    stopPickCountdown();
    loadBottleReplies(currentPickedBottle.id, 'picked-bottle-replies');
  } catch (e) {
    if (e.message && e.message.includes('超时')) {
      showToast(e.message + '，请重新捡取', 'error');
      stopPickCountdown();
    } else if (e.message && e.message.includes('已被回复')) {
      showToast(e.message, 'error');
      stopPickCountdown();
    }
  }
}

async function throwBack() {
  if (!currentPickedBottle) return;
  
  try {
    await apiRequest(`/bottles/${currentPickedBottle.id}/throw-back`, {
      method: 'POST'
    });
    
    showToast('漂流瓶已扔回大海 🌊', 'success');
    currentPickedBottle = null;
    stopPickCountdown();
    document.getElementById('picked-bottle').classList.add('hidden');
    document.querySelector('.bottle-action').classList.remove('hidden');
    loadPickedBottles();
  } catch (e) {
    if (e.message && e.message.includes('超时')) {
      showToast(e.message, 'info');
      currentPickedBottle = null;
      stopPickCountdown();
      document.getElementById('picked-bottle').classList.add('hidden');
      document.querySelector('.bottle-action').classList.remove('hidden');
    } else if (e.message && e.message.includes('已被回复')) {
      showToast(e.message, 'error');
      stopPickCountdown();
    }
  }
}

function toggleReportForm() {
  document.getElementById('report-form').classList.toggle('hidden');
}

async function submitReport() {
  if (!currentPickedBottle) return;
  
  const reason = document.getElementById('report-reason').value.trim();
  if (!reason) {
    showToast('请填写举报原因', 'error');
    return;
  }
  
  try {
    await apiRequest(`/bottles/${currentPickedBottle.id}/report`, {
      method: 'POST',
      body: JSON.stringify({ reason })
    });
    
    showToast('举报已提交，感谢您的监督', 'success');
    document.getElementById('report-reason').value = '';
    document.getElementById('report-form').classList.add('hidden');
  } catch (e) {}
}

async function loadMyBottles() {
  try {
    const data = await apiRequest('/bottles/mine');
    const container = document.getElementById('my-bottles-list');
    
    if (data.bottles.length === 0) {
      container.innerHTML = `
        <div class="empty-state">
          <div class="icon">🍾</div>
          <p>你还没有扔出过漂流瓶</p>
        </div>
      `;
      return;
    }
    
    container.innerHTML = data.bottles.map(bottle => `
      <div class="bottle-item" onclick="viewBottleDetail(${bottle.id})">
        <div class="bottle-item-header">
          <span class="bottle-type ${getTypeClass(bottle.type)}">${bottle.type}</span>
          <span class="bottle-date">${formatDate(bottle.created_at)}</span>
        </div>
        <div class="bottle-content">${escapeHtml(bottle.content)}</div>
        <div class="bottle-meta">
          <span>状态: ${getStatusLabel(bottle.status)}</span>
          <span class="reply-count">${bottle.reply_count || 0} 条回复</span>
        </div>
      </div>
    `).join('');
  } catch (e) {}
}

async function loadPickedBottles() {
  try {
    const data = await apiRequest('/bottles/picked');
    const container = document.getElementById('picked-bottles-list');
    
    if (data.bottles.length === 0) {
      container.innerHTML = `
        <div class="empty-state">
          <div class="icon">📭</div>
          <p>你还没有捡到过漂流瓶</p>
        </div>
      `;
      return;
    }
    
    container.innerHTML = data.bottles.map(bottle => `
      <div class="bottle-item" onclick="viewPickedBottleDetail(${bottle.id})">
        <div class="bottle-item-header">
          <span class="bottle-type ${getTypeClass(bottle.type)}">${bottle.type}</span>
          <span class="bottle-date">${formatDate(bottle.created_at)}</span>
        </div>
        <div class="bottle-content">${escapeHtml(bottle.content)}</div>
        <div class="bottle-meta">
          <span>来自: 匿名用户</span>
        </div>
      </div>
    `).join('');
  } catch (e) {}
}

async function viewBottleDetail(bottleId) {
  currentViewingBottleId = bottleId;
  
  try {
    const data = await apiRequest(`/bottles/mine`);
    const bottle = data.bottles.find(b => b.id === bottleId);
    
    if (bottle) {
      document.getElementById('modal-bottle-type').textContent = bottle.type;
      document.getElementById('modal-bottle-type').className = `bottle-type ${getTypeClass(bottle.type)}`;
      document.getElementById('modal-bottle-date').textContent = formatDate(bottle.created_at);
      
      let contentHtml = escapeHtml(bottle.content);
      if (bottle.image_path) {
        contentHtml += `<br><img src="${bottle.image_path}" alt="图片">`;
      }
      if (bottle.audio_path) {
        contentHtml += `<br><audio controls src="${bottle.audio_path}"></audio>`;
      }
      document.getElementById('modal-bottle-content').innerHTML = contentHtml;
      
      await loadBottleReplies(bottleId, 'modal-bottle-replies');
      document.getElementById('bottle-modal').classList.add('active');
    }
  } catch (e) {}
}

async function viewPickedBottleDetail(bottleId) {
  try {
    const data = await apiRequest('/bottles/picked');
    const bottle = data.bottles.find(b => b.id === bottleId);
    
    if (bottle) {
      document.getElementById('modal-bottle-type').textContent = bottle.type;
      document.getElementById('modal-bottle-type').className = `bottle-type ${getTypeClass(bottle.type)}`;
      document.getElementById('modal-bottle-date').textContent = formatDate(bottle.created_at);
      
      let contentHtml = escapeHtml(bottle.content);
      if (bottle.image_path) {
        contentHtml += `<br><img src="${bottle.image_path}" alt="图片">`;
      }
      if (bottle.audio_path) {
        contentHtml += `<br><audio controls src="${bottle.audio_path}"></audio>`;
      }
      document.getElementById('modal-bottle-content').innerHTML = contentHtml;
      
      await loadBottleReplies(bottleId, 'modal-bottle-replies');
      document.getElementById('bottle-modal').classList.add('active');
    }
  } catch (e) {}
}

function closeModal() {
  document.getElementById('bottle-modal').classList.remove('active');
  currentViewingBottleId = null;
}

function switchView(view) {
  document.querySelectorAll('.nav-tab').forEach(el => el.classList.remove('active'));
  document.querySelector(`[data-view="${view}"]`).classList.add('active');
  
  document.querySelectorAll('.view').forEach(el => el.classList.add('hidden'));
  document.getElementById(`view-${view}`).classList.remove('hidden');
  
  if (view === 'my') {
    loadMyBottles();
  } else if (view === 'picked') {
    loadPickedBottles();
  }
}

document.addEventListener('DOMContentLoaded', () => {
  if (token) {
    apiRequest('/auth/me')
      .then(data => {
        currentUser = data.user;
        showMainPage();
      })
      .catch(() => {
        token = null;
        localStorage.removeItem('drift_bottle_token');
      });
  }
  
  document.querySelectorAll('.auth-tab').forEach(tab => {
    tab.addEventListener('click', () => switchAuthTab(tab.dataset.tab));
  });
  
  document.querySelectorAll('.nav-tab').forEach(tab => {
    tab.addEventListener('click', () => switchView(tab.dataset.view));
  });
  
  document.querySelectorAll('.type-option').forEach(option => {
    option.addEventListener('click', () => selectType(option.dataset.type));
  });
  
  document.getElementById('login-form').addEventListener('submit', handleLogin);
  document.getElementById('register-form').addEventListener('submit', handleRegister);
  document.getElementById('profile-form').addEventListener('submit', handleProfileUpdate);
  document.getElementById('bottle-form').addEventListener('submit', throwBottle);
  
  document.getElementById('logout-btn').addEventListener('click', logout);
  document.getElementById('pick-btn').addEventListener('click', pickBottle);
  document.getElementById('send-reply-btn').addEventListener('click', sendReply);
  document.getElementById('throw-back-btn').addEventListener('click', throwBack);
  document.getElementById('show-report-btn').addEventListener('click', toggleReportForm);
  document.getElementById('submit-report-btn').addEventListener('click', submitReport);
  
  document.getElementById('modal-close').addEventListener('click', closeModal);
  document.getElementById('bottle-modal').addEventListener('click', (e) => {
    if (e.target.id === 'bottle-modal') closeModal();
  });
});
