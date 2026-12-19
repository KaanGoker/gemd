# Diagrams with Mermaid

A `mermaid` code block draws as a diagram, in live preview and reading view. Click beside it or press **Edit block** to change the text. A diagram with a mistake shows its source and the error.

```mermaid
flowchart LR
  Note[Write a note] --> Check{Done?}
  Check -- yes --> Share[Share it]
  Check -- no --> Note
```

```mermaid
sequenceDiagram
  You->>Gemd: Open a note
  Gemd-->>You: Live preview
  You->>Gemd: Edit a property
  Gemd->>File: One changed line
```

A broken one:

```mermaid
flowchart LR
  A --> 
```
