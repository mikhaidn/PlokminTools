/** Lets somebody have the picture of the fridge: through the phone's own sheet where there is one, and as a file otherwise. */
const NAME = 'hold-everything.png';

export async function keepPicture(from: HTMLCanvasElement | HTMLImageElement): Promise<string | void> {
  const blob = from instanceof HTMLImageElement ? await (await fetch(from.src)).blob() : await new Promise<Blob | null>((done) => from.toBlob(done, 'image/png'));
  if (!blob) throw new Error('The fridge won’t let go of it. Take a screenshot instead.');
  const file = new File([blob], blob.type === 'image/jpeg' ? NAME.replace('png', 'jpg') : NAME, { type: blob.type });
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
    } catch (e) {
      // Thinking better of it is fine.
      if (!(e instanceof DOMException && e.name === 'AbortError')) throw e;
    }
    return;
  }
  const url = URL.createObjectURL(blob);
  Object.assign(document.createElement('a'), { href: url, download: file.name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return 'Saved';
}
