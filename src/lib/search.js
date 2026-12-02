import Fuse from 'fuse.js';
import { fold, stripMarkdown, preview } from './text.js';

// Separa "#etiqueta" del resto de la consulta.
export function parseQuery(query) {
  const tags = [];
  const words = [];
  for (const token of String(query || '').trim().split(/\s+/)) {
    if (!token) continue;
    if (token.startsWith('#') && token.length > 1) tags.push(token.slice(1).toLowerCase());
    else words.push(fold(token));
  }
  return { tags, words };
}

function snippetAround(text, words, max = 130) {
  const folded = fold(text);
  let pos = -1;
  for (const w of words) {
    const i = folded.indexOf(w);
    if (i >= 0 && (pos < 0 || i < pos)) pos = i;
  }
  if (pos < 0) return null;
  const start = Math.max(0, pos - 40);
  const out = text.slice(start, start + max).replace(/\s+/g, ' ');
  return (start > 0 ? '…' : '') + out + (start + max < text.length ? '…' : '');
}

/**
 * Busca notas. Primero intenta coincidencia exacta (todas las palabras, sin acentos);
 * si no hay resultados, cae a búsqueda difusa para tolerar errores de tipeo.
 * Devuelve [{ note, snippet, fuzzy }]
 */
export function searchNotes(notes, query) {
  const { tags, words } = parseQuery(query);
  let pool = notes;
  if (tags.length) pool = pool.filter((n) => tags.every((t) => n.tags.some((nt) => nt.startsWith(t))));
  if (!words.length) return pool.map((note) => ({ note, snippet: preview(note.content) }));

  const prepared = pool.map((note) => {
    const plain = stripMarkdown(note.content);
    return { note, plain, title: fold(note.title), body: fold(plain), tagStr: fold(note.tags.join(' ')) };
  });

  const exact = [];
  for (const p of prepared) {
    let score = 0;
    let ok = true;
    for (const w of words) {
      const inTitle = p.title.includes(w);
      const inTags = p.tagStr.includes(w);
      const inBody = p.body.includes(w);
      if (!inTitle && !inTags && !inBody) {
        ok = false;
        break;
      }
      score += (inTitle ? 10 : 0) + (p.title.startsWith(w) ? 5 : 0) + (inTags ? 4 : 0) + (inBody ? 1 : 0);
    }
    if (ok) exact.push({ note: p.note, score, snippet: snippetAround(p.plain, words) || preview(p.note.content) });
  }
  if (exact.length) {
    exact.sort((a, b) => b.score - a.score || b.note.updated.localeCompare(a.note.updated));
    return exact;
  }

  const fuse = new Fuse(prepared, {
    keys: [
      { name: 'title', weight: 0.6 },
      { name: 'tagStr', weight: 0.15 },
      { name: 'body', weight: 0.25 },
    ],
    threshold: 0.38,
    ignoreLocation: true,
    minMatchCharLength: 2,
  });
  return fuse.search(words.join(' ')).map((r) => ({ note: r.item.note, snippet: preview(r.item.note.content), fuzzy: true }));
}

// Divide un texto en partes para resaltar las palabras buscadas.
export function highlightParts(text, query) {
  const { words } = parseQuery(query);
  if (!words.length || !text) return [{ text, hit: false }];
  const folded = fold(text);
  const marks = new Array(text.length).fill(false);
  for (const w of words) {
    let i = folded.indexOf(w);
    while (i >= 0) {
      for (let k = i; k < i + w.length; k++) marks[k] = true;
      i = folded.indexOf(w, i + w.length);
    }
  }
  const parts = [];
  let cur = { text: '', hit: marks[0] };
  for (let i = 0; i < text.length; i++) {
    if (marks[i] !== cur.hit) {
      parts.push(cur);
      cur = { text: '', hit: marks[i] };
    }
    cur.text += text[i];
  }
  parts.push(cur);
  return parts;
}
