const BIONIC_WRAP_ATTR = 'data-folio-bionic-wrap';
const SKIP_TAGS = new Set([
  'SCRIPT',
  'STYLE',
  'CODE',
  'PRE',
  'SVG',
  'TEXTAREA',
  'NOSCRIPT',
]);

const WORD_REGEX = /([\p{L}\p{M}]+)/gu;

function getFixationLength(wordLength: number): number {
  if (wordLength <= 1) return 1;
  if (wordLength <= 3) return 1;
  return Math.min(5, Math.ceil(wordLength * 0.42));
}

function shouldSkipTextNode(node: Node): boolean {
  let parent = node.parentElement;
  while (parent) {
    if (
      SKIP_TAGS.has(parent.tagName.toUpperCase()) ||
      parent.hasAttribute(BIONIC_WRAP_ATTR)
    ) {
      return true;
    }
    parent = parent.parentElement;
  }
  return false;
}

export function applyBionicReading(doc: Document): void {
  const root = doc.body ?? doc.documentElement;
  if (!root) return;

  const walker = doc.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const textNodes: Text[] = [];
  let current = walker.nextNode();
  while (current) {
    if (
      current.nodeType === Node.TEXT_NODE &&
      current.textContent &&
      /\p{L}/u.test(current.textContent) &&
      !shouldSkipTextNode(current)
    ) {
      textNodes.push(current as Text);
    }
    current = walker.nextNode();
  }

  for (const textNode of textNodes) {
    const raw = textNode.textContent ?? '';
    WORD_REGEX.lastIndex = 0;

    let match: RegExpExecArray | null;
    let cursor = 0;
    const wrapper = doc.createElement('span');
    wrapper.setAttribute(BIONIC_WRAP_ATTR, 'true');

    let matchedAny = false;
    while ((match = WORD_REGEX.exec(raw)) !== null) {
      matchedAny = true;
      if (match.index > cursor) {
        wrapper.appendChild(doc.createTextNode(raw.slice(cursor, match.index)));
      }

      const word = match[0];
      const chars = Array.from(word);
      const boldCount = getFixationLength(chars.length);
      const prefix = chars.slice(0, boldCount).join('');
      const suffix = chars.slice(boldCount).join('');

      const bold = doc.createElement('b');
      bold.className = 'folio-bionic';
      bold.textContent = prefix;
      wrapper.appendChild(bold);

      if (suffix) {
        wrapper.appendChild(doc.createTextNode(suffix));
      }

      cursor = match.index + word.length;
    }

    if (!matchedAny) continue;

    if (cursor < raw.length) {
      wrapper.appendChild(doc.createTextNode(raw.slice(cursor)));
    }

    textNode.parentNode?.replaceChild(wrapper, textNode);
  }
}

export function removeBionicReading(doc: Document): void {
  const root = doc.body ?? doc.documentElement;
  if (!root) return;

  const wrappers = Array.from(
    root.querySelectorAll(`[${BIONIC_WRAP_ATTR}="true"]`),
  );
  if (wrappers.length === 0) return;

  const affectedParents = new Set<Node>();
  for (const wrapper of wrappers) {
    const parent = wrapper.parentNode;
    if (!parent) continue;
    affectedParents.add(parent);
    const plainText = doc.createTextNode(wrapper.textContent ?? '');
    parent.replaceChild(plainText, wrapper);
  }

  for (const parent of affectedParents) {
    try {
      parent.normalize();
    } catch {
      // Ignorar si el nodo padre fue removido
    }
  }
}
