import { useEffect, useState } from 'preact/hooks';

/** The current time, refreshed every `every` milliseconds on the boundary of the unit (each second, each minute). */
export function useNow(every = 60000): number {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    let timer = 0;
    const tick = () => {
      setNow(Date.now());
      timer = window.setTimeout(tick, every - (Date.now() % every) + 5);
    };
    timer = window.setTimeout(tick, every - (Date.now() % every) + 5);
    // A tab coming back after a sleep is behind: it catches up at once.
    const onVisible = () => document.visibilityState === 'visible' && setNow(Date.now());
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [every]);
  return now;
}

/** Sets the browser tab's title for a screen. */
export function useTitle(title: string): void {
  useEffect(() => {
    document.title = `${title} — Tennis ID`;
  }, [title]);
}

/** Whether the screen is wide enough for the desktop layout. */
export function useWide(query = '(min-width: 900px)'): boolean {
  const [wide, setWide] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const list = window.matchMedia(query);
    const update = () => setWide(list.matches);
    list.addEventListener('change', update);
    return () => list.removeEventListener('change', update);
  }, [query]);
  return wide;
}
