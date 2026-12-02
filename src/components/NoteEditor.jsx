import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useEditor, EditorContent, BubbleMenu } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Placeholder from '@tiptap/extension-placeholder';
import TaskList from '@tiptap/extension-task-list';
import TaskItem from '@tiptap/extension-task-item';
import Link from '@tiptap/extension-link';
import { Markdown } from 'tiptap-markdown';
import { Extension } from '@tiptap/core';
import { Bold, Italic, Strikethrough, Code, Heading1, Heading2, Quote, ListTodo, Link as LinkIcon, FileText, Plus } from 'lucide-react';
import { WikiLinks, refreshWikiLinks } from '../lib/wikilinks.js';
import { unescapeWikiLinks } from '../lib/text.js';

// tiptap-markdown solo marca como "compactas" las listas normales; esto hace lo mismo con las de tareas
// para que se guarden sin líneas en blanco entre ítems.
const TightTaskLists = Extension.create({
  name: 'tightTaskLists',
  addGlobalAttributes: () => [
    {
      types: ['taskList'],
      attributes: {
        tight: {
          default: true,
          parseHTML: (el) => el.getAttribute('data-tight') === 'true' || !el.querySelector('p'),
          renderHTML: (attrs) => (attrs.tight ? { 'data-tight': 'true' } : {}),
        },
      },
    },
  ],
});

/**
 * Editor Markdown visual. Se monta de nuevo por cada nota (key = id),
 * así cada nota tiene su propio historial de deshacer.
 */
