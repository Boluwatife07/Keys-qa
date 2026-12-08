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
