/**
 * [OPEN CORE - MIT License]
 * 備份匯出排程控制器（v0.2.0）：
 * - 支援輸出為單一 ZIP 檔，或透過 File System Access API 直接寫入本機資料夾。
 * - 自動於備份根目錄產生離線單頁檢視器 (viewer.html)，支援全文搜尋與另存 PDF。
 */

import { ZipBuilder } from './zip-builder.js';
import { LocalFolderWriter } from './fs-writer.js';
import { buildOfflineViewerHtml } from './offline-viewer.js';
import {
  formatConversation,
  formatDatePrefix,
  formatProjectReadme,
  sanitizeFilename,
} from './markdown-formatter.js';

export class ClaudeExporter {
  constructor(apiClient, { onProgress = () => {}, onLog = () => {} } = {}) {
    this.api = apiClient;
    this.onProgress = onProgress;
    this.onLog = onLog;
  }

  /**
   * 執行匯出。若提供 dirHandle 則直接寫入本機資料夾；否則回傳 ZIP Blob。
   */
  async exportBackup({
    orgId,
    selectedProjectIds = null,
    includeStandaloneChats = true,
    includeRawJson = true,
    includeOfflineViewer = true,
    dirHandle = null,
    signal = null,
  }) {
    const zip = dirHandle ? null : new ZipBuilder();
    const fsWriter = dirHandle ? new LocalFolderWriter(dirHandle) : null;
    const writeText = async (path, text) => {
      if (fsWriter) await fsWriter.writeText(path, text);
      else zip.addText(path, text);
    };
    const writeJson = async (path, obj) => {
      if (fsWriter) await fsWriter.writeJson(path, obj);
      else zip.addJson(path, obj);
    };

    const errors = [];
    const viewerItems = [];
    const stats = {
      exportedAt: new Date().toISOString(),
      orgId,
      mode: dirHandle ? 'local_folder' : 'zip',
      projectsCount: 0,
      docsCount: 0,
      conversationsCount: 0,
      artifactsCount: 0,
      errors: [],
    };

    const checkAbort = () => {
      if (signal?.aborted) {
        throw new Error('使用者已取消匯出作業。');
      }
    };

    this.onProgress({ phase: '讀取專案與對話清單...', current: 0, total: 1 });
    const [allProjects, allConversations] = await Promise.all([
      this.api.getProjects(orgId),
      this.api.getAllConversations(orgId),
    ]);
    checkAbort();

    const targetProjects = selectedProjectIds
      ? allProjects.filter((p) => selectedProjectIds.includes(p.uuid))
      : allProjects;

    const convByProject = new Map();
    const standaloneConvs = [];
    for (const conv of allConversations) {
      if (conv.project_uuid) {
        if (!convByProject.has(conv.project_uuid)) {
          convByProject.set(conv.project_uuid, []);
        }
        convByProject.get(conv.project_uuid).push(conv);
      } else {
        standaloneConvs.push(conv);
      }
    }

    const totalTasks =
      targetProjects.length +
      targetProjects.reduce((sum, p) => sum + (convByProject.get(p.uuid)?.length || 0), 0) +
      (includeStandaloneChats ? standaloneConvs.length : 0);

    let completed = 0;
    const step = (phase) => {
      completed++;
      this.onProgress({ phase, current: completed, total: Math.max(1, totalTasks) });
    };

    // 1. 匯出專案（README + 知識庫檔案 + 專案內對話）
    for (const proj of targetProjects) {
      checkAbort();
      const projName = proj.name || proj.uuid;
      const projFolder = `projects/${sanitizeFilename(projName, proj.uuid)}`;
      step(`讀取專案：${projName}`);

      let projDetail = proj;
      let docs = [];
      try {
        projDetail = await this.api.getProjectDetail(orgId, proj.uuid);
      } catch (err) {
        errors.push({ type: 'project_detail', uuid: proj.uuid, name: projName, error: err.message });
      }

      try {
        docs = await this.api.getProjectDocs(orgId, proj.uuid);
      } catch (err) {
        errors.push({ type: 'project_docs', uuid: proj.uuid, name: projName, error: err.message });
      }

      const readmeMd = formatProjectReadme(projDetail, docs);
      await writeText(`${projFolder}/README.md`, readmeMd);
      if (includeRawJson) {
        await writeJson(`${projFolder}/project.json`, projDetail);
      }
      if (includeOfflineViewer) {
        viewerItems.push({
          id: `proj_${proj.uuid}`,
          group: `專案：${projName}`,
          title: `專案總覽與指令 (README)`,
          date: formatDatePrefix(projDetail.updated_at || projDetail.created_at),
          content: readmeMd,
        });
      }

      for (const doc of docs) {
        const docName = sanitizeFilename(doc.file_name, `${doc.uuid}.txt`, 100);
        await writeText(`${projFolder}/docs/${docName}`, doc.content || '');
        stats.docsCount++;
        if (includeOfflineViewer) {
          viewerItems.push({
            id: `doc_${doc.uuid || stats.docsCount}`,
            group: `專案：${projName}`,
            title: `[檔案] ${doc.file_name || docName}`,
            date: formatDatePrefix(doc.created_at),
            content: doc.content || '',
          });
        }
      }

      stats.projectsCount++;

      const projConvs = convByProject.get(proj.uuid) || [];
      for (const convMeta of projConvs) {
        checkAbort();
        step(`匯出專案對話：${convMeta.name || convMeta.uuid}`);
        await this._exportSingleConversation({
          writeText,
          writeJson,
          orgId,
          convMeta,
          baseDir: `${projFolder}/chats`,
          groupLabel: `專案：${projName}`,
          includeRawJson,
          includeOfflineViewer,
          viewerItems,
          stats,
          errors,
        });
      }
    }

    // 2. 匯出獨立對話
    if (includeStandaloneChats) {
      for (const convMeta of standaloneConvs) {
        checkAbort();
        step(`匯出獨立對話：${convMeta.name || convMeta.uuid}`);
        await this._exportSingleConversation({
          writeText,
          writeJson,
          orgId,
          convMeta,
          baseDir: 'standalone_chats',
          groupLabel: '獨立對話',
          includeRawJson,
          includeOfflineViewer,
          viewerItems,
          stats,
          errors,
        });
      }
    }

    stats.errors = errors;
    await writeJson('backup_manifest.json', stats);

    if (includeOfflineViewer) {
      this.onProgress({ phase: '產生離線檢視器 (viewer.html)...', current: totalTasks, total: Math.max(1, totalTasks) });
      const viewerHtml = buildOfflineViewerHtml({
        exportedAt: stats.exportedAt,
        items: viewerItems,
      });
      await writeText('viewer.html', viewerHtml);
    }

    if (zip) {
      this.onProgress({ phase: '正在壓縮打包 ZIP...', current: totalTasks, total: Math.max(1, totalTasks) });
      const blob = await zip.buildBlob();
      return { blob, stats };
    }

    return { blob: null, stats };
  }

