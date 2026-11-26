import { getCoverPaletteForTitle } from '../../lib/formatters';

interface BookCoverFallbackProps {
  title: string;
  author: string;
}

export function BookCoverFallback({ title, author }: BookCoverFallbackProps) {
  const palette = getCoverPaletteForTitle(`${title}::${author}`);

  return (
    <div
      className="relative flex h-full w-full flex-col justify-between overflow-hidden p-4 select-none"
      style={{ backgroundColor: palette.bg, color: palette.text }}
    >
      {/* Pliegue sutil de lomo editorial */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 left-0 w-3 bg-gradient-to-r from-black/35 via-black/10 to-transparent"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-3 rounded border opacity-25"
        style={{ borderColor: palette.accent }}
      />

      <div className="relative z-10 flex items-center gap-2 pt-1 pl-1">
        <span
          className="h-0.5 w-6 rounded-full opacity-80"
          style={{ backgroundColor: palette.accent }}
        />
        <span className="text-[9px] font-medium tracking-[0.2em] uppercase opacity-65">
          EPUB
        </span>
      </div>

      <div className="relative z-10 my-auto px-1">
        <h3
          className="line-clamp-4 font-serif text-base leading-snug font-semibold tracking-tight sm:text-lg"
          style={{ fontFamily: '"Literata", Georgia, serif' }}
        >
          {title}
        </h3>
      </div>

      <div className="relative z-10 border-t border-white/10 pt-2 pl-1">
        <p className="line-clamp-2 text-[11px] font-medium opacity-75">
          {author}
        </p>
      </div>
    </div>
  );
}
