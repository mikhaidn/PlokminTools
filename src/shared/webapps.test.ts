import { describe, expect, it } from 'vitest';
import { describeSandbox, findApp, findManifestHref, findTitle, parseManifest, parseWebUrl, putApp, sandboxFor, sanitizeApps, type WebApp } from './webapps.ts';

const HERE = 'https://mikhaidn.github.io/PlokminTools/tools/apps/';

describe('parseWebUrl', () => {
  it('adds https to a bare address and keeps http(s) URLs', () => {
    expect(parseWebUrl('example.com/app', HERE).href).toBe('https://example.com/app');
    expect(parseWebUrl(' http://localhost:3000 ', HERE).href).toBe('http://localhost:3000/');
    expect(parseWebUrl('/Other/', HERE).href).toBe('https://mikhaidn.github.io/Other/');
  });
  it('refuses other schemes and nonsense', () => {
    expect(() => parseWebUrl('javascript:alert(1)', HERE)).toThrow('Only http and https pages can be opened');
    expect(() => parseWebUrl('data:text/html,hi', HERE)).toThrow('Only http and https');
    expect(() => parseWebUrl('', HERE)).toThrow('Give a web address');
    expect(() => parseWebUrl('https://', HERE)).toThrow("isn't a web address");
  });
});

describe('sandboxFor', () => {
  it('lets other sites keep their own origin and storage', () => {
    expect(sandboxFor('https://example.com/', HERE)).toContain('allow-same-origin');
  });
  it('runs pages on our own origin as anonymous unless trusted', () => {
    const same = 'https://mikhaidn.github.io/TheParlor/';
    expect(sandboxFor(same, HERE)).toContain('allow-scripts');
    expect(sandboxFor(same, HERE)).not.toContain('allow-same-origin');
    expect(sandboxFor(same, HERE, true)).toContain('allow-same-origin');
    expect(describeSandbox(same, HERE)).toContain('without storage');
    expect(describeSandbox(same, HERE, true)).toContain('could read your PDFs');
  });
});

describe('manifests', () => {
  const page = 'https://mikhaidn.github.io/TheParlor/';
  it('finds the manifest link however it is written', () => {
    expect(findManifestHref('<link rel="icon" href="x.png"><link href=manifest.webmanifest rel=manifest>', page)).toBe('https://mikhaidn.github.io/TheParlor/manifest.webmanifest');
    expect(findManifestHref("<LINK REL='manifest' HREF='/a/m.json'>", page)).toBe('https://mikhaidn.github.io/a/m.json');
    expect(findManifestHref('<link rel="stylesheet" href="s.css">', page)).toBeNull();
    expect(findTitle('<title> The &amp; Parlor </title>')).toBe('The & Parlor');
  });
  it('reads name, start URL, a mid-size icon and colour', () => {
    const m = { name: 'The Parlor Daily', short_name: 'Parlor', start_url: './?daily', theme_color: '#123', icons: [{ src: 'i-512.png', sizes: '512x512' }, { src: 'i-192.png', sizes: '192x192' }, { src: 'i-16.png', sizes: '16x16' }] };
    expect(parseManifest(m, `${page}manifest.json`, page)).toEqual({ url: `${page}?daily`, name: 'Parlor', icon: `${page}i-192.png`, themeColor: '#123' });
  });
  it('falls back to the page address, and ignores a start URL on another site', () => {
    expect(parseManifest({ start_url: 'https://evil.example/' }, `${page}m.json`, page)).toEqual({ url: page, name: 'mikhaidn.github.io', icon: undefined, themeColor: undefined });
    expect(parseManifest(null, `${page}m.json`, page).url).toBe(page);
  });
});

describe('the app list', () => {
  const app = (name: string, url: string): WebApp => ({ v: 1, name, url, trusted: false, addedAt: 0 });
  const apps = [app('Parlor', 'https://mikhaidn.github.io/TheParlor/'), app('Paint', 'https://paint.example/')];
  it('finds apps by name or address', () => {
    expect(findApp(apps, 'parlor')?.name).toBe('Parlor');
    expect(findApp(apps, 'pa')?.name).toBe('Parlor');
    expect(findApp(apps, 'int')?.name).toBe('Paint');
    expect(findApp(apps, 'paint.example')?.name).toBe('Paint');
    expect(findApp(apps, 'nope')).toBeNull();
  });
  it('re-adding an address replaces it; junk is dropped on load', () => {
    expect(putApp(apps, { ...app('Paint 2', 'https://paint.example/') }).map((a) => a.name)).toEqual(['Paint 2', 'Parlor']);
    expect(sanitizeApps([apps[0], { v: 1, name: 'x', url: 'javascript:1' }, null, 'x']).map((a) => a.name)).toEqual(['Parlor']);
    expect(sanitizeApps('nope')).toEqual([]);
  });
});
