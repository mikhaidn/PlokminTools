/**
 * Settles once every stylesheet of the page is there, or won't come. Safari can run a page's modules
 * before that, and then colours read from the CSS are empty and a canvas painted with them is black.
 * See https://bugs.webkit.org/show_bug.cgi?id=261655
 */
export async function styled(): Promise<void> {
  const late = [...document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]')].filter((link) => !link.sheet);
  await Promise.all(late.map((link) => new Promise<unknown>((done) => ['load', 'error'].forEach((type) => link.addEventListener(type, done, { once: true })))));
}
