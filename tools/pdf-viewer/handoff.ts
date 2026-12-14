/**
 * Opening a PDF from another page (⌘O or `open` on the home page): the file is stored in the
 * viewer's own storage, then the viewer is loaded with #open=<hash> and opens it from there.
 * Imported lazily by src/shared/palette.ts, so other pages don't carry the viewer's code.
 */
import { sha256 } from '../../src/shared/idb.ts';
import * as store from './store.ts';

const isPdf = (f: File) => f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf');

/** Stores the PDFs among `files` and returns the viewer URL that opens them (null if none). */
export async function handOff(files: readonly File[], viewerUrl: string): Promise<string | null> {
  const hashes: string[] = [];
  for (const file of files.filter(isPdf)) {
    const bytes = await file.arrayBuffer();
    const hash = await sha256(bytes);
    // Page count is filled in when the viewer opens it.
    await store.rememberFile({ hash, name: file.name, numPages: 0, size: bytes.byteLength }, bytes);
    hashes.push(hash);
  }
  return hashes.length ? `${viewerUrl}#open=${hashes.join(',')}` : null;
}

/** The file hashes in a location hash like "#open=<hash>,<hash>"; [] if none or malformed. */
export function handedOff(locationHash: string): string[] {
  const m = /^#open=([0-9a-f,]+)$/.exec(locationHash);
  return m ? m[1]!.split(',').filter((h) => /^[0-9a-f]{64}$/.test(h)) : [];
}
