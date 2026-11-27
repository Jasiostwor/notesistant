import { deflateSync } from 'node:zlib';
import { nativeImage, type NativeImage } from 'electron';

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buffer: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buffer.length; i++) {
    c = CRC_TABLE[(c ^ buffer[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makePngChunk(type: string, data: Buffer): Buffer {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

/**
 * Programmatically builds a monochrome 18x18 PNG icon for the OS Tray
 * (marked as a macOS template image for automatic light/dark tinting).
 */
export function createTrayIconImage(): NativeImage {
  const size = 18;
  const bitmap = [
    '..................',
    '...############...',
    '..##..........##..',
    '..#..########..#..',
    '..#............#..',
    '..#..#####.....#..',
    '..#............#..',
    '..#..######....#..',
    '..#............#..',
    '..#..####...#..#..',
    '..#........###.#..',
    '..#..###....#..#..',
    '..#............#..',
    '..#............#..',
    '..##..........##..',
    '...############...',
    '..................',
    '..................',
  ];

  const rawRows: Buffer[] = [];
  for (let y = 0; y < size; y++) {
    const row = Buffer.alloc(1 + size * 4);
    row[0] = 0;
    const line = bitmap[y] ?? '';
    for (let x = 0; x < size; x++) {
      const offset = 1 + x * 4;
      if (line[x] === '#') {
        row[offset] = 24;
        row[offset + 1] = 24;
        row[offset + 2] = 28;
        row[offset + 3] = 255;
      }
    }
    rawRows.push(row);
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const idat = deflateSync(Buffer.concat(rawRows));
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const pngBuffer = Buffer.concat([
    signature,
    makePngChunk('IHDR', ihdr),
    makePngChunk('IDAT', idat),
    makePngChunk('IEND', Buffer.alloc(0)),
  ]);

  const image = nativeImage.createFromBuffer(pngBuffer);
  if (process.platform === 'darwin') {
    image.setTemplateImage(true);
  }
  return image;
}
