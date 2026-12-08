/**
 * A real (uncompressed) BMP image of about `megabytes` MB, made in memory.
 * Used for the "photo over 15 MB" checks without storing a huge file in the repo.
 */
export function bigBmp(megabytes: number): Buffer {
  const target = megabytes * 1024 * 1024;
  const width = 2400;
  const rowBytes = width * 3; // 24-bit, 2400*3 is a multiple of 4: no row padding
  const height = Math.ceil((target - 54) / rowBytes);
  const pixelBytes = rowBytes * height;
  const buf = Buffer.alloc(54 + pixelBytes);
  buf.write('BM', 0, 'ascii');
  buf.writeUInt32LE(54 + pixelBytes, 2);
  buf.writeUInt32LE(54, 10);
  buf.writeUInt32LE(40, 14);
  buf.writeInt32LE(width, 18);
  buf.writeInt32LE(height, 22);
  buf.writeUInt16LE(1, 26);
  buf.writeUInt16LE(24, 28);
  buf.writeUInt32LE(pixelBytes, 34);
  // A simple pattern so the picture is not one flat colour.
  for (let y = 0; y < height; y++) {
    const row = 54 + y * rowBytes;
    for (let x = 0; x < width; x++) {
      const o = row + x * 3;
      buf[o] = (x * 7) & 255;
      buf[o + 1] = (y * 3) & 255;
      buf[o + 2] = ((x + y) * 5) & 255;
    }
  }
  return buf;
}

/**
 * A real PNG of about `megabytes` MB (random pixels, stored without compression), made in memory.
 * Used for "photo over 15 MB" with a type the web accepts.
 */
export function bigPng(megabytes: number): Buffer {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const zlib = require('zlib') as typeof import('zlib');
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (b: Buffer) => {
    let c = 0xffffffff;
    for (const x of b) c = crcTable[(c ^ x) & 255] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const c = Buffer.alloc(4);
    c.writeUInt32BE(crc(td));
    return Buffer.concat([len, td, c]);
  };
  const width = 2400;
  const rowBytes = 1 + width * 3;
  const height = Math.ceil((megabytes * 1024 * 1024) / rowBytes);
  const raw = Buffer.alloc(rowBytes * height);
  let seed = 12345;
  for (let i = 0; i < raw.length; i++) {
    if (i % rowBytes === 0) { raw[i] = 0; continue; } // filter byte
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    raw[i] = seed & 255;
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; ihdr[9] = 2; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 0 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}
