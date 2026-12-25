/** iOS lays its keyboard over the page and scrolls. This makes room for it instead, so what somebody writes about and the button stay in sight. */
export function makeRoomForKeyboard(root: HTMLElement, box: HTMLElement): void {
  const view = window.visualViewport;
  view?.addEventListener('resize', () => {
    const covered = view.scale > 1 ? 0 : innerHeight - view.height;
    root.style.paddingBottom = covered > 1 ? `${covered}px` : '';
    if (document.activeElement === box) scrollTo(0, 0);
  });
}
