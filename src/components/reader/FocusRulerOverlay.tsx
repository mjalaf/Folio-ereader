import { useEffect, useState } from 'react';
import type { ReaderTheme } from '../../types/epub';

interface FocusRulerOverlayProps {
  enabled: boolean;
  theme: ReaderTheme;
  bandHeight?: number;
}

export function FocusRulerOverlay({
  enabled,
  theme,
  bandHeight = 76,
}: FocusRulerOverlayProps) {
  const [centerY, setCenterY] = useState<number>(() =>
    typeof window !== 'undefined' ? Math.round(window.innerHeight * 0.44) : 340,
  );

  useEffect(() => {
    if (!enabled) return;

    const handleMove = (e: PointerEvent) => {
      if (e.pointerType === 'mouse') {
        setCenterY(e.clientY);
      }
    };

    const handleKey = (e: KeyboardEvent) => {
      if (e.altKey && e.key === 'ArrowDown') {
        e.preventDefault();
        setCenterY((y) => Math.min(window.innerHeight - 80, y + 28));
      } else if (e.altKey && e.key === 'ArrowUp') {
        e.preventDefault();
        setCenterY((y) => Math.max(72, y - 28));
      }
    };

    window.addEventListener('pointermove', handleMove, { passive: true });
    window.addEventListener('keydown', handleKey);
    return () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('keydown', handleKey);
    };
  }, [enabled]);

  if (!enabled) return null;

  const isDark = theme === 'dark' || theme === 'night';
  const dimColor = isDark ? 'rgba(0, 0, 0, 0.54)' : 'rgba(28, 25, 23, 0.24)';
  const bandTop = Math.max(0, centerY - bandHeight / 2);
  const bandBottom = bandTop + bandHeight;

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-20 transition-opacity duration-150"
    >
      {/* Sombra superior */}
      <div
        className="absolute inset-x-0 top-0"
        style={{
          height: `${bandTop}px`,
          backgroundColor: dimColor,
        }}
      />

      {/* Franja de enfoque */}
      <div
        className="absolute inset-x-0 border-y border-amber-500/35"
        style={{
          top: `${bandTop}px`,
          height: `${bandHeight}px`,
        }}
      />

      {/* Sombra inferior */}
      <div
        className="absolute inset-x-0 bottom-0"
        style={{
          top: `${bandBottom}px`,
          backgroundColor: dimColor,
        }}
      />
    </div>
  );
}