export default function NoteEditor({ initialContent, onChange, onReady, wiki, titlesKey }) {
  const [suggest, setSuggest] = useState(null);
  const [active, setActive] = useState(0);
  const suggestRef = useRef(null);
  const activeRef = useRef(0);
  suggestRef.current = suggest;
  activeRef.current = active;

  const wikiRef = useRef(wiki);
  wikiRef.current = wiki;
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const editor = useEditor({
    extensions: [
      StarterKit.configure({ heading: { levels: [1, 2, 3] } }),
      Placeholder.configure({ placeholder: 'Empieza a escribir…  Usa [[ para enlazar otra nota' }),
      TaskList,
      TaskItem.configure({ nested: true }),
      TightTaskLists,
      Link.configure({ openOnClick: false, autolink: true, HTMLAttributes: { rel: 'noopener noreferrer', title: 'Ctrl + clic para abrir' } }),
      Markdown.configure({ html: false, tightLists: true, linkify: true, breaks: false, transformPastedText: true, transformCopiedText: true }),
      WikiLinks.configure({
        exists: (t) => wikiRef.current.exists(t),
        onOpen: (t) => wikiRef.current.open(t),
        getItems: (q) => wikiRef.current.items(q),
        onSuggest: (s) => {
          setSuggest(s);
          setActive(0);
        },
        onSuggestKey: (event) => {
          const s = suggestRef.current;
          if (!s || !s.items.length) return false;
          if (event.key === 'ArrowDown') {
            setActive((a) => (a + 1) % s.items.length);
            return true;
          }
          if (event.key === 'ArrowUp') {
            setActive((a) => (a - 1 + s.items.length) % s.items.length);
            return true;
          }
          if (event.key === 'Enter' || event.key === 'Tab') {
            s.command(s.items[activeRef.current]);
            return true;
          }
          if (event.key === 'Escape') {
            setSuggest(null);
            return true;
          }
          return false;
        },
      }),
    ],
    content: initialContent,
    autofocus: false,
    editorProps: { attributes: { class: 'prose', spellcheck: 'true' } },
    onUpdate: ({ editor: ed }) => {
      onChangeRef.current(unescapeWikiLinks(ed.storage.markdown.getMarkdown()));
    },
  });

  useEffect(() => {
    if (editor) onReady?.(editor);
    return () => onReady?.(null);
  }, [editor, onReady]);

  // Cuando cambian los títulos de las notas, recalcula qué enlaces existen.
  useEffect(() => {
    refreshWikiLinks(editor);
  }, [editor, titlesKey]);

  const [linkMode, setLinkMode] = useState(false);
  const [linkUrl, setLinkUrl] = useState('');

  const toggleLink = () => {
    if (editor.isActive('link')) {
      editor.chain().focus().extendMarkRange('link').unsetLink().run();
      return;
    }
    const { from, to } = editor.state.selection;
    const text = editor.state.doc.textBetween(from, to, ' ').trim();
    setLinkUrl(/^https?:\/\//i.test(text) ? text : '');
    setLinkMode(true);
  };

  const applyLink = (e) => {
    e.preventDefault();
    let href = linkUrl.trim();
    if (href && !/^(https?:|mailto:)/i.test(href)) href = 'https://' + href;
    if (href) editor.chain().focus().extendMarkRange('link').setLink({ href }).run();
    setLinkMode(false);
  };

  return (
    <>
      {/* El div envoltorio evita que React intente quitar el nodo que tippy movió al body. */}
      <div className="bubble-host">
      {editor && (
        <BubbleMenu editor={editor} tippyOptions={{ duration: 120, maxWidth: 'none', onHidden: () => setLinkMode(false) }} className="bubble">
          {linkMode ? (
            <form className="bubble-link" onSubmit={applyLink}>
              <input
                autoFocus
                value={linkUrl}
                placeholder="Pega la URL y pulsa Enter"
                onChange={(e) => setLinkUrl(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    e.preventDefault();
                    setLinkMode(false);
                    editor.commands.focus();
                  }
                }}
              />
            </form>
          ) : (
          <>
          <BubbleBtn on={editor.isActive('bold')} onClick={() => editor.chain().focus().toggleBold().run()} title="Negrita (Ctrl+B)">
            <Bold size={14} />
          </BubbleBtn>
          <BubbleBtn on={editor.isActive('italic')} onClick={() => editor.chain().focus().toggleItalic().run()} title="Cursiva (Ctrl+I)">
            <Italic size={14} />
          </BubbleBtn>
          <BubbleBtn on={editor.isActive('strike')} onClick={() => editor.chain().focus().toggleStrike().run()} title="Tachado">
            <Strikethrough size={14} />
          </BubbleBtn>
          <BubbleBtn on={editor.isActive('code')} onClick={() => editor.chain().focus().toggleCode().run()} title="Código">
            <Code size={14} />
          </BubbleBtn>
          <span className="bubble-sep" />
          <BubbleBtn on={editor.isActive('heading', { level: 1 })} onClick={() => editor.chain().focus().toggleHeading({ level: 1 }).run()} title="Título 1">
            <Heading1 size={15} />
          </BubbleBtn>
          <BubbleBtn on={editor.isActive('heading', { level: 2 })} onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()} title="Título 2">
            <Heading2 size={15} />
          </BubbleBtn>
          <BubbleBtn on={editor.isActive('blockquote')} onClick={() => editor.chain().focus().toggleBlockquote().run()} title="Cita">
            <Quote size={14} />
          </BubbleBtn>
          <BubbleBtn on={editor.isActive('taskList')} onClick={() => editor.chain().focus().toggleTaskList().run()} title="Lista de tareas">
            <ListTodo size={14} />
          </BubbleBtn>
          <BubbleBtn on={editor.isActive('link')} onClick={toggleLink} title={editor.isActive('link') ? 'Quitar enlace' : 'Añadir enlace'}>
            <LinkIcon size={14} />
          </BubbleBtn>
          </>
          )}
        </BubbleMenu>
      )}
      </div>

      <EditorContent editor={editor} className="editor-content" />

      {suggest && suggest.rect && suggest.items.length > 0 &&
        createPortal(
          <div
            className="suggest"
            style={{
              top: Math.min(suggest.rect.bottom + 6, window.innerHeight - 260),
              left: Math.min(suggest.rect.left, window.innerWidth - 300),
            }}
            onMouseDown={(e) => e.preventDefault()}
          >
            <div className="suggest-head">Enlazar nota</div>
            {suggest.items.map((item, i) => (
              <button
                key={item.title + i}
                className={`suggest-item ${i === active ? 'active' : ''}`}
                onMouseEnter={() => setActive(i)}
                onClick={() => suggest.command(item)}
              >
                {item.create ? <Plus size={14} /> : <FileText size={14} />}
                <span className="truncate">{item.create ? `Crear «${item.title}»` : item.title}</span>
                {item.folder && <span className="suggest-folder">{item.folder}</span>}
              </button>
            ))}
          </div>,
          document.body
        )}
    </>
  );
}

function BubbleBtn({ on, onClick, title, children }) {
  return (
    <button className={`bubble-btn ${on ? 'on' : ''}`} onMouseDown={(e) => e.preventDefault()} onClick={onClick} title={title}>
      {children}
    </button>
  );
}
