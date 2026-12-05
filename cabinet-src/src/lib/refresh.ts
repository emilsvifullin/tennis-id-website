/**
 * Pulling the page down fetches what is on the screen again, as the app's lists do. Each part of the cabinet that
 * holds data says here how it catches up; a pull waits for all of them.
 */

const sources = new Set<() => Promise<unknown>>();

/** Adds a way to catch up while the screen that needs it is shown; the returned function takes it away. */
export function onRefresh(run: () => Promise<unknown>): () => void {
  sources.add(run);
  return () => sources.delete(run);
}

export async function refreshAll(): Promise<void> {
  await Promise.all([...sources].map((run) => run().catch(() => undefined)));
}

/** Installed on the home screen: no browser around the page, so its edge and its top belong to the cabinet. */
export function standalone(): boolean {
  return window.matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;
}
