/**
 * [OPEN CORE - MIT License]
 * 使用瀏覽器原生 File System Access API 將備份檔案直接寫入使用者指定的本機資料夾。
 */

export class LocalFolderWriter {
  constructor(rootDirHandle) {
    this.rootDirHandle = rootDirHandle;
    this.dirCache = new Map();
  }

  static isSupported() {
    return typeof window !== 'undefined' && typeof window.showDirectoryPicker === 'function';
  }

  async _getDirHandle(segments) {
    let current = this.rootDirHandle;
    let key = '';
    for (const seg of segments) {
      if (!seg) continue;
      key = key ? `${key}/${seg}` : seg;
      if (this.dirCache.has(key)) {
        current = this.dirCache.get(key);
      } else {
        current = await current.getDirectoryHandle(seg, { create: true });
        this.dirCache.set(key, current);
      }
    }
    return current;
  }

  async writeText(relativePath, text) {
    const clean = relativePath.replace(/^\/+/, '').replace(/\/{2,}/g, '/');
    const parts = clean.split('/');
    const filename = parts.pop();
    const dirHandle = await this._getDirHandle(parts);
    const fileHandle = await dirHandle.getFileHandle(filename, { create: true });
    const writable = await fileHandle.createWritable();
    await writable.write(String(text ?? ''));
    await writable.close();
  }

  async writeJson(relativePath, obj) {
    await this.writeText(relativePath, JSON.stringify(obj, null, 2));
  }
}
