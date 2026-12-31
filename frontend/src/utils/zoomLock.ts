/**
 * Best-effort 100% zoom lock for the web console:
 * - Blocks Ctrl/Cmd + (+, -, =, 0) keyboard zoom shortcuts
 * - Blocks Ctrl/Cmd + mouse wheel / trackpad pinch zoom
 * - Blocks Safari gesture zoom and multi-touch pinch zoom
 *
 * Note: Browser toolbar/menu zoom controls and OS display scaling cannot be
 * blocked by any web page due to browser security boundaries.
 */
export function installZoomLock(): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;

  const zoomKeys = new Set(['+', '-', '=', '_', '0']);
  const zoomCodes = new Set(['Equal', 'Minus', 'Digit0', 'NumpadAdd', 'NumpadSubtract', 'Numpad0']);

  window.addEventListener(
    'keydown',
    (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && (zoomKeys.has(e.key) || zoomCodes.has(e.code))) {
        e.preventDefault();
      }
    },
    { passive: false },
  );

  window.addEventListener(
    'wheel',
    (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
      }
    },
    { passive: false },
  );

  const preventGesture = (e: Event) => {
    e.preventDefault();
  };
  document.addEventListener('gesturestart', preventGesture, { passive: false });
  document.addEventListener('gesturechange', preventGesture, { passive: false });
  document.addEventListener('gestureend', preventGesture, { passive: false });

  document.addEventListener(
    'touchmove',
    (e: TouchEvent) => {
      if (e.touches.length > 1) {
        e.preventDefault();
      }
    },
    { passive: false },
  );
}
