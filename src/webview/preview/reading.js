// @ts-check
// Reading view (Ctrl+E, like Obsidian): read-only, and every line renders, the cursor line too.
import { Compartment, EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { root } from '../shared.js';

// Reading view (Ctrl+E, like Obsidian): read-only, and every line renders, the cursor's too.
export const readingMode = new Compartment();

const READING = [EditorState.readOnly.of(true), EditorView.editable.of(false)];

/**
 * @param {import("@codemirror/state").EditorState} state
 * @returns {boolean}
 */
export const reading = state => state.facet(EditorState.readOnly);

/**
 * @param {import("@codemirror/view").EditorView} view
 */
export function toggleReading(view) {
  if (!view) return;
  const on = !reading(view.state);
  view.dispatch({ effects: readingMode.reconfigure(on ? READING : []) });
  root.classList.toggle('reading', on);
  if (!on) view.focus();
}
