/**
 * [OPEN CORE - MIT License]
 * Claude 內部網頁 API 封裝層（v0.2.0：新增端點健檢與用量查詢）。
 */

export const ENDPOINTS = {
  organizations: () => '/api/organizations',
  projects: (orgId) => `/api/organizations/${orgId}/projects?include_harmony_projects=true`,
  projectDetail: (orgId, projectId) => `/api/organizations/${orgId}/projects/${projectId}`,
  projectDocs: (orgId, projectId) => `/api/organizations/${orgId}/projects/${projectId}/docs`,
  conversations: (orgId) => `/api/organizations/${orgId}/chat_conversations`,
  conversationDetail: (orgId, convId) =>
    `/api/organizations/${orgId}/chat_conversations/${convId}?tree=True&rendering_mode=messages&render_all_tools=true`,
  createProject: (orgId) => `/api/organizations/${orgId}/projects`,
  createProjectDoc: (orgId, projectId) => `/api/organizations/${orgId}/projects/${projectId}/docs`,
  // 用量／限額端點（Anthropic 偶爾調整，採多候選安全探測）
  usageCandidates: (orgId) => [
    `/api/organizations/${orgId}/usage`,
    `/api/organizations/${orgId}/rate_limits`,
  ],
};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export class ClaudeApiClient {
  constructor({ onLog = () => {}, requestDelayMs = 250 } = {}) {
    this.onLog = onLog;
    this.requestDelayMs = requestDelayMs;
    this.lastRequestAt = 0;
    this.tabId = null;
  }

  log(level, message, detail = null) {
    this.onLog({
      time: new Date().toLocaleTimeString('zh-TW', { hour12: false }),
      level,
      message,
      detail,
    });
  }

  async findClaudeTab() {
    const activeTabs = await chrome.tabs.query({
      url: 'https://claude.ai/*',
      active: true,
      currentWindow: true,
    });
    if (activeTabs.length > 0) {
      this.tabId = activeTabs[0].id;
      return activeTabs[0];
    }

    const allTabs = await chrome.tabs.query({ url: 'https://claude.ai/*' });
    if (allTabs.length > 0) {
      this.tabId = allTabs[0].id;
      return allTabs[0];
    }

    this.tabId = null;
    return null;
  }

  async request(path, { method = 'GET', body = null, retries = 2, silent = false } = {}) {
    const now = Date.now();
    const wait = this.requestDelayMs - (now - this.lastRequestAt);
    if (wait > 0) await sleep(wait);
    this.lastRequestAt = Date.now();

    const tab = await this.findClaudeTab();
    if (!tab) {
      throw new Error('找不到已開啟的 claude.ai 分頁，請先在瀏覽器開啟並登入 claude.ai。');
    }

    const url = path.startsWith('http') ? path : `https://claude.ai${path}`;

    for (let attempt = 0; attempt <= retries; attempt++) {
      const results = await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        func: async (reqUrl, reqMethod, reqBody) => {
          try {
            const headers = { Accept: 'application/json' };
            if (reqBody !== null) {
              headers['Content-Type'] = 'application/json';
            }
            const res = await fetch(reqUrl, {
              method: reqMethod,
              credentials: 'include',
              headers,
              body: reqBody !== null ? JSON.stringify(reqBody) : undefined,
            });
            const text = await res.text();
            let json = null;
            try {
              json = text ? JSON.parse(text) : null;
            } catch {
              json = null;
            }
            return {
              ok: res.ok,
              status: res.status,
              statusText: res.statusText,
              json,
              textPreview: text ? text.slice(0, 300) : '',
            };
          } catch (err) {
            return { ok: false, status: 0, statusText: err.message, json: null, textPreview: '' };
          }
        },
        args: [url, method, body],
      });

      const response = results?.[0]?.result;
      if (!response) {
        throw new Error(`無法在分頁執行請求：${path}`);
      }

      if (response.ok) {
        return response.json;
      }

      if (response.status === 429 && attempt < retries) {
        const backoffMs = 1500 * (attempt + 1);
        if (!silent) this.log('warn', `遇到限流 (429)，${backoffMs}ms 後重試：${path}`);
        await sleep(backoffMs);
        continue;
      }

      const errMsg = `HTTP ${response.status} (${response.statusText}) @ ${path}`;
      if (!silent) this.log('error', errMsg, response.textPreview);
      throw new Error(errMsg);
    }
  }

  async getOrganizations() {
    this.log('info', '正在讀取組織／帳號資訊...');
    const data = await this.request(ENDPOINTS.organizations());
    return Array.isArray(data) ? data : [];
  }

  async getProjects(orgId) {
    this.log('info', '正在讀取專案清單...');
    const data = await this.request(ENDPOINTS.projects(orgId));
    return Array.isArray(data) ? data : [];
  }

  async getProjectDetail(orgId, projectId) {
    return this.request(ENDPOINTS.projectDetail(orgId, projectId));
  }

  async getProjectDocs(orgId, projectId) {
    const data = await this.request(ENDPOINTS.projectDocs(orgId, projectId));
    return Array.isArray(data) ? data : [];
  }

  async getAllConversations(orgId) {
    this.log('info', '正在讀取全部對話清單...');
    const data = await this.request(ENDPOINTS.conversations(orgId));
    return Array.isArray(data) ? data : [];
  }

  async getConversationDetail(orgId, convId) {
    return this.request(ENDPOINTS.conversationDetail(orgId, convId));
  }

  async createProject(orgId, { name, description = '', is_private = true }) {
    return this.request(ENDPOINTS.createProject(orgId), {
      method: 'POST',
      body: { name, description, is_private },
    });
  }

  async updateProjectPrompt(orgId, projectId, promptTemplate) {
    return this.request(ENDPOINTS.projectDetail(orgId, projectId), {
      method: 'PUT',
      body: { prompt_template: promptTemplate },
    });
  }

  async createProjectDoc(orgId, projectId, { file_name, content }) {
    return this.request(ENDPOINTS.createProjectDoc(orgId, projectId), {
      method: 'POST',
      body: { file_name, content },
    });
  }

  /**
   * 嘗試查詢帳號限額／用量資訊（若 Anthropic 變更端點則優雅降級，不影響主功能）
   */
  async getUsageStats(orgId) {
    for (const path of ENDPOINTS.usageCandidates(orgId)) {
      try {
        const data = await this.request(path, { retries: 0, silent: true });
        if (data && typeof data === 'object') {
          return { available: true, endpoint: path, data };
        }
      } catch {
        // 嘗試下一個候選端點
      }
    }
    return { available: false, endpoint: null, data: null };
  }

  /**
   * 一鍵端點健康檢查，供「API 診斷」分頁使用
   */
  async runDiagnostics() {
    const report = [];
    try {
      const orgs = await this.getOrganizations();
      report.push({ name: 'organizations', ok: true, detail: `找到 ${orgs.length} 個組織` });
      if (orgs.length > 0) {
        const orgId = orgs[0].uuid;
        try {
          const projects = await this.getProjects(orgId);
          report.push({ name: 'projects', ok: true, detail: `找到 ${projects.length} 個專案` });
        } catch (err) {
          report.push({ name: 'projects', ok: false, detail: err.message });
        }
        try {
          const convs = await this.getAllConversations(orgId);
          report.push({ name: 'conversations', ok: true, detail: `找到 ${convs.length} 則對話` });
        } catch (err) {
          report.push({ name: 'conversations', ok: false, detail: err.message });
        }
        const usage = await this.getUsageStats(orgId);
        report.push({
          name: 'usage',
          ok: usage.available,
          detail: usage.available ? `可用 (${usage.endpoint})` : '端點不可用或尚未啟用',
        });
      }
    } catch (err) {
      report.push({ name: 'organizations', ok: false, detail: err.message });
    }
    return report;
  }
}
