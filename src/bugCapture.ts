/** Capture uniquement la fenêtre visible du site, sans accès au bureau ni aux autres onglets. */
export async function captureBugView(): Promise<string> {
  const width = window.innerWidth;
  const height = window.innerHeight;
  const scrollX = window.scrollX;
  const scrollY = window.scrollY;
  const { default: render } = await import('html2canvas-pro');
  const canvas = await render(document.documentElement, {
    width, height, windowWidth: width, windowHeight: height, scrollX, scrollY,
    x: scrollX, y: scrollY,
    scale: Math.min(window.devicePixelRatio || 1, 1800 / Math.max(width, height)),
    useCORS: true, imageTimeout: 4000, logging: false,
    ignoreElements: el => el.matches('.modal-backdrop, .user-dropdown, .avatar, input[type=password], input[type=email], iframe, [data-private]'),
  });
  try {
    for (const quality of [0.85, 0.65, 0.45]) {
      const url = canvas.toDataURL('image/jpeg', quality);
      if (url.startsWith('data:image/jpeg;base64,') && url.length <= 1_400_000) return url;
    }
    throw new Error('Capture indisponible');
  } finally {
    canvas.width = canvas.height = 0;
  }
}
