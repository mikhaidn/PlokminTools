// Scaffolds a new tool:  npm run new-tool -- <slug> "<Name>" "<one-line description>"
import { cpSync, existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const [slug, name, desc = 'TODO: describe this tool.'] = process.argv.slice(2);
if (!slug || !name || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) {
  console.error('Usage: npm run new-tool -- <kebab-slug> "<Name>" "<description>"');
  process.exit(1);
}

const root = resolve(import.meta.dirname, '..');
const dest = resolve(root, 'tools', slug);
if (existsSync(dest)) {
  console.error(`tools/${slug} already exists`);
  process.exit(1);
}

cpSync(resolve(root, 'scripts/template'), dest, { recursive: true });
for (const file of readdirSync(dest)) {
  const p = resolve(dest, file);
  writeFileSync(p, readFileSync(p, 'utf8').replaceAll('__NAME__', name).replaceAll('__DESC__', desc).replaceAll('__SLUG__', slug));
}

const registry = resolve(root, 'src/tools.ts');
const marker = '  // @new-tool-marker';
const entry = `  {
    slug: '${slug}',
    name: ${JSON.stringify(name)},
    description: ${JSON.stringify(desc)},
    icon: '🧰',
    tags: [],
    status: 'beta',
  },
`;
const src = readFileSync(registry, 'utf8');
if (!src.includes(marker)) throw new Error('Registry marker missing in src/tools.ts');
writeFileSync(registry, src.replace(marker, entry + marker));

console.log(`Created tools/${slug}/ and registered it in src/tools.ts.\nRun \`npm run dev\` and open /tools/${slug}/`);
