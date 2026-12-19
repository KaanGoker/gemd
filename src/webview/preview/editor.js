// @ts-check
// The note editor: CodeMirror with the live preview, tables, math, embeds and wikilink completion.
import { root, text } from '../shared.js';
import { EditorView, drawSelection, keymap } from '@codemirror/view';
import { EditorState } from '@codemirror/state';
import { markdown, markdownLanguage } from '@codemirror/lang-markdown';
import { codeFolding, foldKeymap } from '@codemirror/language';
import { formatKeys, toggleTask } from './keys.js';
import { defaultKeymap, indentWithTab } from '@codemirror/commands';
import { search, searchKeymap } from '@codemirror/search';
import { autocompletion } from '@codemirror/autocomplete';
import { wikiComplete } from './completion.js';
import { readingMode } from './reading.js';
import { livePreview } from './decorations.js';
import { blockField } from './blocks.js';
import { clicks } from './input.js';
import { toHost } from './hostSync.js';
import { foldsToHost, restoreFolds } from './folding.js';
import { hiddenMarks } from '../hiddenView.js';
import { reviewExtension } from '../review.js';
import { cursorBelowProps, propsForm } from './propsForm.js';
import { calloutFold } from './calloutFold.js';
import { footnotes } from './footnotes.js';
import { mermaidField } from './mermaidBlock.js';

/**
 * @param {number[]} [folds]
 * @returns {EditorView}
 */
export function showEditor(folds = []) {
  root.innerHTML = '';
  root.className = 'editor';
  const view = new EditorView({
    parent: root,
    state: EditorState.create({
      doc: text,
      extensions: [
        drawSelection(),
        EditorView.lineWrapping,
        markdown({ base: markdownLanguage }),
        // Undo and redo belong to VS Code, which owns the document; swallow the keys so the browser does not undo too.
        codeFolding(),
        keymap.of([
          { key: 'Mod-l', run: toggleTask },
          ...formatKeys,
          { key: 'Mod-z', run: () => true },
          { key: 'Mod-y', run: () => true },
          { key: 'Mod-Shift-z', run: () => true },
          indentWithTab,
          ...searchKeymap,
          ...foldKeymap,
          ...defaultKeymap,
        ]),
        search({ top: true }),
        autocompletion({ override: [wikiComplete], icons: false }),
        readingMode.of([]),
        livePreview,
        blockField,
        propsForm,
        calloutFold,
        footnotes,
        mermaidField,
        clicks,
        toHost,
        foldsToHost,
        hiddenMarks(),
        reviewExtension,
      ],
    }),
  });
  restoreFolds(view, folds);
  cursorBelowProps(view);
  view.focus();
  return view;
}
