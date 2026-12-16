/**
 * Lecteur ZIP pur TypeScript (STORE + DEFLATE via DecompressionStream natif).
 * Zéro dépendance externe — compatible Node 24, Navigateur et Tauri 2.
 */

const MAX_ZIP_ENTRIES = 500;
const MAX_TOTAL_UNCOMPRESSED_BYTES = 100 * 1024 * 1024; // 100 Mo (garde anti-zip-bomb)

async function inflateRawBytes(compressed: Uint8Array): Promise<Uint8Array> {
  const ds = new DecompressionStream("deflate-raw");
  const writer = ds.writable.getWriter();
  const writePromise = writer
    .write(compressed as unknown as BufferSource)
    .then(() => writer.close());
  const chunks: Uint8Array[] = [];
  const reader = ds.readable.getReader();
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      total += value.byteLength;
      if (total > MAX_TOTAL_UNCOMPRESSED_BYTES) {
        throw new Error("Archive .docx trop volumineuse après décompression.");
      }
      chunks.push(value);
    }
  }
  await writePromise;
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

function findEndOfCentralDirectory(view: DataView, len: number): number {
  const minPos = Math.max(0, len - 65557);
  for (let i = len - 22; i >= minPos; i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      return i;
    }
  }
  return -1;
}

/**
 * Extrait toutes les entrées d'une archive ZIP `.docx` en Map<chemin, Uint8Array>.
 */
export async function readZipEntries(
  bytes: Uint8Array,
): Promise<Map<string, Uint8Array>> {
  if (bytes.byteLength < 22) {
    throw new Error("Fichier .docx invalide ou tronqué.");
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const eocdOffset = findEndOfCentralDirectory(view, bytes.byteLength);
  if (eocdOffset === -1) {
    throw new Error("En-tête ZIP introuvable : ce fichier n'est pas un .docx valide.");
  }

  const totalEntries = view.getUint16(eocdOffset + 10, true);
  const cdOffset = view.getUint32(eocdOffset + 16, true);
  if (totalEntries > MAX_ZIP_ENTRIES) {
    throw new Error("Archive .docx contient trop d'entrées.");
  }

  const decoder = new TextDecoder("utf-8");
  const entries = new Map<string, Uint8Array>();
  let pos = cdOffset;
  let totalUncompressed = 0;

  for (let i = 0; i < totalEntries; i++) {
    if (pos + 46 > bytes.byteLength || view.getUint32(pos, true) !== 0x02014b50) {
      break;
    }
    const method = view.getUint16(pos + 10, true);
    const compSize = view.getUint32(pos + 20, true);
    const uncompSize = view.getUint32(pos + 24, true);
    const nameLen = view.getUint16(pos + 28, true);
    const extraLen = view.getUint16(pos + 30, true);
    const commentLen = view.getUint16(pos + 32, true);
    const localHeaderOffset = view.getUint32(pos + 42, true);

    const name = decoder.decode(bytes.subarray(pos + 46, pos + 46 + nameLen));
    pos += 46 + nameLen + extraLen + commentLen;

    // Ignore répertoires et chemins suspects (path traversal)
    if (name.endsWith("/") || name.includes("..")) {
      continue;
    }

    totalUncompressed += uncompSize;
    if (totalUncompressed > MAX_TOTAL_UNCOMPRESSED_BYTES) {
      throw new Error("Archive .docx dépasse la limite de sécurité (100 Mo).");
    }

    if (
      localHeaderOffset + 30 > bytes.byteLength ||
      view.getUint32(localHeaderOffset, true) !== 0x04034b50
    ) {
      continue;
    }
    const localNameLen = view.getUint16(localHeaderOffset + 26, true);
    const localExtraLen = view.getUint16(localHeaderOffset + 28, true);
    const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
    const slice = bytes.subarray(dataStart, dataStart + compSize);

    if (method === 0) {
      entries.set(name, new Uint8Array(slice));
    } else if (method === 8) {
      entries.set(name, await inflateRawBytes(slice));
    }
  }

  return entries;
}
