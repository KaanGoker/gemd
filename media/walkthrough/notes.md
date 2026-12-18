# Open notes with Gemd

VS Code opens `.md` files in its text editor until you choose otherwise. **Open Notes with Gemd** writes this line to the settings of this workspace, not to your user settings:

```json
"workbench.editorAssociations": { "*.md": "gemd.markdown" }
```

Only this folder changes. For one note at a time, use **Open in Gemd** in the editor title bar or the Explorer menu, and **Open as Text** to go back.
