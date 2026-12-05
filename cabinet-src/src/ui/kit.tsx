import type { ButtonHTMLAttributes, ComponentChildren, CSSProperties } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { signedUrl } from '../lib/backend';
import { Icon, type IconName } from './icons';

/** The small pieces every screen is built from. */

type ButtonKind = 'clay' | 'chalk' | 'glass' | 'danger' | 'plain' | 'plain-danger';

const KIND_CLASS: Record<ButtonKind, string> = {
  clay: 'btn--clay',
  chalk: 'btn--chalk',
  glass: 'btn--glass',
  danger: 'btn--glass btn--danger',
  plain: 'btn--plain',
  'plain-danger': 'btn--plain btn--danger',
};

export interface ButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'size' | 'icon'> {
  kind?: ButtonKind;
  size?: 'sm' | 'md' | 'lg';
  block?: boolean;
  busy?: boolean;
  icon?: IconName;
  type?: 'button' | 'submit';
  disabled?: boolean;
}

export function Button({ kind = 'clay', size = 'lg', block, busy, icon, children, class: extra, disabled, type = 'button', ...rest }: ButtonProps) {
  const classes = ['btn', KIND_CLASS[kind], size !== 'lg' && `btn--${size}`, block && 'btn--block', busy && 'is-busy', extra]
    .filter(Boolean)
    .join(' ');
  return (
    <button type={type} class={classes} disabled={disabled || busy} aria-busy={busy || undefined} {...rest}>
      {icon && <Icon name={icon} />}
      {children !== undefined && <span>{children}</span>}
      {busy && <span class="spinner" aria-hidden="true" />}
    </button>
  );
}

export function IconButton({ icon, label, bare, small, ...rest }: { icon: IconName; label: string; bare?: boolean; small?: boolean } & Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'icon' | 'label'>) {
  return (
    <button type="button" class={`icon-btn${bare ? ' icon-btn--bare' : ''}${small ? ' icon-btn--sm' : ''}`} aria-label={label} title={label} {...rest}>
      <Icon name={icon} />
    </button>
  );
}

export function Spinner({ large, label = 'Загрузка' }: { large?: boolean; label?: string }) {
  return <span class={`spinner${large ? ' spinner--lg' : ''}`} role="status" aria-label={label} />;
}