  async _exportSingleConversation({
    writeText,
    writeJson,
    orgId,
    convMeta,
    baseDir,
    groupLabel,
    includeRawJson,
    includeOfflineViewer,
    viewerItems,
    stats,
    errors,
  }) {
    try {
      const fullConv = await this.api.getConversationDetail(orgId, convMeta.uuid);
      const datePrefix = formatDatePrefix(fullConv.created_at || convMeta.created_at);
      const safeTitle = sanitizeFilename(fullConv.name || convMeta.name, convMeta.uuid);
      const fileStem = `${datePrefix}_${safeTitle}`;

      const { markdown, artifacts } = formatConversation(fullConv);
      await writeText(`${baseDir}/${fileStem}.md`, markdown);

      if (includeRawJson) {
        await writeJson(`${baseDir}/raw/${fileStem}.json`, fullConv);
      }

      for (const art of artifacts) {
        await writeText(`${baseDir}/artifacts/${fileStem}/${art.filename}`, art.content);
        stats.artifactsCount++;
      }

      if (includeOfflineViewer) {
        viewerItems.push({
          id: `chat_${convMeta.uuid}`,
          group: groupLabel,
          title: fullConv.name || convMeta.name || '未命名對話',
          date: datePrefix,
          content: markdown,
        });
      }

      stats.conversationsCount++;
    } catch (err) {
      errors.push({
        type: 'conversation',
        uuid: convMeta.uuid,
        name: convMeta.name,
        error: err.message,
      });
    }
  }
}
