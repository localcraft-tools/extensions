/**
 * [OPEN CORE - MIT License]
 * 將 Claude 專案與對話 JSON 轉換為乾淨的 Markdown，並自動抽取獨立 Artifacts 檔案。
 */

const MIME_TO_EXT = {
  'text/html': '.html',
  'application/vnd.ant.react': '.tsx',
  'application/vnd.ant.code': '.txt',
  'application/vnd.ant.mermaid': '.mmd',
  'image/svg+xml': '.svg',
  'text/markdown': '.md',
  'text/csv': '.csv',
  'application/json': '.json',
};

const LANG_TO_EXT = {
  javascript: '.js',
  typescript: '.ts',
  tsx: '.tsx',
  jsx: '.jsx',
  python: '.py',
  html: '.html',
  css: '.css',
  json: '.json',
  sql: '.sql',
  bash: '.sh',
  shell: '.sh',
  markdown: '.md',
  yaml: '.yaml',
  xml: '.xml',
  svg: '.svg',
  mermaid: '.mmd',
};

export function sanitizeFilename(name, fallback = 'untitled', maxLen = 70) {
  const cleaned = String(name || '')
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\.+$/, '');
  const result = cleaned || fallback;
  return result.slice(0, maxLen).trim() || fallback;
}

export function formatDatePrefix(isoString) {
  if (!isoString) return 'unknown-date';
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return 'unknown-date';
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function guessArtifactExt(type, language) {
  if (language && LANG_TO_EXT[language.toLowerCase()]) {
    return LANG_TO_EXT[language.toLowerCase()];
  }
  if (type && MIME_TO_EXT[type]) {
    return MIME_TO_EXT[type];
  }
  return '.txt';
}

/**
 * 格式化單一專案的 README.md（包含專案描述與 Custom Instructions）
 */
export function formatProjectReadme(project, docs = []) {
  const lines = [
    `# ${project.name || '未命名專案'}`,
    '',
    `- **Project UUID**: \`${project.uuid || ''}\``,
    `- **建立時間**: ${project.created_at || '未知'}`,
    `- **更新時間**: ${project.updated_at || '未知'}`,
    `- **知識庫檔案數**: ${docs.length}`,
    '',
  ];

  if (project.description) {
    lines.push('## 專案簡介', '', project.description, '');
  }

  if (project.prompt_template) {
    lines.push('## 專案指令 (Custom Instructions)', '', '```markdown', project.prompt_template, '```', '');
  }

  if (docs.length > 0) {
    lines.push('## 知識庫檔案清單', '');
    for (const doc of docs) {
      lines.push(`- ${doc.file_name || doc.uuid}`);
    }
    lines.push('');
  }

  return lines.join('\n');
}

/**
 * 格式化單一對話為 Markdown，並回傳抽取出的 Artifacts 檔案陣列
 */
export function formatConversation(conv) {
  const title = conv.name || '未命名對話';
  const messages = Array.isArray(conv.chat_messages) ? conv.chat_messages : [];
  const artifacts = [];

  const md = [
    '---',
    `title: ${JSON.stringify(title)}`,
    `uuid: ${JSON.stringify(conv.uuid || '')}`,
    `created_at: ${JSON.stringify(conv.created_at || '')}`,
    `updated_at: ${JSON.stringify(conv.updated_at || '')}`,
    `project_uuid: ${JSON.stringify(conv.project_uuid || '')}`,
    `model: ${JSON.stringify(conv.model || '')}`,
    '---',
    '',
    `# ${title}`,
    '',
  ];

  messages.forEach((msg, idx) => {
    const role = msg.sender === 'human' ? 'User' : 'Claude';
    const timestamp = msg.created_at ? ` (${msg.created_at})` : '';
    md.push(`## ${idx + 1}. ${role}${timestamp}`, '');

    // 新版 Claude 訊息結構使用 content 陣列
    if (Array.isArray(msg.content) && msg.content.length > 0) {
      for (const block of msg.content) {
        if (block.type === 'text' && block.text) {
          md.push(block.text, '');
        } else if (block.type === 'thinking' && block.thinking) {
          md.push('<details><summary>思考過程 (Thinking)</summary>', '', block.thinking, '', '</details>', '');
        } else if (block.type === 'tool_use') {
          const input = block.input || {};
          if (block.name === 'artifacts' && input.content) {
            const artTitle = sanitizeFilename(input.title || input.id || `artifact_${artifacts.length + 1}`);
            const ext = guessArtifactExt(input.type, input.language);
            const filename = `${artTitle}${ext}`;
            artifacts.push({
              filename,
              title: input.title || artTitle,
              type: input.type || '',
              language: input.language || '',
              content: input.content,
            });
            md.push(`> **[Artifact]** \`${filename}\`（已另存於 \`artifacts/\` 資料夾）`, '');
          } else {
            md.push(
              `<details><summary>Tool: ${block.name || 'unknown'}</summary>`,
              '',
              '```json',
              JSON.stringify(input, null, 2),
              '```',
              '',
              '</details>',
              ''
            );
          }
        }
      }
    } else if (msg.text) {
      // 舊版純文字結構
      md.push(msg.text, '');
    }

    // 附件檔案（如上傳的文字檔）
    if (Array.isArray(msg.attachments) && msg.attachments.length > 0) {
      md.push('### 附件', '');
      for (const att of msg.attachments) {
        md.push(`- **${att.file_name || 'attachment'}** (${att.file_type || 'file'})`);
        if (att.extracted_content) {
          md.push('', '```', att.extracted_content, '```', '');
        }
      }
    }
  });

  return {
    markdown: md.join('\n'),
    artifacts,
  };
}
