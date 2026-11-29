const UNSAFE_CONTAINER_TAGS =
  /<\s*(script|style|iframe|object|embed|svg|form|input|textarea|button|meta|link|base|math|applet|frame|frameset)\b[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi;

const UNSAFE_SINGLE_TAGS =
  /<\s*\/?\s*(script|style|iframe|object|embed|svg|form|input|textarea|button|meta|link|base|math|applet|frame|frameset)\b[^>]*\/?>/gi;

const ALLOWED_HTML_TAGS = new Set<string>([
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'p',
  'div',
  'br',
  'hr',
  'strong',
  'b',
  'em',
  'i',
  'u',
  's',
  'strike',
  'sub',
  'sup',
  'span',
  'font',
  'blockquote',
  'ul',
  'ol',
  'li',
  'table',
  'thead',
  'tbody',
  'tfoot',
  'tr',
  'th',
  'td',
  'img',
  'a',
]);

function decodeBasicNumericEntities(input: string): string {
  return input
    .replace(/&#(\d+);?/g, (_m, dec: string) => {
      const code = Number.parseInt(dec, 10);
      return Number.isFinite(code) && code >= 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
    })
    .replace(/&#x([0-9a-f]+);?/gi, (_m, hex: string) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) && code >= 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
    });
}

function isSafeClientUri(rawValue: string, tag: string, attrName: 'href' | 'src'): boolean {
  const decoded = decodeBasicNumericEntities(rawValue.trim());
  const normalized = decoded.replace(/[\u0000-\u0020]+/g, '').toLowerCase();
  if (!normalized) return false;

  if (
    normalized.startsWith('javascript:') ||
    normalized.startsWith('vbscript:') ||
    normalized.startsWith('data:text/html')
  ) {
    return false;
  }

  if (normalized.startsWith('data:')) {
    return (
      tag === 'img' &&
      attrName === 'src' &&
      /^data:image\/(?:png|jpeg|jpg|webp|gif);base64,[a-z0-9+/=]+$/i.test(normalized)
    );
  }

  if (attrName === 'href') {
    if (normalized.startsWith('#') || normalized.startsWith('/')) return true;
    return normalized.startsWith('https://') || normalized.startsWith('mailto:');
  }

  if (normalized.startsWith('/assets/') || normalized.startsWith('/api/v1/local-storage/')) {
    return true;
  }

  return normalized.startsWith('https://') || normalized.startsWith('http://');
}

function sanitizeClientInlineStyle(rawStyle: string): string {
  const safeDecls: string[] = [];
  for (const decl of rawStyle.split(';')) {
    const colonIdx = decl.indexOf(':');
    if (colonIdx <= 0) continue;
    const prop = decl.slice(0, colonIdx).trim().toLowerCase();
    const val = decl.slice(colonIdx + 1).trim();
    if (!prop || !val) continue;

    const valCheck = decodeBasicNumericEntities(val).replace(/[\u0000-\u0020]+/g, '').toLowerCase();
    if (
      valCheck.includes('expression(') ||
      valCheck.includes('javascript:') ||
      valCheck.includes('vbscript:') ||
      valCheck.includes('url(') ||
      val.length > 200
    ) {
      continue;
    }

    safeDecls.push(`${prop}: ${val.replace(/["<>]/g, '')}`);
  }
  return safeDecls.join('; ');
}

function escapeAttrValue(val: string): string {
  return val.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/**
 * Sanitizes rich Word Processor HTML in the browser before DOM injection,
 * stripping active tags, event handlers, srcdoc, CSS url()/expression(), and
 * obfuscated javascript:/vbscript:/data:text/html URIs while preserving formatting.
 */
export function stripUnsafeClientHtml(rawHtml: string): string {
  if (!rawHtml) return '';

  let cleaned = rawHtml
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(UNSAFE_CONTAINER_TAGS, '')
    .replace(UNSAFE_SINGLE_TAGS, '');

  cleaned = cleaned.replace(
    /<\s*(\/?)\s*([a-zA-Z0-9-]+)([^>]*)>/g,
    (_full, slash: string, rawTag: string, rawAttrs: string) => {
      const tag = rawTag.toLowerCase();
      if (!ALLOWED_HTML_TAGS.has(tag)) return '';
      if (slash === '/') return `</${tag}>`;

      const attrsOut: string[] = [];
      const attrRegex = /([a-zA-Z0-9:-]+)\s*(?:=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
      let match: RegExpExecArray | null;
      while ((match = attrRegex.exec(rawAttrs)) !== null) {
        const attrName = match[1].toLowerCase();
        const attrVal = match[2] ?? match[3] ?? match[4] ?? '';

        if (attrName.startsWith('on') || attrName === 'srcdoc' || attrName === 'formaction') {
          continue;
        }

        if (attrName === 'style') {
          const safeStyle = sanitizeClientInlineStyle(attrVal);
          if (safeStyle) {
            attrsOut.push(`style="${escapeAttrValue(safeStyle)}"`);
          }
          continue;
        }

        if (attrName === 'href' || attrName === 'src') {
          if (isSafeClientUri(attrVal, tag, attrName)) {
            attrsOut.push(`${attrName}="${escapeAttrValue(attrVal.trim())}"`);
          }
          continue;
        }

        if (attrName === 'data-page-break' && (attrVal === '1' || attrVal === 'true')) {
          attrsOut.push('data-page-break="1"');
          continue;
        }

        if (attrName === 'align' && /^(left|center|right|justify)$/i.test(attrVal)) {
          attrsOut.push(`align="${attrVal.toLowerCase()}"`);
          continue;
        }

        if ((tag === 'td' || tag === 'th') && (attrName === 'colspan' || attrName === 'rowspan')) {
          const n = Number(attrVal);
          if (Number.isInteger(n) && n >= 1 && n <= 20) {
            attrsOut.push(`${attrName}="${n}"`);
          }
          continue;
        }

        if (tag === 'img' && (attrName === 'alt' || attrName === 'width' || attrName === 'height')) {
          attrsOut.push(`${attrName}="${escapeAttrValue(attrVal.slice(0, 200))}"`);
          continue;
        }

        if (tag === 'a' && (attrName === 'target' || attrName === 'rel')) {
          attrsOut.push(`${attrName}="${escapeAttrValue(attrVal.slice(0, 80))}"`);
          continue;
        }

        if (tag === 'font' && (attrName === 'color' || attrName === 'face' || attrName === 'size')) {
          attrsOut.push(`${attrName}="${escapeAttrValue(attrVal.slice(0, 80))}"`);
        }
      }

      if (tag === 'img' && !attrsOut.some((a) => a.startsWith('src='))) {
        return '';
      }

      const selfClosing = rawAttrs.trim().endsWith('/') && (tag === 'br' || tag === 'hr' || tag === 'img');
      return `<${tag}${attrsOut.length > 0 ? ` ${attrsOut.join(' ')}` : ''}${selfClosing ? ' /' : ''}>`;
    }
  );

  return cleaned;
}
