# Reading list

Books I have not finished, live from the `Books` folder. This is a `base` code block; the same filters, formulas and views work in a `.base` file such as [[Books.base]].

```base
filters:
  and:
    - file.inFolder("Books")
    - status != "read"
views:
  - type: table
    name: Still to read
    order:
      - file.name
      - author
      - status
      - pages
    sort:
      - property: pages
        direction: ASC
```

Click a status or a page count to edit that property in the book's note. The note's first lines are the only thing that changes.
