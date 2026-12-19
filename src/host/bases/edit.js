// @ts-check
// Writing a property from a Base cell: the same minimal front matter edit as the MCP tools, applied to the note
// through VS Code (so undo, the open editors and the file watcher all see it). The `.base` file is never written.
const vscode = require('vscode');
const { parseInput, propertyEdit } = require('../../core/bases/edit.mjs');
const { readProperties } = require('../../core/frontmatter.mjs');
const { isKanban } = require('../../core/kanban.mjs');
const { abs, vaultRoot } = require('../workspace.js');
const { checkNotePath } = require('./safePath.js');

/**
 * @param {string} path vault-relative path of the note
 * @param {string} key property name
 * @param {{ typed?: string, value?: PropValue }} input what was typed into the cell, or the value itself (a checkbox)
 * @param {Set<string>} allowed paths of the notes the views returned; nothing else is written
 * @returns {Promise<boolean>} whether the note changed
 */
async function setNoteProperty(path, key, input, allowed) {
  const root = vaultRoot();
  checkNotePath(path, allowed, root?.scheme === 'file' ? root.fsPath : null);
  const d = await vscode.workspace.openTextDocument(abs(path)),
    text = d.getText();
  if (isKanban(text.replace(/\r\n/g, '\n'))) throw new Error(`${path} is a Kanban board, not a note with properties.`);
  const value = 'value' in input ? input.value : parseInput(String(input.typed ?? ''), readProperties(text)[key]);
  const e = propertyEdit(text, key, value);
  if (!e) return false;
  const edit = new vscode.WorkspaceEdit();
  edit.replace(d.uri, new vscode.Range(d.positionAt(e.from), d.positionAt(e.to)), e.insert);
  if (!(await vscode.workspace.applyEdit(edit))) throw new Error(`Could not edit ${path}.`);
  await d.save();
  return true;
}

module.exports = { setNoteProperty };
