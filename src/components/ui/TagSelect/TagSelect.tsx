import {
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
} from 'react';
import { createPortal } from 'react-dom';
import { IconChevronDown, IconX } from '../icons';
import styles from './TagSelect.module.scss';

// Long model catalogs render only the first matches; typing narrows the list.
const MAX_VISIBLE_OPTIONS = 100;

interface TagSelectProps {
  value: string[];
  onChange: (next: string[]) => void;
  options: string[];
  placeholder?: string;
  /** Accept typed values that are not in `options` (Enter or comma). */
  allowCustom?: boolean;
  disabled?: boolean;
  id?: string;
  ariaLabel?: string;
}

/** Multi-value picker: selected values show as chips inside the field, options in a searchable dropdown. */
export function TagSelect({
  value,
  onChange,
  options,
  placeholder,
  allowCustom = true,
  disabled = false,
  id,
  ariaLabel,
}: TagSelectProps) {
  const listboxId = useId();
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [highlighted, setHighlighted] = useState(0);
  const [dropdownStyle, setDropdownStyle] = useState<CSSProperties | null>(null);
  const fieldRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);

  const selected = useMemo(() => new Set(value), [value]);
  const trimmed = query.trim();
  const matches = useMemo(() => {
    const q = trimmed.toLowerCase();
    return options.filter((opt) => !selected.has(opt) && (!q || opt.toLowerCase().includes(q)));
  }, [options, selected, trimmed]);
  const visible = matches.slice(0, MAX_VISIBLE_OPTIONS);
  const canAddCustom =
    allowCustom && trimmed !== '' && !selected.has(trimmed) && !options.includes(trimmed);
  // The custom entry sits first so Enter on fresh text adds exactly what was typed.
  const items = canAddCustom ? [trimmed, ...visible] : visible;
  const showDropdown = open && !disabled && items.length > 0;

  useEffect(() => {
    const onDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (fieldRef.current?.contains(target) || dropdownRef.current?.contains(target)) return;
      setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, []);

  useLayoutEffect(() => {
    if (!showDropdown) return;
    const place = () => {
      const rect = fieldRef.current?.getBoundingClientRect();
      if (!rect) return;
      const below = window.innerHeight - rect.bottom - 12;
      const up = below < 220 && rect.top > below;
      setDropdownStyle({
        position: 'fixed',
        left: rect.left,
        width: rect.width,
        maxHeight: Math.max(0, Math.min(260, up ? rect.top - 12 : below)),
        ...(up ? { bottom: window.innerHeight - rect.top + 4 } : { top: rect.bottom + 4 }),
      });
    };
    place();
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [showDropdown, value.length]);

  const add = (next: string) => {
    const v = next.trim();
    if (!v || selected.has(v)) return;
    onChange([...value, v]);
    setQuery('');
    setHighlighted(0);
  };

  const remove = (v: string) => onChange(value.filter((item) => item !== v));

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setOpen(true);
      setHighlighted((i) => Math.min(i + 1, items.length - 1));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setHighlighted((i) => Math.max(i - 1, 0));
    } else if (event.key === 'Enter' || (event.key === ',' && allowCustom)) {
      event.preventDefault();
      const pick = showDropdown ? items[highlighted] : undefined;
      if (pick) add(pick);
      else if (allowCustom) add(trimmed);
    } else if (event.key === 'Backspace' && query === '' && value.length > 0) {
      remove(value[value.length - 1]);
    } else if (event.key === 'Escape') {
      setOpen(false);
    }
  };

  return (
    <div
      ref={fieldRef}
      className={styles.field}
      data-open={showDropdown || undefined}
      data-disabled={disabled || undefined}
      onMouseDown={(event) => {
        if (event.target === inputRef.current) return;
        event.preventDefault();
        inputRef.current?.focus();
        setOpen(true);
      }}
    >
      {value.map((v) => (
        <span key={v} className={styles.tag}>
          <span className={styles.tagText} title={v}>
            {v}
          </span>
          <button
            type="button"
            className={styles.tagRemove}
            aria-label={`remove ${v}`}
            disabled={disabled}
            onMouseDown={(event) => event.stopPropagation()}
            onClick={() => remove(v)}
          >
            <IconX size={12} />
          </button>
        </span>
      ))}
      <input
        ref={inputRef}
        id={id}
        className={styles.input}
        value={query}
        placeholder={value.length === 0 ? placeholder : undefined}
        disabled={disabled}
        autoComplete="off"
        role="combobox"
        aria-label={ariaLabel}
        aria-expanded={showDropdown}
        aria-controls={listboxId}
        onFocus={() => setOpen(true)}
        onChange={(event) => {
          setQuery(event.target.value);
          setOpen(true);
          setHighlighted(0);
        }}
        onKeyDown={onKeyDown}
      />
      <IconChevronDown size={14} className={styles.chevron} aria-hidden="true" />

      {showDropdown &&
        dropdownStyle &&
        createPortal(
          <div
            ref={dropdownRef}
            id={listboxId}
            role="listbox"
            className={styles.dropdown}
            style={dropdownStyle}
          >
            {items.map((opt, index) => (
              <div
                key={`${index}:${opt}`}
                role="option"
                aria-selected={index === highlighted}
                className={styles.option}
                data-active={index === highlighted || undefined}
                onMouseEnter={() => setHighlighted(index)}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => add(opt)}
              >
                {canAddCustom && index === 0 ? (
                  <>
                    <span className={styles.optionAdd}>+</span>
                    <span className={styles.optionText}>{opt}</span>
                  </>
                ) : (
                  <span className={styles.optionText}>{opt}</span>
                )}
              </div>
            ))}
            {matches.length > MAX_VISIBLE_OPTIONS && (
              <div className={styles.more}>+{matches.length - MAX_VISIBLE_OPTIONS}</div>
            )}
          </div>,
          document.body
        )}
    </div>
  );
}
