import { configDefaults, defineConfig } from 'vitest/config';
import { build, type Plugin, type Rolldown } from 'vite';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, readdirSync, readFileSync } from 'node:fs';
import { basename, dirname, resolve } from 'node:path';

const root = import.meta.dirname;
/** Its version is in the address, because the service worker never asks for a file it has again. */
const POSE = `vendor/pose-${(JSON.parse(readFileSync(resolve(root, 'node_modules/@mediapipe/tasks-vision/package.json'), 'utf8')) as { version: string }).version}`;
const BUILD = (process.env.GITHUB_SHA ?? 'local').slice(0, 10);

function listFiles(dir: string, prefix = ''): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? listFiles(resolve(dir, e.name), `${prefix}${e.name}/`) : [`${prefix}${e.name}`],
  );
}

/** Every tools/<slug>/index.html becomes its own page. Folders starting with "_" are skipped. */
function toolPages(): Record<string, string> {
  const dir = resolve(root, 'tools');
  const pages: Record<string, string> = { main: resolve(root, 'index.html'), design: resolve(root, 'design/index.html'), join: resolve(root, 'join/index.html') };
  for (const slug of readdirSync(dir)) {
    const html = resolve(dir, slug, 'index.html');
    if (!slug.startsWith('_') && existsSync(html)) pages[slug] = html;
  }
  return pages;
}

/** Copies pdf.js runtime data (fonts, cmaps, wasm decoders) into dist/vendor/pdfjs. */
function pdfjsAssets(): Plugin {
  return {
    name: 'pdfjs-assets',
    apply: 'build',
    writeBundle(opts) {
      const src = resolve(root, 'node_modules/pdfjs-dist');
      for (const sub of ['cmaps', 'standard_fonts', 'wasm', 'iccs']) {
        cpSync(resolve(src, sub), resolve(opts.dir!, 'vendor/pdfjs', sub), { recursive: true });
      }
    },
  };
}

/**
 * Copies the body and hand trackers for the camera games into dist/vendor. They are large, so they aren't in the
 * precache: the service worker keeps them from the first time somebody plays one.
 */
function poseAssets(): Plugin {
  return {
    name: 'pose-assets',
    apply: 'build',
    writeBundle(opts) {
      const out = resolve(opts.dir!, POSE);
      for (const ext of ['js', 'wasm']) {
        const file = `vision_wasm_module_internal.${ext}`;
        cpSync(resolve(root, 'node_modules/@mediapipe/tasks-vision/wasm', file), resolve(out, 'wasm', file));
      }
      for (const model of ['pose_landmarker_lite.task', 'hand_landmarker.task']) cpSync(resolve(root, 'src/camera', model), resolve(out, model));
    },
  };
}

/** A page and every built file it can ask for, also later: whatever it mentions by name, and what that mentions. */
function filesOf(page: string, bundle: Rolldown.OutputBundle): string[] {
  const found = new Set([page]);
  for (const file of found) {
    const made = bundle[file]!;
    const text = made.type === 'chunk' ? made.code : /\.(html|css|js)$/.test(file) ? String(made.source) : '';
    for (const other of Object.keys(bundle)) if (/^assets\/.*(?<!\.map)$/.test(other) && text.includes(basename(other))) found.add(other);
  }
  return [...found];
}

/**
 * Generates sw.js: precaches the app shell (html/js/css/icons) so tools work offline.
 * A big screen with the Game Lobby gets only that, and keeps each game once it is opened.
 * Version = hash of the precache list contents, so any deploy busts the old cache.
 */
function serviceWorker(): Plugin {
  return {
    name: 'service-worker',
    apply: 'build',
    enforce: 'post',
    generateBundle(_opts, bundle) {
      const files = Object.keys(bundle).filter((f) => !f.endsWith('.map'));
      const hash = createHash('sha256');
      for (const f of files.sort()) {
        const chunk = bundle[f];
        hash.update(f);
        hash.update(chunk.type === 'chunk' ? chunk.code : chunk.source);
      }
      const publicFiles = listFiles(resolve(root, 'public'));
      for (const f of publicFiles) hash.update(readFileSync(resolve(root, 'public', f)));
      const short = (f: string) => './' + f.replace(/index\.html$/, '');
      const precache = ['./', ...[...files, ...publicFiles].map(short)];
      const source = readFileSync(resolve(root, 'src/sw.template.js'), 'utf8')
        .replace('__BUILD__', JSON.stringify(BUILD))
        .replace('__VERSION__', hash.digest('hex').slice(0, 12))
        .replace('__PRECACHE__', JSON.stringify([...new Set(precache)], null, 2))
        .replace('__LOBBY__', JSON.stringify(filesOf('tools/lobby/index.html', bundle).map(short), null, 2));
      this.emitFile({ type: 'asset', fileName: 'sw.js', source });
    },
  };
}

/**
 * `import code from './worker.ts?bundle'` gives that file bundled into one plain script, as text.
 * The Dojo starts it inside a sealed frame, which can't load any files of its own.
 */
function bundledText(): Plugin {
  const PREFIX = '\0bundle:';
  return {
    name: 'bundled-text',
    enforce: 'pre',
    resolveId(id, importer) {
      return id.endsWith('?bundle') && importer ? PREFIX + resolve(dirname(importer), id.replace(/\?bundle$/, '')) : null;
    },
    async load(id) {
      if (!id.startsWith(PREFIX)) return null;
      const entry = id.slice(PREFIX.length);
      const out = await build({
        configFile: false,
        logLevel: 'silent',
        build: { write: false, target: 'es2022', lib: { entry, formats: ['iife'], name: '_bundle' } },
      });
      const chunk = [out].flat().flatMap((o) => ('output' in o ? o.output : []))[0];
      if (chunk?.type !== 'chunk') throw new Error(`Couldn't bundle ${entry}`);
      // Rebuild when any of its files change. Names starting with \0 are the bundler's own, not files.
      for (const file of chunk.moduleIds) if (!file.startsWith('\0')) this.addWatchFile(file);
      return `export default ${JSON.stringify(chunk.code)}`;
    },
  };
}

/** What older browsers lack goes in front of every page's own script (see src/shared/older-browsers.ts). */
function olderBrowsers(): Plugin {
  return {
    name: 'older-browsers',
    transformIndexHtml: { order: 'pre', handler: () => [{ tag: 'script', attrs: { type: 'module', src: '/src/shared/older-browsers.ts' }, injectTo: 'head-prepend' }] },
  };
}

export default defineConfig({
  // GitHub Pages serves project sites from /<repo>/; CI passes BASE_PATH. Local dev uses "/".
  base: process.env.BASE_PATH ?? '/',
  // Which deploy this is. The lobby asks for a game's page by it, so it never gets an older one from a cache.
  define: { __BUILD__: JSON.stringify(BUILD), __POSE__: JSON.stringify(POSE) },
  build: {
    target: 'es2022',
    rollupOptions: { input: toolPages() },
  },
  plugins: [olderBrowsers(), bundledText(), pdfjsAssets(), poseAssets(), serviceWorker()],
  test: {
    include: ['src/**/*.test.ts', 'tools/**/*.test.ts', 'scripts/**/*.test.ts'],
    // Broken and retired, like its browser tests (playwright.config.ts).
    exclude: [...configDefaults.exclude, 'tools/fetch/**'],
    environment: 'node',
  },
});
