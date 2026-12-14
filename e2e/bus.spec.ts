import { expect, test } from './fixtures.ts';
import { makePdf } from './make-pdf.ts';

test('another window hears the viewer’s page and can send it commands', async ({ page, context }) => {
  await page.goto('./tools/pdf-viewer/');
  await page.locator('#file-input').setInputFiles({ name: 'bus.pdf', mimeType: 'application/pdf', buffer: makePdf(8) });
  await expect(page.locator('.pane')).toHaveCount(1);

  const other = await context.newPage();
  await other.goto('./');
  // A bare BroadcastChannel client speaking the bus protocol.
  const reply = await other.evaluate(
    () =>
      new Promise<{ context: unknown; result: unknown }>((resolve) => {
        const ch = new BroadcastChannel('plokmin:bus');
        const me = { app: 'notes', id: 'probe' };
        let viewer = '';
        let context: unknown = null;
        ch.onmessage = (e) => {
          const m = e.data;
          if (m.t === 'here' && m.from.app === 'pdf-viewer' && !viewer) {
            viewer = m.from.id;
            setTimeout(() => ch.postMessage({ t: 'cmd', id: 'x1', from: me, to: viewer, line: 'goto 3' }), 300);
          }
          if (m.t === 'context') context = m.ctx;
          if (m.t === 'result' && m.id === 'x1') setTimeout(() => resolve({ context, result: m }), 400);
        };
        ch.postMessage({ t: 'hello', from: me, at: Date.now() });
      }),
  );
  expect(reply.result).toMatchObject({ ok: true });
  await expect(page.locator('.pane-pos')).toHaveText('p. 3 · 3/8');
  expect(reply.context).toMatchObject({ name: 'bus.pdf', pages: 8, pane: 1 });
});
