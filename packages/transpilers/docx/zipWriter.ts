/**
 * Écrivain PKZIP pur TypeScript (STORE method 0, CRC-32 IEEE 802.3, flag UTF-8).
 * Zéro dépendance externe — compatible Node 24, Navigateur et Tauri 2.
 */

export interface ZipWriteEntry {
  path: string;
  data: Uint8Array | string;
}

const CRC32_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) {
    c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  CRC32_TABLE[i] = c >>> 0;
}

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.byteLength; i++) {
    const idx = (crc ^ (bytes[i] ?? 0)) & 0xff;
    crc = (CRC32_TABLE[idx] ?? 0) ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function normalizeZipPath(rawPath: string): string {
  const normalized = rawPath.replace(/\\/g, "/").replace(/^\/+/, "").trim();
  if (!normalized) {
    throw new Error("Chemin d'entrée ZIP vide.");
  }
  const segments = normalized.split("/");
  if (segments.some((seg) => seg === ".." || seg === "")) {
    throw new Error(`Chemin ZIP invalide : ${rawPath}`);
  }
  return normalized;
}

export function writeZipEntries(entries: readonly ZipWriteEntry[]): Uint8Array {
  const encoder = new TextEncoder();
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];

  let localOffset = 0;
  let centralSize = 0;

  for (const entry of entries) {
    const path = normalizeZipPath(entry.path);
    const nameBytes = encoder.encode(path);
    const dataBytes =
      typeof entry.data === "string" ? encoder.encode(entry.data) : entry.data;
    const checksum = crc32(dataBytes);
    const size = dataBytes.byteLength;

    // Local File Header (30 bytes + name)
    const lfh = new Uint8Array(30 + nameBytes.byteLength);
    const lfhView = new DataView(lfh.buffer);
    lfhView.setUint32(0, 0x04034b50, true); // signature
    lfhView.setUint16(4, 20, true); // version needed
    lfhView.setUint16(6, 0x0800, true); // UTF-8 flag
    lfhView.setUint16(8, 0, true); // STORE
    lfhView.setUint16(10, 0, true); // mod time
    lfhView.setUint16(12, 0x5421, true); // mod date (2022-01-01)
    lfhView.setUint32(14, checksum, true);
    lfhView.setUint32(18, size, true);
    lfhView.setUint32(22, size, true);
    lfhView.setUint16(26, nameBytes.byteLength, true);
    lfhView.setUint16(28, 0, true); // extra length
    lfh.set(nameBytes, 30);

    localParts.push(lfh, dataBytes);

    // Central Directory Header (46 bytes + name)
    const cdh = new Uint8Array(46 + nameBytes.byteLength);
    const cdhView = new DataView(cdh.buffer);
    cdhView.setUint32(0, 0x02014b50, true);
    cdhView.setUint16(4, 20, true); // version made by
    cdhView.setUint16(6, 20, true); // version needed
    cdhView.setUint16(8, 0x0800, true); // UTF-8 flag
    cdhView.setUint16(10, 0, true); // STORE
    cdhView.setUint16(12, 0, true); // mod time
    cdhView.setUint16(14, 0x5421, true); // mod date
    cdhView.setUint32(16, checksum, true);
    cdhView.setUint32(20, size, true);
    cdhView.setUint32(24, size, true);
    cdhView.setUint16(28, nameBytes.byteLength, true);
    cdhView.setUint16(30, 0, true); // extra length
    cdhView.setUint16(32, 0, true); // comment length
    cdhView.setUint16(34, 0, true); // disk number start
    cdhView.setUint16(36, 0, true); // internal attrs
    cdhView.setUint32(38, 0, true); // external attrs
    cdhView.setUint32(42, localOffset, true);
    cdh.set(nameBytes, 46);

    centralParts.push(cdh);
    localOffset += lfh.byteLength + size;
    centralSize += cdh.byteLength;
  }

  // End of Central Directory (22 bytes)
  const eocd = new Uint8Array(22);
  const eocdView = new DataView(eocd.buffer);
  eocdView.setUint32(0, 0x06054b50, true);
  eocdView.setUint16(4, 0, true);
  eocdView.setUint16(6, 0, true);
  eocdView.setUint16(8, entries.length, true);
  eocdView.setUint16(10, entries.length, true);
  eocdView.setUint32(12, centralSize, true);
  eocdView.setUint32(16, localOffset, true);
  eocdView.setUint16(20, 0, true);

  const totalLength = localOffset + centralSize + eocd.byteLength;
  const out = new Uint8Array(totalLength);
  let pos = 0;
  for (const part of localParts) {
    out.set(part, pos);
    pos += part.byteLength;
  }
  for (const part of centralParts) {
    out.set(part, pos);
    pos += part.byteLength;
  }
  out.set(eocd, pos);
  return out;
}
