# Fences

````markdown
Outer fence with four backticks.

```js
// inner fence
const x = 1;
```

## not a heading inside the outer fence
- [ ] not a task
[[Old Note]] is not a link here
````

~~~
Tilde fence with ``` inside
```
## still code
~~~

~~~~python
~~~
# still python, the short tilde does not close it
~~~~

- a list item with code:

  ```
  ## indented fence content
  - [ ] still code
  ```

    indented code block
    ## not a heading

## Real heading after the fences

Inline `## code` and `[[Old Note]]` in backticks.
