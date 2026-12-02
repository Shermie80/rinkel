// Normaliza quitando acentos sin cambiar la longitud (cada carácter se mapea a uno).
export function fold(str) {
  let out = '';
  for (const ch of String(str || '')) {
    const base = ch.normalize('NFD')[0] || ch;
    out += base.length === ch.length ? base.toLowerCase() : ch.toLowerCase();
  }
  return out;
}

export function stripMarkdown(md) {
  return String(md || '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[\[([^\]]+)\]\]/g, '$1')
    .replace(/\\\[\\\[([^\]]+?)\\\]\\\]/g, '$1')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/^\s{0,3}#{1,6}\s+/gm, '')
    .replace(/^\s*[-*+]\s+\[[ xX]\]\s+/gm, '')
    .replace(/^\s*([-*+]|\d+\.)\s+/gm, '')
    .replace(/^\s*>\s?/gm, '')
    .replace(/^\s*\|?[-:| ]+\|?\s*$/gm, '')
    .replace(/[*_~|]/g, '')
    .replace(/\\(.)/g, '$1')
    .replace(/[ \t]+/g, ' ')
    .trim();
}

export function preview(md, max = 120) {
  const text = stripMarkdown(md).replace(/\s*\n+\s*/g, ' · ');
  return text.length > max ? text.slice(0, max).trimEnd() + '…' : text;
}

export function countWords(text) {
  const m = String(text || '').match(/[\p{L}\p{N}'’-]+/gu);
  return m ? m.length : 0;
}

const rtf = new Intl.RelativeTimeFormat('es', { numeric: 'auto' });
const dateFmt = new Intl.DateTimeFormat('es', { day: 'numeric', month: 'short', year: 'numeric' });
const timeFmt = new Intl.DateTimeFormat('es', { hour: '2-digit', minute: '2-digit' });

export function relativeDate(iso) {
  const d = new Date(iso);
  const diff = (d.getTime() - Date.now()) / 1000;
  const abs = Math.abs(diff);
  if (abs < 45) return 'ahora';
  if (abs < 3600) return rtf.format(Math.round(diff / 60), 'minute');
  if (abs < 86400) return rtf.format(Math.round(diff / 3600), 'hour');
  if (abs < 86400 * 7) return rtf.format(Math.round(diff / 86400), 'day');
  return dateFmt.format(d);
}

export function fullDate(iso) {
  const d = new Date(iso);
  return `${dateFmt.format(d)}, ${timeFmt.format(d)}`;
}

// Arregla el escapado que hace el serializador de Markdown sobre los enlaces [[ ]].
export function unescapeWikiLinks(md) {
  return md
    .replace(/\\\[\\\[([^\n]+?)\\\]\\\]/g, (_, inner) => `[[${inner.replace(/\\([_*`~\\])/g, '$1')}]]`)
    // "[[" o "]]" sueltos (p. ej. un enlace a medio escribir): los corchetes dobles nunca forman
    // sintaxis de enlace Markdown, así que es seguro guardarlos sin escapar.
    .replace(/\\\[\\\[/g, '[[')
    .replace(/\\\]\\\]/g, ']]');
}

export const WIKI_RE = /\[\[([^[\]\n]+?)\]\]/g;

export function linksIn(md) {
  const out = new Set();
  for (const m of String(md || '').matchAll(WIKI_RE)) out.add(fold(m[1].split('|')[0].trim()));
  return out;
}
