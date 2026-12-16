// 極簡 Shapefile / DBF 讀取器（無相依套件），只支援 Polygon（type 5）。
import { readFileSync } from "node:fs";

export function readDbf(path) {
  const b = readFileSync(path);
  const n = b.readUInt32LE(4), headLen = b.readUInt16LE(8), recLen = b.readUInt16LE(10);
  const fields = [];
  for (let o = 32; b[o] !== 0x0d; o += 32) {
    fields.push({
      name: b.toString("latin1", o, o + 11).replace(/\0.*$/, ""),
      type: String.fromCharCode(b[o + 11]),
      len: b[o + 16],
    });
  }
  const rows = [];
  for (let i = 0; i < n; i++) {
    let o = headLen + i * recLen + 1;
    const row = {};
    for (const f of fields) {
      const s = b.toString("utf8", o, o + f.len).replace(/\0+/g, "").trim();
      row[f.name] = f.type === "N" || f.type === "F" ? (s === "" ? null : Number(s)) : s;
      o += f.len;
    }
    rows.push(row);
  }
  return rows;
}

/** 回傳每筆記錄的 rings：[[ [lon,lat], ... ], ...]（外環／內環混在一起，保持檔案順序） */
export function readShp(path) {
  const b = readFileSync(path);
  const out = [];
  let o = 100;
  while (o < b.length) {
    const len = b.readInt32BE(o + 4) * 2;
    const c = o + 8;
    const type = b.readInt32LE(c);
    if (type === 0) out.push([]);
    else if (type === 5) {
      const nParts = b.readInt32LE(c + 36), nPts = b.readInt32LE(c + 40);
      const parts = [];
      for (let i = 0; i < nParts; i++) parts.push(b.readInt32LE(c + 44 + i * 4));
      const pBase = c + 44 + nParts * 4;
      const rings = [];
      for (let i = 0; i < nParts; i++) {
        const end = i + 1 < nParts ? parts[i + 1] : nPts;
        const ring = [];
        for (let j = parts[i]; j < end; j++) ring.push([b.readDoubleLE(pBase + j * 16), b.readDoubleLE(pBase + j * 16 + 8)]);
        rings.push(ring);
      }
      out.push(rings);
    } else throw new Error("不支援的 shape type " + type);
    o += 8 + len;
  }
  return out;
}
