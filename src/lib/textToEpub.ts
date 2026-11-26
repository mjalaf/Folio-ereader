import JSZip from 'jszip';

interface ConvertedChapter {
  id: string;
  href: string;
  title: string;
  bodyHtml: string;
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function formatInlineMarkdown(raw: string): string {
  let out = escapeXml(raw);
  out = out.replace(/`([^`]+)`/g, '<code>$1</code>');
  out = out.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  out = out.replace(/__([^_]+)__/g, '<strong>$1</strong>');
  out = out.replace(/\*([^*]+)\*/g, '<em>$1</em>');
  out = out.replace(/_([^_]+)_/g, '<em>$1</em>');
  out = out.replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="$2">$1</a>');
  return out;
}

function markdownToXhtmlBody(mdSection: string): string {
  const lines = mdSection.replace(/\r\n/g, '\n').split('\n');
  const html: string[] = [];
  let inCodeBlock = false;
  let codeLines: string[] = [];
  let inUl = false;
  let inOl = false;
  let paragraphLines: string[] = [];

  const flushParagraph = () => {
    if (paragraphLines.length > 0) {
      html.push(`<p>${formatInlineMarkdown(paragraphLines.join(' '))}</p>`);
      paragraphLines = [];
    }
  };

  const closeLists = () => {
    if (inUl) {
      html.push('</ul>');
      inUl = false;
    }
    if (inOl) {
      html.push('</ol>');
      inOl = false;
    }
  };

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();

    if (trimmed.startsWith('```')) {
      flushParagraph();
      closeLists();
      if (inCodeBlock) {
        html.push(`<pre><code>${escapeXml(codeLines.join('\n'))}</code></pre>`);
        codeLines = [];
        inCodeBlock = false;
      } else {
        inCodeBlock = true;
      }
      continue;
    }

    if (inCodeBlock) {
      codeLines.push(rawLine);
      continue;
    }

    if (!trimmed) {
      flushParagraph();
      closeLists();
      continue;
    }

    const headingMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
    if (headingMatch) {
      flushParagraph();
      closeLists();
      const level = Math.min(4, headingMatch[1].length);
      html.push(`<h${level}>${formatInlineMarkdown(headingMatch[2])}</h${level}>`);
      continue;
    }

    if (/^(-{3,}|\*{3,})$/.test(trimmed)) {
      flushParagraph();
      closeLists();
      html.push('<hr/>');
      continue;
    }

    if (trimmed.startsWith('>')) {
      flushParagraph();
      closeLists();
      const quoteText = trimmed.replace(/^>\s?/, '');
      html.push(`<blockquote><p>${formatInlineMarkdown(quoteText)}</p></blockquote>`);
      continue;
    }

    const ulMatch = trimmed.match(/^[-*+]\s+(.+)$/);
    if (ulMatch) {
      flushParagraph();
      if (inOl) {
        html.push('</ol>');
        inOl = false;
      }
      if (!inUl) {
        html.push('<ul>');
        inUl = true;
      }
      html.push(`<li>${formatInlineMarkdown(ulMatch[1])}</li>`);
      continue;
    }

    const olMatch = trimmed.match(/^\d+\.\s+(.+)$/);
    if (olMatch) {
      flushParagraph();
      if (inUl) {
        html.push('</ul>');
        inUl = false;
      }
      if (!inOl) {
        html.push('<ol>');
        inOl = true;
      }
      html.push(`<li>${formatInlineMarkdown(olMatch[1])}</li>`);
      continue;
    }

    closeLists();
    paragraphLines.push(trimmed);
  }

  flushParagraph();
  closeLists();
  if (inCodeBlock && codeLines.length > 0) {
    html.push(`<pre><code>${escapeXml(codeLines.join('\n'))}</code></pre>`);
  }

  return html.join('\n') || '<p></p>';
}

