import { randomUUID } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import type { Writable } from 'node:stream';
import { finished } from 'node:stream/promises';

type GOAtomicFileWriteHandler = (stream: Writable) => void | Promise<void>;

/**
 * Writes a file through a temporary file in the same directory, renamed onto the output only when the writing is
 * complete: a failed write leaves the previous file as it was and no temporary file behind.
 * Creates the parent directories if they do not exist.
 *
 * @param outputPath - Final path of the file
 * @param encoding - Encoding of the written text
 * @param write - Writes the content into the stream; the stream is ended after it returns
 */
export async function writeFileAtomically(
  outputPath: string,
  encoding: BufferEncoding,
  write: GOAtomicFileWriteHandler,
): Promise<void> {
  const dir = path.dirname(outputPath);
  await fs.mkdir(dir, { recursive: true });

  const temporaryPath = path.join(dir, `.${path.basename(outputPath)}.${randomUUID()}.tmp`);
  const stream = createWriteStream(temporaryPath, { encoding, flags: 'wx' });
  const written = finished(stream);
  // Awaited below: the handler only keeps an early failure from being reported as unhandled.
  written.catch(() => undefined);
  try {
    await write(stream);
    stream.end();
    await written;
    await fs.rename(temporaryPath, outputPath);
  } catch (error) {
    stream.destroy();
    await written.catch(() => undefined);
    await fs.rm(temporaryPath, { force: true });
    throw error;
  }
}
