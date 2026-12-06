# Chrome Web Store 上架審查文案與填表指南（Claude Vault）

可直接複製貼上至 Chrome Web Store Developer Dashboard（建議上架語系設為 English + 繁體中文）。

## 1. 商店基本資訊（Store Listing）

- **Extension Name (EN)**: `Claude Vault — Local Backup & Project Exporter for Claude`
- **Extension Name (繁中)**: `Claude Vault — Claude 專案與對話本機備份工具`
- **Category**: `Productivity`
- **Short Description (EN, <=132 chars)**:
  `Back up your Claude projects, docs, chats & artifacts locally to ZIP or folders with an offline viewer. Open-core & 100% private.`
- **Short Description (繁中, <=132 字)**:
  `100% 本機執行的 Claude 專案、知識庫、對話與 Artifacts 備份工具，內建離線全文搜尋檢視器、跨帳號搬移與資料夾整理。`

### Detailed Description (EN)
```text
Claude Vault lets you export, back up, and organize your own Claude.ai projects, knowledge files, conversations, and artifacts — 100% locally inside your browser.

WHY CLAUDE VAULT?
• 100% Local & Private: Zero developer servers, zero analytics, zero cloud uploads. Your chats never leave your computer.
• Open-Core Auditable Engine: The core API, Markdown formatter, and zero-dependency ZIP builder are MIT open source so anyone can verify how your data is handled.
• No Subscription Fatigue: Core backup features are free forever. Optional Pro features use a simple one-time license.

KEY FEATURES
✓ One-Click Full or Selective Backup: Export project descriptions, Custom Instructions, knowledge docs, Markdown chats, raw JSON, and standalone Artifacts (HTML, TSX, Python, SVG, etc.) to a single ZIP or directly to a local folder.
✓ Built-in Offline Viewer (viewer.html): Every backup includes a standalone searchable web page so you can browse, filter by project, full-text search, and print/save chats to PDF offline.
✓ In-Page Floating Folders: Organize your favorite Claude chats and projects into custom folders directly inside claude.ai without breaking the native UI.
✓ Cross-Account Project Migration (Pro): Export one or all projects (instructions + knowledge files) as a portable JSON bundle and automatically recreate them in a new Claude account.
✓ Scheduled Automatic Backups (Pro): Run daily or weekly background ZIP backups automatically to your Downloads folder.

Disclaimer: Claude Vault is an independent user utility and is not affiliated with or endorsed by Anthropic.
```

## 2. 隱私權審查表單（Privacy Practices — 最關鍵！）

### Single Purpose Description (單一用途說明)
```text
Helps users locally back up, offline-view, organize, and migrate their own Claude.ai projects, documents, and conversations directly in their browser.
```

### Permission Justifications (逐項權限理由，直接照貼)
- **`host_permissions (https://claude.ai/*)`**:
  `Required solely to read the user's own projects, project documents, and chat conversations from their already logged-in claude.ai session when the user initiates a backup or project migration.`
- **`scripting`**:
  `Used to execute same-origin fetch requests inside the user's active claude.ai tab so backup requests use the user's existing browser session without sending credentials to any external server.`
- **`downloads`**:
  `Used exclusively to save locally generated ZIP archives and JSON project migration bundles to the user's local Downloads directory.`
- **`storage`**:
  `Used to persist local user preferences, custom folder bookmarks, scheduled backup settings, and optional Pro license activation state in chrome.storage.local.`
- **`sidePanel`**:
  `Used to render the main Claude Vault backup, migration, scheduling, and diagnostics interface alongside claude.ai.`
- **`tabs`**:
  `Used to locate an open claude.ai tab for running same-origin backup requests.`
- **`alarms`**:
  `Used only when the user explicitly enables scheduled automatic local backups.`
- **Are you using remote code?**: 勾選 **No, I am not using remote code**（我們零外部 CDN、零 `eval`，100% 本地打包）。

### Data Usage Checkboxes
- 全部資料收集項目（Personally identifiable information, Health, Financial, Authentication, Personal communications, Web history 等）：**全部不勾選（Do NOT collect）**。
- 勾選下方三項認證聲明（不販售資料、不作無關用途、不作信用評估）。
- **Privacy Policy URL**: 填入你的 GitHub Pages 網址，例如 `https://localcraft-tools.github.io/extensions/privacy.html`。
