// Deterministic 256×256 PNG map tiles for the regression suite and the performance script
// (no external tile servers are contacted).
import zlib from 'node:zlib';

function crc32(buf) {
  if (typeof zlib.crc32 === 'function') return zlib.crc32(buf) >>> 0;
  let crc = ~0;
  for (let i = 0; i < buf.length; i += 1) {
    crc ^= buf[i];
    for (let k = 0; k < 8; k += 1) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
  }
  return ~crc >>> 0;
}

/** 256×256 RGBA PNG: solid fill, optional 1 px border (gives the map a visible tile grid). */
export function tilePng([r, g, b, a = 255], border = null) {
  const size = 256;
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y += 1) {
    const row = y * (size * 4 + 1);
    for (let x = 0; x < size; x += 1) {
      const edge = border && (x === 0 || y === 0);
      raw.set(edge ? border : [r, g, b, a], row + 1 + x * 4);
    }
  }
  const chunk = (type, data) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type), data]);
    const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
    return Buffer.concat([len, td, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))
  ]);
}

export const LIGHT_TILE = tilePng([236, 232, 224], [214, 208, 198, 255]);
export const DARK_TILE = tilePng([38, 40, 46], [58, 61, 70, 255]);
export const RADAR_TILE = tilePng([0x00, 0xa3, 0xe0]); // 20 dBZ → Rainy's "moderate" class

