import { useRef, useState } from 'react';
import { createPortal } from 'react-dom';

interface FieldHelpProps {
  html: string;
  label?: string;
}

/**
 * Compact ? control with rich-HTML hover/focus tooltip.
 * The tip renders in a body portal with fixed coordinates so scrolling sheet bodies cannot clip it.
 */
export function FieldHelp({ html, label = 'Help' }: FieldHelpProps) {
  const btnRef = useRef<HTMLButtonElement>(null);
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);

  if (!html) return null;

  const show = () => {
    const rect = btnRef.current?.getBoundingClientRect();
    if (!rect) return;
    // Keep the 16rem-wide tip inside the viewport horizontally.
    const half = Math.min(128, window.innerWidth / 2 - 8);
    const x = Math.min(
      Math.max(rect.left + rect.width / 2, half + 8),
      window.innerWidth - half - 8
    );
    setPos({ x, y: rect.top });
  };
  const hide = () => setPos(null);

  return (
    <span className="field-help" onMouseEnter={show} onMouseLeave={hide}>
      <button
        ref={btnRef}
        type="button"
        className="field-help__btn"
        aria-label={label}
        onFocus={show}
        onBlur={hide}
      >
        ?
      </button>
      {pos &&
        createPortal(
          <span
            className="field-help__tip"
            role="tooltip"
            style={{ left: pos.x, top: pos.y }}
            dangerouslySetInnerHTML={{ __html: html }}
          />,
          document.body
        )}
    </span>
  );
}
