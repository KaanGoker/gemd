---
# A YAML comment at the top
title: "Front matter: lists, scalars, comments"
aliases:
  - FM test
  - "Front: matter"
tags: [yaml, test]   # inline comment
related: "[[Old Note]]"
summary: |
  A literal block.
  ## not a heading
  - [ ] not a task
folded: >
  A folded block
  over two lines.
nested:
  key: value
  list:
  - one
  - two
empty:
---
# Body

The front matter above must stay byte for byte.

## Section

Text with a [[Old Note]] link.
