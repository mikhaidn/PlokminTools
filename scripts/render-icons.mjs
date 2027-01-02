// Renders PNG app icons from the SVGs in public/icons (PWA installs want PNGs).
// Run after editing an icon SVG: `node scripts/render-icons.mjs`. Uses Playwright's Chromium.
import { chromium } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const dir = resolve(import.meta.dirname, '../public/icons');
const browser = await chromium.launch();
const page = await browser.newPage();
for (const name of ['icon', 'pdf', 'return', 'kendo', 'bowling', 'mini-golf', 'shuriken', 'fishing', 'holdem', 'freecell', 'crossed', 'jigsaw', 'lobby', 'topping-out', 'exit-pursued', 'paperweight', 'lamplighters', 'six-ball-monty', 'windfall', 'long-gone', 'fetch', 'bare-hands', 'near-miss', 'meltdown', 'chess', 'dead-letter', 'smudge-match', 'hold-everything', 'night-freight']) {
  const svg = readFileSync(resolve(dir, `${name}.svg`), 'utf8');
  for (const size of [192, 512]) {
    await page.setViewportSize({ width: size, height: size });
    await page.setContent(`<style>*{margin:0}svg{width:${size}px;height:${size}px;display:block}</style>${svg}`);
    await page.locator('svg').screenshot({ path: resolve(dir, `${name}-${size}.png`), omitBackground: true });
  }
}
await browser.close();
console.log('icons written to public/icons');
