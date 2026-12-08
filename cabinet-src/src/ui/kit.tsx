import type { ButtonHTMLAttributes, ComponentChildren, CSSProperties, Ref } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { CODE_LENGTH } from '../lib/auth';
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
        // The switch shows the setting, not the last tap: the box goes back at once, and the setting moves it when it
        // changes. A change asked about first and called off («Отмена») left the switch off with the setting still on.
        onChange={(event) => {
          const box = event.currentTarget as HTMLInputElement;
          const next = box.checked;
          box.checked = checked;
          onChange(next);
        }}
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

/**
 * A skeleton bar in a box as tall as the line of text it stands for (`line`): the card keeps the height it will have
 * with the text in it, and nothing moves when the text comes.
 */
export function SkeletonLine({ line, width, height = 14 }: { line: number; width?: string | number; height?: number }) {
  return (
    <span class="sk-line" style={{ height: `${line}px` }}>
      <Skeleton width={width} height={height} />
    </span>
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

/**
 * The six digits of a code, as the app's code field: digits only (a pasted code keeps its digits, whatever stands
 * between them), the browser's offer of the code from a message, and the code sent on its own with the sixth digit.
 */
export function CodeInput({
  id,
  value,
  onInput,
  onComplete,
  invalid,
  disabled,
  inputRef,
  label = 'Код',
  placeholder = 'Код',
}: {
  id: string;
  value: string;
  onInput: (value: string) => void;
  onComplete?: (code: string) => void;
  invalid?: boolean;
  disabled?: boolean;
  inputRef?: Ref<HTMLInputElement>;
  /** What a screen reader says; the field itself shows the short placeholder. */
  label?: string;
  placeholder?: string;
}) {
  return (
    <>
      <label class="sr-only" for={id}>
        {label}
      </label>
      <input
        ref={inputRef}
        id={id}
        class="auth__code"
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern="[0-9]*"
        placeholder={placeholder}
        value={value}
        disabled={disabled}
        aria-invalid={invalid || undefined}
        onInput={(e) => {
          const field = e.currentTarget as HTMLInputElement;
          const code = field.value.replace(/\D/g, '').slice(0, CODE_LENGTH);
          field.value = code;
          onInput(code);
          if (code.length === CODE_LENGTH) onComplete?.(code);
        }}
      />
    </>
  );
}
