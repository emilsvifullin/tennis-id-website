import { createPortal } from 'preact/compat';
import { useEffect, useRef, useState } from 'preact/hooks';
import { download } from '../../lib/backend';
import { Icon } from '../icons';
import { toast, useLayer } from '../overlays';
import { RemoteImage } from './ChatView';

/** A chat's photos full screen: one at a time, arrows and a swipe between them, Esc to close, «Сохранить фото». */
export function PhotoViewer({
  photos,
  start,
  onClose,
}: {
  photos: { id: string; path?: string; url?: string; aspect: number }[];
  start: number;
  onClose: () => void;
}) {
  const [index, setIndex] = useState(start);
  const ref = useRef<HTMLDivElement>(null);
  const swipe = useRef<number | null>(null);
  // A drag across the dark around the photo is a swipe to the next one, not a click that closes the viewer.
  const swiped = useRef(false);
  const photo = photos[index];
  const go = (step: number) => setIndex((i) => Math.min(photos.length - 1, Math.max(0, i + step)));
  useLayer(ref, onClose);
  // The arrow pressed at the last photo turns off: the focus stays in the viewer (its arrows keep working), not lost.
  useEffect(() => {
    const active = document.activeElement as HTMLButtonElement | null;
    if (ref.current && (!active || !ref.current.contains(active) || active.disabled)) ref.current.focus({ preventScroll: true });
  }, [index]);

  const save = async () => {
    try {
      let blob: Blob;
      if (photo.path) blob = await download(photo.path);
      else blob = await (await fetch(photo.url as string)).blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `tennis-id-${photo.id.slice(0, 8)}.jpg`;
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch {
      toast('Не удалось сохранить фото. Попробуйте ещё раз.', 'alert');
    }
  };

  return createPortal(
    <div
      class="viewer"
      ref={ref}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-label={`Фото ${index + 1} из ${photos.length}`}
      data-layer
      onKeyDown={(event) => {
        if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
        event.preventDefault();
        go(event.key === 'ArrowRight' ? 1 : -1);
      }}
      onPointerDown={(e) => {
        swipe.current = e.clientX;
        swiped.current = false;
      }}
      onPointerUp={(e) => {
        if (swipe.current === null) return;
        const dx = e.clientX - swipe.current;
        swipe.current = null;
        if (Math.abs(dx) > 50) {
          swiped.current = true;
          go(dx < 0 ? 1 : -1);
        }
      }}
    >
      <div class="viewer__bar">
        <button type="button" class="icon-btn" aria-label="Закрыть" onClick={onClose}>
          <Icon name="close" />
        </button>
        {photos.length > 1 && (
          <span class="viewer__count tabular">
            {index + 1} из {photos.length}
          </span>
        )}
        <button type="button" class="icon-btn" aria-label="Сохранить фото" onClick={() => void save()}>
          <Icon name="download" />
        </button>
      </div>
      <div class="viewer__stage" onClick={(e) => e.target === e.currentTarget && !swiped.current && onClose()}>
        {/* The photo's own proportions from the start: nothing moves when it comes. */}
        <span key={photo.id} class="viewer__photo" style={{ '--aspect': String(photo.aspect || 1) }}>
          <RemoteImage path={photo.path} url={photo.url} alt="Фото" retry />
        </span>
      </div>
      {photos.length > 1 && (
        <>
          <button type="button" class="icon-btn viewer__nav viewer__nav--prev" aria-label="Предыдущее фото" disabled={index === 0} onClick={() => go(-1)}>
            <Icon name="chevronLeft" />
          </button>
          <button type="button" class="icon-btn viewer__nav viewer__nav--next" aria-label="Следующее фото" disabled={index === photos.length - 1} onClick={() => go(1)}>
            <Icon name="chevronRight" />
          </button>
        </>
      )}
    </div>,
    document.body,
  );
}