function splitMarkdownChapters(
  rawText: string,
  fallbackTitle: string,
): ConvertedChapter[] {
  const normalized = rawText.replace(/\r\n/g, '\n');
  const lines = normalized.split('\n');
  const sections: Array<{ title: string; content: string }> = [];
  let currentTitle = fallbackTitle;
  let buffer: string[] = [];

  for (const line of lines) {
    const hMatch = line.match(/^(#{1,2})\s+(.+)$/);
    if (hMatch) {
      if (buffer.join('\n').trim()) {
        sections.push({ title: currentTitle, content: buffer.join('\n') });
      }
      currentTitle = hMatch[2].trim();
      buffer = [line];
    } else {
      buffer.push(line);
    }
  }

  if (buffer.join('\n').trim() || sections.length === 0) {
    sections.push({ title: currentTitle, content: buffer.join('\n') });
  }

  return sections.map((sec, idx) => ({
    id: `ch${String(idx + 1).padStart(3, '0')}`,
    href: `ch${String(idx + 1).padStart(3, '0')}.xhtml`,
    title: sec.title || `Sección ${idx + 1}`,
    bodyHtml: markdownToXhtmlBody(sec.content),
  }));
}

function splitPlainTextChapters(
  rawText: string,
  fallbackTitle: string,
): ConvertedChapter[] {
  const normalized = rawText.replace(/\r\n/g, '\n').trim();
  if (!normalized) {
    return [
      {
        id: 'ch001',
        href: 'ch001.xhtml',
        title: fallbackTitle,
        bodyHtml: '<p>(Documento vacío)</p>',
      },
    ];
  }

  const paragraphs = normalized.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
  const headingRegex = /^(cap[ií]tulo|chapter|parte|part|secci[oó]n)\s+[ivxlcdm0-9]+/i;
  const hasExplicitChapters = paragraphs.some((p) => p.length < 110 && headingRegex.test(p));

  const sections: Array<{ title: string; paragraphs: string[] }> = [];
  let currentTitle = fallbackTitle;
  let currentParagraphs: string[] = [];
  let currentWords = 0;

  for (const para of paragraphs) {
    const words = para.split(/\s+/).length;
    if (hasExplicitChapters && para.length < 110 && headingRegex.test(para)) {
      if (currentParagraphs.length > 0) {
        sections.push({ title: currentTitle, paragraphs: currentParagraphs });
      }
      currentTitle = para.replace(/\n+/g, ' ').trim();
      currentParagraphs = [`<h1>${escapeXml(currentTitle)}</h1>`];
      currentWords = 0;
      continue;
    }

    currentParagraphs.push(
      `<p>${escapeXml(para).replace(/\n/g, '<br/>')}</p>`,
    );
    currentWords += words;

    if (!hasExplicitChapters && currentWords >= 2500) {
      sections.push({
        title:
          sections.length === 0 && currentTitle === fallbackTitle
            ? `${fallbackTitle} (Parte 1)`
            : `Parte ${sections.length + 1}`,
        paragraphs: currentParagraphs,
      });
      currentParagraphs = [];
      currentWords = 0;
    }
  }

  if (currentParagraphs.length > 0 || sections.length === 0) {
    sections.push({
      title:
        sections.length > 0 && !hasExplicitChapters
          ? `Parte ${sections.length + 1}`
          : currentTitle,
      paragraphs: currentParagraphs,
    });
  }

  return sections.map((sec, idx) => ({
    id: `ch${String(idx + 1).padStart(3, '0')}`,
    href: `ch${String(idx + 1).padStart(3, '0')}.xhtml`,
    title: sec.title,
    bodyHtml:
      (idx === 0 && !sec.paragraphs[0]?.startsWith('<h1>')
        ? `<h1>${escapeXml(fallbackTitle)}</h1>\n`
        : '') + sec.paragraphs.join('\n'),
  }));
}

const TEXT_CSS = `
body { line-height: 1.68; margin: 0 auto; padding: 0.5rem 0; }
h1, h2, h3, h4 { font-weight: 600; line-height: 1.25; margin: 1.1em 0 0.6em; }
p { margin: 0 0 1em; }
blockquote { margin: 1.1em 1em; padding-left: 1em; border-left: 2px solid currentColor; font-style: italic; opacity: 0.9; }
pre { padding: 0.85em 1em; border-radius: 6px; overflow-x: auto; background: rgba(128,128,128,0.12); font-size: 0.88em; }
code { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 0.9em; }
ul, ol { margin: 0 0 1em; padding-left: 1.5em; }
hr { border: none; border-top: 1px solid currentColor; opacity: 0.2; margin: 1.5em 0; }
`;

export async function convertTextOrMarkdownToEpub(
  rawText: string,
  fileName: string,
  kind: 'txt' | 'md',
): Promise<{
  name: string;
  buffer: ArrayBuffer;
  wordCount: number;
  title: string;
}> {
  const baseTitle =
    fileName.replace(/\.(txt|md|markdown)$/i, '').trim() || 'Documento';

  const chapters =
    kind === 'md'
      ? splitMarkdownChapters(rawText, baseTitle)
      : splitPlainTextChapters(rawText, baseTitle);

  const title =
    kind === 'md' && chapters[0]?.title ? chapters[0].title : baseTitle;
  const wordCount = rawText.trim()
    ? rawText.trim().split(/\s+/).length
    : 0;

  const zip = new JSZip();
  zip.file('mimetype', 'application/epub+zip', { compression: 'STORE' });
  zip.file(
    'META-INF/container.xml',
    `<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles>
    <rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/>
  </rootfiles>
</container>`,
  );

  zip.file('OEBPS/styles.css', TEXT_CSS);

  zip.file(
    'OEBPS/content.opf',
    `<?xml version="1.0" encoding="utf-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="BookId" xml:lang="es">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:identifier id="BookId">urn:uuid:folio-${Date.now()}</dc:identifier>
    <dc:title>${escapeXml(title)}</dc:title>
    <dc:creator>${kind === 'md' ? 'Documento Markdown' : 'Texto plano'}</dc:creator>
    <dc:language>es</dc:language>
    <meta property="dcterms:modified">${new Date().toISOString().replace(/\.\d+Z$/, 'Z')}</meta>
  </metadata>
  <manifest>
    <item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>
    <item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>
    <item id="css" href="styles.css" media-type="text/css"/>
${chapters
  .map(
    (ch) =>
      `    <item id="${ch.id}" href="${ch.href}" media-type="application/xhtml+xml"/>`,
  )
  .join('\n')}
  </manifest>
  <spine toc="ncx">
${chapters.map((ch) => `    <itemref idref="${ch.id}"/>`).join('\n')}
  </spine>
</package>`,
  );

  zip.file(
    'OEBPS/nav.xhtml',
    `<?xml version="1.0" encoding="utf-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="es" lang="es">
<head><meta charset="utf-8"/><title>Índice</title></head>
<body>
  <nav epub:type="toc" id="toc">
    <h1>Índice</h1>
    <ol>
${chapters
  .map((ch) => `      <li><a href="${ch.href}">${escapeXml(ch.title)}</a></li>`)
  .join('\n')}
    </ol>
  </nav>
</body>
</html>`,
  );

  zip.file(
    'OEBPS/toc.ncx',
    `<?xml version="1.0" encoding="utf-8"?>
<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1">
  <head><meta name="dtb:uid" content="urn:uuid:folio-text"/></head>
  <docTitle><text>${escapeXml(title)}</text></docTitle>
  <navMap>
${chapters
  .map(
    (ch, idx) => `    <navPoint id="nav-${idx + 1}" playOrder="${idx + 1}">
      <navLabel><text>${escapeXml(ch.title)}</text></navLabel>
      <content src="${ch.href}"/>
    </navPoint>`,
  )
  .join('\n')}
  </navMap>
</ncx>`,
  );

  for (const ch of chapters) {
    zip.file(
      `OEBPS/${ch.href}`,
      `<?xml version="1.0" encoding="utf-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xml:lang="es" lang="es">
<head>
  <meta charset="utf-8"/>
  <title>${escapeXml(ch.title)}</title>
  <link rel="stylesheet" type="text/css" href="styles.css"/>
</head>
<body>
${ch.bodyHtml}
</body>
</html>`,
    );
  }

  const buffer = await zip.generateAsync({
    type: 'arraybuffer',
    mimeType: 'application/epub+zip',
  });

  return {
    name: fileName,
    buffer,
    wordCount,
    title,
  };
}
