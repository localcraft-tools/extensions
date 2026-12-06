/**
 * [OPEN CORE - MIT License]
 * 產生完全離線可用的單頁檢視器 (viewer.html)，讓使用者雙擊即可在瀏覽器中
 * 依專案瀏覽、全文搜尋所有備份下來的對話與知識庫檔案，不需安裝任何軟體。
 */

function escapeScriptJson(obj) {
  return JSON.stringify(obj).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026');
}

export function buildOfflineViewerHtml(viewerIndex) {
  const embeddedData = escapeScriptJson(viewerIndex);

  return `<!DOCTYPE html>
<html lang="zh-Hant">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Claude Vault 離線備份檢視器</title>
  <style>
    :root { --bg:#faf8f5; --surface:#fff; --border:#e6dfd5; --text:#2a2520; --muted:#6f665d; --accent:#d97757; }
    * { box-sizing:border-box; }
    body { margin:0; font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","Noto Sans TC",sans-serif; background:var(--bg); color:var(--text); display:flex; height:100vh; overflow:hidden; }
    aside { width:310px; border-right:1px solid var(--border); background:var(--surface); display:flex; flex-direction:column; }
    .side-top { padding:14px; border-bottom:1px solid var(--border); }
    .side-top h1 { margin:0 0 4px; font-size:16px; }
    .meta { font-size:11px; color:var(--muted); margin-bottom:10px; }
    input[type="search"], select { width:100%; padding:8px 10px; border:1px solid var(--border); border-radius:8px; font-size:13px; margin-bottom:8px; }
    .list { flex:1; overflow-y:auto; padding:8px; }
    .item { padding:9px 10px; border-radius:8px; cursor:pointer; margin-bottom:4px; border:1px solid transparent; }
    .item:hover { background:var(--bg); }
    .item.active { background:#fdf1e6; border-color:var(--accent); }
    .item-title { font-weight:600; font-size:13px; margin-bottom:2px; }
    .item-sub { font-size:11px; color:var(--muted); }
    main { flex:1; overflow-y:auto; padding:28px 36px; }
    .doc-wrap { max-width:860px; margin:0 auto; background:var(--surface); border:1px solid var(--border); border-radius:12px; padding:24px 28px; }
    .toolbar { display:flex; justify-content:space-between; align-items:center; gap:12px; margin-bottom:16px; padding-bottom:12px; border-bottom:1px solid var(--border); }
    .btn { border:1px solid var(--border); background:var(--bg); color:var(--text); padding:6px 12px; border-radius:8px; cursor:pointer; font-size:12px; font-weight:600; }
    .btn:hover { background:#efe7dc; }
    pre { white-space:pre-wrap; word-break:break-word; font-family:inherit; line-height:1.7; font-size:14px; margin:0; }
    .empty { text-align:center; color:var(--muted); margin-top:80px; }
    @media print { aside, .toolbar { display:none !important; } body { display:block; height:auto; overflow:visible; } main { padding:0; } .doc-wrap { border:none; max-width:none; padding:0; } }
  </style>
</head>
<body>
  <aside>
    <div class="side-top">
      <h1>Claude Vault 離線檢視器</h1>
      <div id="meta" class="meta"></div>
      <input id="search" type="search" placeholder="全文搜尋標題或內容..." />
      <select id="projectFilter"><option value="ALL">全部項目</option></select>
    </div>
    <div id="list" class="list"></div>
  </aside>
  <main>
    <div id="viewer" class="doc-wrap">
      <div class="empty">請從左側選擇一則對話或專案文件。</div>
    </div>
  </main>
  <script>
    const DATA = ${embeddedData};
    const metaEl = document.getElementById('meta');
    const searchEl = document.getElementById('search');
    const filterEl = document.getElementById('projectFilter');
    const listEl = document.getElementById('list');
    const viewerEl = document.getElementById('viewer');

    metaEl.textContent = '備份時間：' + (DATA.exportedAt || '').slice(0, 19).replace('T', ' ') + ' ｜ 共 ' + DATA.items.length + ' 筆資料';
    const groups = Array.from(new Set(DATA.items.map(i => i.group)));
    groups.forEach(g => {
      const opt = document.createElement('option');
      opt.value = g;
      opt.textContent = g;
      filterEl.appendChild(opt);
    });

    let activeId = null;
    function renderList() {
      const q = searchEl.value.trim().toLowerCase();
      const grp = filterEl.value;
      const filtered = DATA.items.filter(item => {
        if (grp !== 'ALL' && item.group !== grp) return false;
        if (!q) return true;
        return (item.title || '').toLowerCase().includes(q) || (item.content || '').toLowerCase().includes(q);
      });
      listEl.innerHTML = '';
      if (filtered.length === 0) {
        listEl.innerHTML = '<div class="empty" style="margin-top:24px;">找不到符合條件的紀錄</div>';
        return;
      }
      filtered.forEach(item => {
        const div = document.createElement('div');
        div.className = 'item' + (item.id === activeId ? ' active' : '');
        div.innerHTML = '<div class="item-title"></div><div class="item-sub"></div>';
        div.querySelector('.item-title').textContent = item.title;
        div.querySelector('.item-sub').textContent = item.group + ' · ' + (item.date || '');
        div.onclick = () => showItem(item);
        listEl.appendChild(div);
      });
    }

    function showItem(item) {
      activeId = item.id;
      renderList();
      viewerEl.innerHTML = '';
      const bar = document.createElement('div');
      bar.className = 'toolbar';
      const title = document.createElement('strong');
      title.textContent = item.title + ' (' + item.group + ')';
      const actions = document.createElement('div');
      const printBtn = document.createElement('button');
      printBtn.className = 'btn';
      printBtn.textContent = '列印 / 另存 PDF';
      printBtn.onclick = () => window.print();
      actions.appendChild(printBtn);
      bar.appendChild(title);
      bar.appendChild(actions);
      const pre = document.createElement('pre');
      pre.textContent = item.content || '';
      viewerEl.appendChild(bar);
      viewerEl.appendChild(pre);
    }

    searchEl.addEventListener('input', renderList);
    filterEl.addEventListener('change', renderList);
    renderList();
    if (DATA.items.length > 0) showItem(DATA.items[0]);
  </script>
</body>
</html>`;
}
