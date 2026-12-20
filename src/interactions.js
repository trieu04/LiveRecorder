import { createReadStream, createWriteStream, existsSync } from "node:fs";
import { rename, rm, stat } from "node:fs/promises";
import { join } from "node:path";
import { pipeline } from "node:stream/promises";
import { constants, createZstdCompress, createZstdDecompress } from "node:zlib";

// interactions.jsonl holds the raw TikTok message of every interaction. It is
// large (12–29 KB per event) and only read to download it or restore avatars,
// so a finished session keeps it as interactions.jsonl.zst (about 1/33).
export const RAW = "interactions.jsonl";
export const PACKED = RAW + ".zst";

// A session still being written has the plain file. A leftover plain file next
// to a packed one only happens if compression stopped before removing it; the
// packed file is complete then, because it is renamed into place last.
export function interactionsFile(dir) {
  if (existsSync(join(dir, PACKED))) return join(dir, PACKED);
  if (existsSync(join(dir, RAW))) return join(dir, RAW);
  return null;
}

export function readInteractions(dir) {
  const file = interactionsFile(dir);
  if (!file) return null;
  const input = createReadStream(file);
  if (!file.endsWith(".zst")) return input;
  const output = createZstdDecompress();
  input.on("error", (error) => output.destroy(error));
  // A reader that stops early (readHead) closes the file too.
  output.on("close", () => input.destroy());
  return input.pipe(output);
}

// Call only after the recording stopped writing to dir. Safe to repeat and
// to interrupt: the plain file is removed only after the packed one is in place.
export function compressInteractions(dir, level = 3) {
  return compressFile(join(dir, RAW), level);
}

// file -> file.zst, then the plain file is removed.
export async function compressFile(raw, level = 3) {
  const packed = raw + ".zst";
  const before = (await stat(raw).catch(() => null))?.size;
  if (before === undefined) return null;
  // Per-process name: the recorder and pnpm interactions:pack may overlap.
  const partial = packed + "." + process.pid + ".partial";
  try {
    await pipeline(
      createReadStream(raw),
      createZstdCompress({
        params: {
          [constants.ZSTD_c_compressionLevel]: level,
          [constants.ZSTD_c_checksumFlag]: 1,
        },
      }),
      createWriteStream(partial),
    );
    await rename(partial, packed);
  } catch (error) {
    await rm(partial, { force: true });
    throw error;
  }
  await rm(raw, { force: true });
  return { before, after: (await stat(packed)).size };
}

// A plain or packed file as a stream of its plain bytes.
export function readPlainOrPacked(file) {
  if (existsSync(file)) return createReadStream(file);
  if (!existsSync(file + ".zst")) return null;
  const input = createReadStream(file + ".zst");
  const output = createZstdDecompress();
  input.on("error", (error) => output.destroy(error));
  // A reader that stops early (readHead) closes the file too.
  output.on("close", () => input.destroy());
  return input.pipe(output);
}

// The first bytes of a journal, plain or packed, without reading the rest:
// an archived journal can be hundreds of megabytes.
export async function readHead(file, bytes = 65536) {
  const stream = readPlainOrPacked(file);
  if (!stream) return "";
  const chunks = [];
  let total = 0;
  try {
    for await (const chunk of stream) {
      chunks.push(chunk);
      total += chunk.length;
      if (total >= bytes) break;
    }
  } finally {
    stream.destroy();
  }
  return Buffer.concat(chunks).subarray(0, bytes).toString("utf8");
}
