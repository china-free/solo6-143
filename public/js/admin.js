const API_BASE = '/api';
let token = localStorage.getItem('drift_bottle_token');
let currentUser = null;
let currentReportId = null;
let currentBottleId = null;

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

async function handleAdminLogin(e) {
  e.preventDefault();
  const formData = new FormData(e.target);
  const data = Object.fromEntries(formData);
  
  try {
    const result = await apiRequest('/auth/login', {
      method: 'POST',
      body: JSON.stringify(data)
    });
    
    if (!result.user.is_admin) {
      throw new Error('该账户没有管理员权限');
    }
    
    token = result.token;
    currentUser = result.user;
    localStorage.setItem('drift_bottle_token', token);
    
    showToast('管理员登录成功！', 'success');
    showAdminPanel();
  } catch (e) {}
}

function showAdminPanel() {
  document.getElementById('admin-login').classList.add('hidden');
  document.getElementById('admin-panel').classList.remove('hidden');
  document.getElementById('admin-user').textContent = `管理员: ${currentUser.nickname}`;
  loadReports();
}

function logout() {
  token = null;
  currentUser = null;
  localStorage.removeItem('drift_bottle_token');
  
  document.getElementById('admin-panel').classList.add('hidden');
  document.getElementById('admin-login').classList.remove('hidden');
  document.getElementById('admin-login-form').reset();
}

async function loadReports() {
  try {
    const data = await apiRequest('/bottles/admin/reports');
    const container = document.getElementById('reports-list');
    
    if (data.reports.length === 0) {
      container.innerHTML = `
        <div class="empty-state">
          <div class="icon">✅</div>
          <p>暂无待处理的举报</p>
        </div>
      `;
      return;
    }
    
    container.innerHTML = `
      <table class="admin-table">
        <thead>
          <tr>
            <th>举报时间</th>
            <th>举报者</th>
            <th>漂流瓶作者</th>
            <th>类型</th>
            <th>举报原因</th>
            <th>操作</th>
          </tr>
        </thead>
        <tbody>
          ${data.reports.map(report => `
            <tr>
              <td>${formatDate(report.created_at)}</td>
              <td>${report.reporter_nickname}</td>
              <td>${report.bottle_author}</td>
              <td><span class="bottle-type ${getTypeClass(report.bottle_type)}">${report.bottle_type}</span></td>
              <td style="max-width: 200px;">${escapeHtml(report.reason)}</td>
              <td>
                <button class="btn btn-primary btn-small" onclick="viewReportDetail(${report.id}, ${report.bottle_id)">查看详情</button>
              </td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    `;
  } catch (e) {}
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

function getTypeClass(type) {
  const map = {
    '心情分享': 'mood',
    '提问求助': 'question',
    '树洞倾诉': 'hole',
    '许愿祝福': 'wish'
  };
  return map[type] || '';
}

function escapeHtml(text) {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

async function viewReportDetail(reportId, bottleId) {
  currentReportId = reportId;
  currentBottleId = bottleId;
  
  try {
    const reports = await apiRequest('/bottles/admin/reports');
    const report = reports.reports.find(r => r.id === reportId);
    
    if (report) {
      document.getElementById('report-detail-content').innerHTML = `
        <div class="bottle-item-header">
          <span class="bottle-type ${getTypeClass(report.bottle_type)}">${report.bottle_type}</span>
          <span class="bottle-date">${formatDate(report.created_at)}</span>
        </div>
        <div class="bottle-detail-content">
          <h4 style="margin-bottom: 10px;">漂流瓶内容:</h4>
          <p>${escapeHtml(report.bottle_content)}</p>
          <hr style="margin: 15px 0;">
          <h4 style="margin-bottom: 10px;">举报信息:</h4>
          <p><strong>举报者:</strong> ${report.reporter_nickname}</p>
          <p><strong>举报原因:</strong> ${escapeHtml(report.reason)}</p>
          <p><strong>作者:</strong> ${report.bottle_author}</p>
        </div>
      `;
      
      document.getElementById('report-detail-modal').classList.add('active');
    }
  } catch (e) {}
}

function closeDetailModal() {
  document.getElementById('report-detail-modal').classList.remove('active');
  currentReportId = null;
  currentBottleId = null;
}

async function dismissReport() {
  if (!currentReportId) return;
  
  try {
    await apiRequest(`/bottles/admin/reports/${currentReportId}/resolve`, {
      method: 'POST',
      body: JSON.stringify({ status: 'dismissed' })
    });
    
    showToast('举报已忽略', 'success');
    closeDetailModal();
    loadReports();
  } catch (e) {}
}

async function deleteBottle() {
  if (!currentBottleId) return;
  
  if (!confirm('确定要删除这个漂流瓶吗？此操作不可撤销。')) {
    return;
  }
  
  try {
    await apiRequest(`/bottles/admin/bottles/${currentBottleId}`, {
      method: 'DELETE'
    });
    
    showToast('漂流瓶已删除', 'success');
    closeDetailModal();
    loadReports();
  } catch (e) {}
}

document.addEventListener('DOMContentLoaded', () => {
  if (token) {
    apiRequest('/auth/me')
      .then(data => {
        if (data.user.is_admin) {
          currentUser = data.user;
          showAdminPanel();
        }
      })
      .catch(() => {
        token = null;
        localStorage.removeItem('drift_bottle_token');
      });
  }
  
  document.getElementById('admin-login-form').addEventListener('submit', handleAdminLogin);
  document.getElementById('admin-logout-btn').addEventListener('click', logout);
  
  document.getElementById('detail-modal-close').addEventListener('click', closeDetailModal);
  document.getElementById('report-detail-modal').addEventListener('click', (e) => {
    if (e.target.id === 'report-detail-modal') closeDetailModal();
  });
  
  document.getElementById('dismiss-btn').addEventListener('click', dismissReport);
  document.getElementById('delete-bottle-btn').addEventListener('click', deleteBottle);
});
