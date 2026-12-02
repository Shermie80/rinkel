import { Extension } from '@tiptap/core';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import Suggestion from '@tiptap/suggestion';
import { WIKI_RE } from './text.js';

const decoKey = new PluginKey('wikiLinkDecorations');
const suggestKey = new PluginKey('wikiLinkSuggest');

function buildDecorations(doc, exists) {
  const decos = [];
  doc.descendants((node, pos) => {
    if (!node.isText) return;
    if (node.marks.some((m) => m.type.name === 'code')) return;
    for (const m of node.text.matchAll(WIKI_RE)) {
      const target = m[1].split('|')[0].trim();
      const from = pos + m.index;
      decos.push(
        Decoration.inline(from, from + m[0].length, {
          class: exists(target) ? 'wikilink' : 'wikilink missing',
          'data-target': target,
          title: exists(target) ? `Ctrl + clic para abrir «${target}»` : `Ctrl + clic para crear «${target}»`,
        })
      );
    }
  });
  return DecorationSet.create(doc, decos);
}

/**
 * Enlaces entre notas con sintaxis [[Título]].
 * - Resalta los enlaces (los que apuntan a notas inexistentes se ven atenuados).
 * - Ctrl + clic abre la nota (o la crea).
 * - Al escribir "[[" muestra un autocompletado (renderizado en React mediante onSuggest).
 */
export const WikiLinks = Extension.create({
  name: 'wikiLinks',

  addOptions() {
    return {
      exists: () => true,
      onOpen: () => {},
      getItems: () => [],
      onSuggest: () => {},
      onSuggestKey: () => false,
    };
  },

  addProseMirrorPlugins() {
    const opts = this.options;
    const editor = this.editor;

    const decorations = new Plugin({
      key: decoKey,
      state: {
        init: (_, { doc }) => buildDecorations(doc, opts.exists),
        apply: (tr, old) => (tr.docChanged || tr.getMeta(decoKey) ? buildDecorations(tr.doc, opts.exists) : old),
      },
      props: {
        decorations(state) {
          return decoKey.getState(state);
        },
        handleClick(view, _pos, event) {
          const el = event.target.closest?.('.wikilink');
          if (el && (event.ctrlKey || event.metaKey)) {
            opts.onOpen(el.getAttribute('data-target'));
            return true;
          }
          const a = event.target.closest?.('a[href]');
          if (a && (event.ctrlKey || event.metaKey)) {
            window.open(a.getAttribute('href'), '_blank');
            return true;
          }
          return false;
        },
      },
    });

    const suggest = Suggestion({
      editor,
      pluginKey: suggestKey,
      char: '[[',
      allowSpaces: true,
      allowedPrefixes: null,
      findSuggestionMatch: ({ $position }) => {
        const before = $position.nodeBefore;
        if (!before?.isText) return null;
        const m = before.text.match(/\[\[([^[\]\n]*)$/);
        if (!m) return null;
        return { range: { from: $position.pos - m[0].length, to: $position.pos }, query: m[1], text: m[0] };
      },
      items: ({ query }) => opts.getItems(query),
      command: ({ editor: ed, range, props }) => {
        const after = ed.state.doc.textBetween(range.to, Math.min(range.to + 2, ed.state.doc.content.size), '');
        const to = after === ']]' ? range.to + 2 : range.to;
        ed.chain().focus().insertContentAt({ from: range.from, to }, `[[${props.title}]] `).run();
      },
      render: () => ({
        onStart: (props) => opts.onSuggest({ items: props.items, command: props.command, rect: props.clientRect?.(), query: props.query }),
        onUpdate: (props) => opts.onSuggest({ items: props.items, command: props.command, rect: props.clientRect?.(), query: props.query }),
        onKeyDown: ({ event }) => opts.onSuggestKey(event),
        onExit: () => opts.onSuggest(null),
      }),
    });

    return [decorations, suggest];
  },
});

// Fuerza a recalcular los resaltados (p. ej. cuando se crea o renombra una nota).
export function refreshWikiLinks(editor) {
  if (!editor || editor.isDestroyed) return;
  editor.view.dispatch(editor.state.tr.setMeta(decoKey, true));
}
