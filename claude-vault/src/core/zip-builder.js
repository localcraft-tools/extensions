/**
 * [OPEN CORE - MIT License]
 * 零依賴純 JS ZIP 打包器（支援 UTF-8 檔名與瀏覽器原生 Deflate 壓縮）。
 * 專為 Chrome Manifest V3 設計，完全不依賴外部 CDN 或第三方打包工具。
 */

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let j = 0; j < 8; j++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(bytes) {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

async function deflateRaw(bytes) {
  if (typeof CompressionStream === 'undefined' || bytes.length < 64) {
    return { method: 0, data: bytes };
  }
  try {
    const cs = new CompressionStream('deflate-raw');
    const writer = cs.writable.getWriter();
    writer.write(bytes);
    writer.close();
    const compressed = new Uint8Array(await new Response(cs.readable).arrayBuffer());
    // 若壓縮後反而變大，則改用 STORE 模式
    if (compressed.length >= bytes.length) {
      return { method: 0, data: bytes };
    }
    return { method: 8, data: compressed };
  } catch {
    return { method: 0, data: bytes };
  }
}

function dosDateTime(date = new Date()) {
  const year = Math.max(1980, date.getFullYear()) - 1980;
  const month = date.getMonth() + 1;
  const day = date.getDate();
  const hours = date.getHours();
  const minutes = date.getMinutes();
  const seconds = Math.floor(date.getSeconds() / 2);

  const dosTime = (hours << 11) | (minutes << 5) | seconds;
  const dosDate = (year << 9) | (month << 5) | day;
  return { dosTime, dosDate };
}

export class ZipBuilder {
  constructor() {
    this.entries = [];
    this.encoder = new TextEncoder();
    this.usedPaths = new Set();
  }

  /**
   * 確保路徑唯一（避免同名檔案覆寫）
   */
  dedupePath(rawPath) {
    const clean = rawPath.replace(/^\/+/, '').replace(/\/{2,}/g, '/');
    if (!this.usedPaths.has(clean)) {
      this.usedPaths.add(clean);
      return clean;
    }
    const dotIdx = clean.lastIndexOf('.');
    const slashIdx = clean.lastIndexOf('/');
    const hasExt = dotIdx > slashIdx;
    const base = hasExt ? clean.slice(0, dotIdx) : clean;
    const ext = hasExt ? clean.slice(dotIdx) : '';

    let n = 2;
    let candidate = `${base}_${n}${ext}`;
    while (this.usedPaths.has(candidate)) {
      n++;
      candidate = `${base}_${n}${ext}`;
    }
    this.usedPaths.add(candidate);
    return candidate;
  }

  addText(path, text, date = new Date()) {
    const bytes = this.encoder.encode(String(text ?? ''));
    this.addBytes(path, bytes, date);
  }

  addJson(path, obj, date = new Date()) {
    this.addText(path, JSON.stringify(obj, null, 2), date);
  }

  addBytes(path, bytes, date = new Date()) {
    const uniquePath = this.dedupePath(path);
    const data = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    this.entries.push({ path: uniquePath, data, date });
  }

  async buildUint8Array() {
    const localParts = [];
    const centralParts = [];
    let offset = 0;

    for (const entry of this.entries) {
      const nameBytes = this.encoder.encode(entry.path);
      const crc = crc32(entry.data);
      const { method, data: payload } = await deflateRaw(entry.data);
      const { dosTime, dosDate } = dosDateTime(entry.date);

      // Local File Header (30 bytes + filename)
      const localHeader = new Uint8Array(30 + nameBytes.length);
      const lv = new DataView(localHeader.buffer);
      lv.setUint32(0, 0x04034b50, true); // signature
      lv.setUint16(4, 20, true); // version needed (2.0)
      lv.setUint16(6, 0x0800, true); // UTF-8 flag
      lv.setUint16(8, method, true); // compression method
      lv.setUint16(10, dosTime, true);
      lv.setUint16(12, dosDate, true);
      lv.setUint32(14, crc, true);
      lv.setUint32(18, payload.length, true);
      lv.setUint32(22, entry.data.length, true);
      lv.setUint16(26, nameBytes.length, true);
      lv.setUint16(28, 0, true); // extra length
      localHeader.set(nameBytes, 30);

      localParts.push(localHeader, payload);

      // Central Directory Header (46 bytes + filename)
      const centralHeader = new Uint8Array(46 + nameBytes.length);
      const cv = new DataView(centralHeader.buffer);
      cv.setUint32(0, 0x02014b50, true); // signature
      cv.setUint16(4, 20, true); // version made by
      cv.setUint16(6, 20, true); // version needed
      cv.setUint16(8, 0x0800, true); // UTF-8 flag
      cv.setUint16(10, method, true);
      cv.setUint16(12, dosTime, true);
      cv.setUint16(14, dosDate, true);
      cv.setUint32(16, crc, true);
      cv.setUint32(20, payload.length, true);
      cv.setUint32(24, entry.data.length, true);
      cv.setUint16(28, nameBytes.length, true);
      cv.setUint16(30, 0, true); // extra length
      cv.setUint16(32, 0, true); // comment length
      cv.setUint16(34, 0, true); // disk number
      cv.setUint16(36, 0, true); // internal attrs
      cv.setUint32(38, 0, true); // external attrs
      cv.setUint32(42, offset, true); // relative offset of local header
      centralHeader.set(nameBytes, 46);

      centralParts.push(centralHeader);
      offset += localHeader.length + payload.length;
    }

    const centralSize = centralParts.reduce((sum, p) => sum + p.length, 0);

    // End of Central Directory Record (22 bytes)
    const eocd = new Uint8Array(22);
    const ev = new DataView(eocd.buffer);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(4, 0, true);
    ev.setUint16(6, 0, true);
    ev.setUint16(8, this.entries.length, true);
    ev.setUint16(10, this.entries.length, true);
    ev.setUint32(12, centralSize, true);
    ev.setUint32(16, offset, true);
    ev.setUint16(20, 0, true);

    const totalSize = offset + centralSize + eocd.length;
    const result = new Uint8Array(totalSize);
    let cursor = 0;
    for (const part of localParts) {
      result.set(part, cursor);
      cursor += part.length;
    }
    for (const part of centralParts) {
      result.set(part, cursor);
      cursor += part.length;
    }
    result.set(eocd, cursor);
    return result;
  }

  async buildBlob() {
    const bytes = await this.buildUint8Array();
    return new Blob([bytes], { type: 'application/zip' });
  }
}
