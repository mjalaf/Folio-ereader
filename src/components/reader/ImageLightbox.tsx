import { useEffect, useState } from 'react';
import { Download, RotateCcw, X, ZoomIn, ZoomOut } from 'lucide-react';
import type { LightboxImageState } from '../../types/epub';

interface ImageLightboxProps {
  image: LightboxImageState | null;
  onClose: () => void;
}

export function ImageLightbox({ image, onClose }: ImageLightboxProps) {
  const [scale, setScale] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const [dragOrigin, setDragOrigin] = useState({ x: 0, y: 0 });

  useEffect(() => {
    setScale(1);
    setOffset({ x: 0, y: 0 });
  }, [image]);

  useEffect(() => {
    if (!image) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      else if (e.key === '+' || e.key === '=') {
        setScale((s) => Math.min(4, +(s + 0.25).toFixed(2)));
      } else if (e.key === '-') {
        setScale((s) => Math.max(0.5, +(s - 0.25).toFixed(2)));
      } else if (e.key === '0') {
        setScale(1);
        setOffset({ x: 0, y: 0 });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [image, onClose]);

  if (!image) return null;

  const handleDownload = () => {
    const a = document.createElement('a');
    a.href = image.src;
    a.download = 'ilustracion-folio.png';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Visor de imagen"
      onClick={onClose}
      onWheel={(e) => {
        e.preventDefault();
        const delta = e.deltaY < 0 ? 0.15 : -0.15;
        setScale((s) => Math.max(0.5, Math.min(4, +(s + delta).toFixed(2))));
      }}
      className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-black/88 p-4 text-white backdrop-blur-md"
    >
      {/* Barra superior */}
      <div
        onClick={(e) => e.stopPropagation()}
        className="mb-3 flex items-center gap-1.5 rounded-full border border-white/15 bg-black/55 px-3 py-1.5 backdrop-blur-md"
      >
        <button
          type="button"
          onClick={() => setScale((s) => Math.max(0.5, +(s - 0.25).toFixed(2)))}
          title="Alejar"
          aria-label="Alejar"
          className="rounded-full p-1.5 hover:bg-white/15"
        >
          <ZoomOut className="h-4 w-4" />
        </button>

        <span className="min-w-12 text-center text-xs font-semibold tabular-nums">
          {Math.round(scale * 100)}%
        </span>

        <button
          type="button"
          onClick={() => setScale((s) => Math.min(4, +(s + 0.25).toFixed(2)))}
          title="Acercar"
          aria-label="Acercar"
          className="rounded-full p-1.5 hover:bg-white/15"
        >
          <ZoomIn className="h-4 w-4" />
        </button>

        <button
          type="button"
          onClick={() => {
            setScale(1);
            setOffset({ x: 0, y: 0 });
          }}
          title="Restablecer zoom"
          aria-label="Restablecer zoom"
          className="rounded-full p-1.5 hover:bg-white/15"
        >
          <RotateCcw className="h-4 w-4" />
        </button>

        <button
          type="button"
          onClick={handleDownload}
          title="Descargar imagen"
          aria-label="Descargar imagen"
          className="rounded-full p-1.5 hover:bg-white/15"
        >
          <Download className="h-4 w-4" />
        </button>

        <div className="mx-0.5 h-4 w-px bg-white/20" />

        <button
          type="button"
          onClick={onClose}
          title="Cerrar (Esc)"
          aria-label="Cerrar visor"
          className="rounded-full p-1.5 hover:bg-white/15"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Lienzo */}
      <div
        onClick={(e) => e.stopPropagation()}
        onPointerDown={(e) => {
          setDragging(true);
          setDragOrigin({ x: e.clientX - offset.x, y: e.clientY - offset.y });
        }}
        onPointerMove={(e) => {
          if (!dragging) return;
          setOffset({
            x: e.clientX - dragOrigin.x,
            y: e.clientY - dragOrigin.y,
          });
        }}
        onPointerUp={() => setDragging(false)}
        onPointerCancel={() => setDragging(false)}
        className="flex max-h-[80vh] max-w-[92vw] flex-1 cursor-grab items-center justify-center overflow-hidden active:cursor-grabbing"
      >
        <img
          src={image.src}
          alt={image.alt}
          draggable={false}
          className="max-h-[78vh] max-w-[90vw] rounded-lg object-contain shadow-2xl transition-transform duration-75"
          style={{
            transform: `translate(${offset.x}px, ${offset.y}px) scale(${scale})`,
          }}
        />
      </div>

      {(image.caption || image.alt) && (
        <p className="mt-3 max-w-xl text-center text-xs text-white/80">
          {image.caption || image.alt}
        </p>
      )}
    </div>
  );
}