export function Toggle({ checked, onChange, label, disabled }: { checked: boolean; onChange: (on: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <span class="toggle">
      <input
        type="checkbox"
        role="switch"
        checked={checked}
        disabled={disabled}
        aria-label={label}
        onChange={(event) => onChange((event.currentTarget as HTMLInputElement).checked)}
      />
      <span aria-hidden="true" />
    </span>
  );
}

export function Segmented<T extends string | number>({ value, options, onChange, label }: { value: T; options: { value: T; label: string }[]; onChange: (value: T) => void; label: string }) {
  const index = Math.max(0, options.findIndex((o) => o.value === value));
  return (
    <div class="segmented" role="group" aria-label={label} style={{ '--i': index, '--n': options.length } as Record<string, number>}>
      {/* One thumb that slides to the choice, as iOS's control: the labels stay, the light moves. */}
      <span class="segmented__thumb" aria-hidden="true" />
      {options.map((option) => (
        <button key={String(option.value)} type="button" aria-pressed={option.value === value} onClick={() => onChange(option.value)}>
          {option.label}
        </button>
      ))}
    </div>
  );
}

/**
 * Text whose digits roll when it changes, as a price or a count on an airport board: each changed digit slides in
 * from below when the number grows and from above when it falls; the unchanged ones stay still.
 */
export function RollingNumber({ value, text, class: extra }: { value: number; text: string; class?: string }) {
  const last = useRef(value);
  const down = value < last.current;
  useEffect(() => {
    last.current = value;
  }, [value]);
  const chars = [...text];
  return (
    <span class={`rolling${down ? ' is-down' : ''}${extra ? ` ${extra}` : ''}`} aria-label={text}>
      {chars.map((c, i) =>
        /\d/.test(c) ? (
          <span key={`${chars.length - i}`} class="digit" aria-hidden="true">
            <span key={c} class="digit__in" style={{ '--d': chars.length - i } as Record<string, number>}>
              {c}
            </span>
          </span>
        ) : (
          <span key={`${chars.length - i}`} aria-hidden="true">
            {c}
          </span>
        ),
      )}
    </span>
  );
}

/** A row of a grouped list: a title, an optional line under it, a value or control at the end. */
export function Row({
  title,
  sub,
  value,
  icon,
  end,
  onClick,
  href,
  chevron,
  danger,
  inset,
  external,
}: {
  title: ComponentChildren;
  sub?: ComponentChildren;
  value?: ComponentChildren;
  icon?: IconName;
  end?: ComponentChildren;
  onClick?: () => void;
  href?: string;
  chevron?: boolean;
  danger?: boolean;
  inset?: boolean;
  external?: boolean;
}) {
  const body = (
    <>
      {icon && (
        <span class="row__icon">
          <Icon name={icon} />
        </span>
      )}
      <span class="row__main">
        <span class="row__title">{title}</span>
        {sub && <span class="row__sub">{sub}</span>}
      </span>
      {value !== undefined && <span class="row__value">{value}</span>}
      {end}
      {chevron && <Icon name={external ? 'external' : 'chevronRight'} class="row__chevron" />}
    </>
  );
  const cls = `row${inset ? ' row--inset' : ''}${danger ? ' row--danger' : ''}`;
  if (href) {
    return (
      <a class={cls} href={href} target={external ? '_blank' : undefined} rel={external ? 'noopener' : undefined}>
        {body}
      </a>
    );
  }
  if (onClick) {
    return (
      <button type="button" class={cls} onClick={onClick}>
        {body}
      </button>
    );
  }
  return <div class={cls}>{body}</div>;
}

export function Skeleton({ width, height = 14, radius, style }: { width?: string | number; height?: number; radius?: number; style?: CSSProperties }) {
  // A span, block by its class: it may stand where only phrasing content is allowed (a line of text, a heading).
  return <span class="sk" aria-hidden="true" style={{ width: width ?? '100%', height: `${height}px`, borderRadius: radius ? `${radius}px` : undefined, ...style }} />;
}

export function EmptyState({ icon, title, text, action }: { icon: IconName; title: string; text?: string; action?: ComponentChildren }) {
  return (
    <div class="state">
      <Icon name={icon} />
      <h2>{title}</h2>
      {text && <p>{text}</p>}
      {action}
    </div>
  );
}

export function ErrorState({ text, onRetry, extra }: { text: string; onRetry: () => void; extra?: ComponentChildren }) {
  return (
    <div class="state" role="alert">
      <Icon name="alert" />
      <h2>Не удалось загрузить</h2>
      <p>{text}</p>
      <Button kind="glass" size="md" icon="refresh" onClick={onRetry}>
        Повторить
      </Button>
      {extra}
    </div>
  );
}

/** Initials on clay, or the person's photo from the club's storage once it loads. */
export function Avatar({ name, path, size = 40 }: { name: string; path?: string | null; size?: number }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    setUrl(null);
    if (path) signedUrl(path).then((u) => live && setUrl(u)).catch(() => undefined);
    return () => {
      live = false;
    };
  }, [path]);
  const initials =
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase())
      .join('') || '?';
  return (
    <span class="avatar" style={{ width: `${size}px`, height: `${size}px`, fontSize: `${Math.round(size * 0.38)}px` }} aria-hidden="true">
      {url ? <img src={url} alt="" loading="lazy" decoding="async" /> : initials}
    </span>
  );
}

/** Copies text and says so. */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.append(area);
    area.select();
    const ok = document.execCommand('copy');
    area.remove();
    return ok;
  }
}
