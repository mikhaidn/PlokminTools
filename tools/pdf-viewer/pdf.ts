import { GlobalWorkerOptions, getDocument, type PDFDocumentProxy } from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { sha256 } from '../../src/shared/idb.ts';

GlobalWorkerOptions.workerSrc = workerUrl;

// Fonts, CMaps and image decoders. Dev serves them from node_modules; builds copy them (vite.config.ts).
const assets = import.meta.env.DEV ? '/node_modules/pdfjs-dist/' : `${import.meta.env.BASE_URL}vendor/pdfjs/`;

export interface LoadedDoc {
  id: string;
  /** SHA-256 of the file: identity for storage, sessions and notes. */
  hash: string;
  name: string;
  pdf: PDFDocumentProxy;
  /** Untouched copy of the file, kept so a pane can be popped out into another window. */
  bytes: ArrayBuffer;
  /** Tears down the document and its worker resources. */
  destroy(): Promise<void>;
}

let nextId = 1;

export async function loadPdf(name: string, bytes: ArrayBuffer, knownHash?: string): Promise<LoadedDoc> {
  const hash = knownHash ?? (await sha256(bytes));
  // pdf.js transfers (detaches) the buffer it's given, so hand it a copy.
  const task = getDocument({
    data: new Uint8Array(bytes.slice(0)),
    cMapUrl: `${assets}cmaps/`,
    cMapPacked: true,
    standardFontDataUrl: `${assets}standard_fonts/`,
    wasmUrl: `${assets}wasm/`,
    iccUrl: `${assets}iccs/`,
  });
  task.onPassword = (provide: (pw: string) => void, reason: number) => {
    const pw = prompt(reason === 2 ? 'Wrong password, try again:' : `"${name}" is password protected:`);
    if (pw === null) task.destroy();
    else provide(pw);
  };
  const pdf = await task.promise;
  return { id: `doc${nextId++}`, hash, name, pdf, bytes, destroy: () => task.destroy() };
}
