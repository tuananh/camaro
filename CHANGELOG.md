# Changelog

Releases before this file are described on the
[releases page](https://github.com/tuananh/camaro/releases). A change to the value
or type of a result is a breaking change, unless it fixes a regression.

## Unreleased (next major)

This release fixes the results that changed by mistake in 6.6.0. If you come
from 6.5.0 or older, simple paths work as they did there. If you come from
6.6.0 to 6.7.4, check the regressions below for results you may have worked
around.

### Breaking changes

**Functions with a true or false result give a boolean instead of the string
`'true'` or `'false'`.** This applies to expressions that start with `not()`,
`contains()`, `starts-with()`, `lang()`, `true()` or `false()`:

| Expression | Before | Now |
| :--- | :--- | :--- |
| `contains("abc", "b")` | `'true'` | `true` |
| `starts-with("abc", "b")` | `'false'` | `false` |
| `not(missing)` | `'true'` | `true` |
| `contains("abc")`, an invalid expression | `''` | `false` |

- Replace checks such as `result.x === 'true'` with `result.x`.
- To keep the string, use `string(contains(name, "a"))`.
- `boolean(contains(name, "a"))` still works, but `boolean()` is no longer
  needed.
- The TypeScript types of these expressions change from `string` to `boolean`.
- Other expressions, such as `price > 10`, still give a string unless you wrap
  them in `boolean()`.

**`string-length()`, `position()` and `last()` give a number instead of a
string.** `string-length("abc")` is `3`, not `'3'`, and an invalid call is
`NaN`, not `''`. To keep the string, use `string(string-length(name))`. The
TypeScript types change from `string` to `number`.

**Comparisons that start with a number function give a boolean.** This applies to
`count()`, `sum()`, `number()`, `string-length()` and the other functions that
give a number, followed by `=`, `!=`, `<`, `>`, `and` or `or`:

| Expression | Before | Now |
| :--- | :--- | :--- |
| `count(//item) > 1` | `1` or `0` | `true` or `false` |
| `string-length(name) > 1` | `'true'` or `'false'` | `true` or `false` |
| `number(price) > 10` | `'true'` or `'false'` | `true` or `false` |

`number(price) > 10` was `1` or `0` before 6.7.1. Calculations such as
`count(//item) + 1` do not change. To keep the old number,
use `number(count(//item) > 1)`.

**`string-join()` and `raw()` no longer accept a string or a number in place of
nodes.** Only that part was empty before. Now the whole expression is invalid,
as it already was for `count()` and `sum()`:

| Expression | Before | Now |
| :--- | :--- | :--- |
| `concat("Tags: ", string-join("tag", ", "))` | `'Tags: '` | `''` |
| `concat("Tags: ", string-join(upper-case(//tag)))` | `'Tags: '` | `''` |
| `concat("XML: ", raw("tag"))` | `'XML: '` | `''` |
| `concat("Tags: ", string-join(//missing))` | `'Tags: '` | `'Tags: '` |

- Remove the quotes around a path: `string-join(tag, ", ")`, not
  `string-join("tag", ", ")`.
- To change the case, put the function outside:
  `upper-case(string-join(//tag, ", "))`.
- Paths that find nothing work as before.

**`camel-case()` and `snake-case()` keep digits, and treat `-` and `_` as word
separators.** Digits were dropped and the words were merged in every earlier
version, so stored keys or slugs may differ:

| Expression | Before | Now |
| :--- | :--- | :--- |
| `camel-case("Room 2 b")` | `roomB` | `room2B` |
| `snake-case("Room 2")` | `room_` | `room_2` |
| `snake-case("hello-world")` | `helloworld` | `hello_world` |
| `snake-case("a - b")` | `a__b` | `a___b` |

### Fixed regressions

These affect 6.6.0 to 6.7.4. The results are the same as in 6.5.0 again.

| Case | 6.6.0 to 6.7.4 | 6.5.0 and now |
| :--- | :--- | :--- |
| `r/a/b`, `r/a/@k` if the first `a` has none | `''` | First match in any `a` |
| `r/c` on `<c>x<d>y</d>z</c>` | `'x'` | `'xyz'` |
| `number(r/c)` on `<c>1<d>2</d></c>` | `1` | `12` |
| `/r/y` inside an array item | Nothing found | Starts at the root |
| `['//n', '.']` inside an array item | Only the item | The whole document |
| `['//@id', 'string(.)']` | `[]` | All matching attributes |
| `number(path)` on empty text | `0` | `NaN` |
| `number(path)` on `12abc` or `1e3` | `12` or `1000` | `NaN` |
| `number(42)`, `number(-5)` | `NaN` | `42`, `-5` |
| `42` | `''` | `'42'` |
| Windows line endings in text | `\r\n` | `\n` |
| A newline in an attribute value | Kept | A space |

These affect 6.7.1 to 6.7.4, which gave a string if anything followed the
closing bracket of `number()` or `boolean()`:

| Case | 6.7.1 to 6.7.4 | 6.7.0 and now |
| :--- | :--- | :--- |
| `number(price) * 2` | `'20'` | `20` |
| `boolean(a) or b` | `'true'` | `true` |

One change from 6.6.0 stays: `boolean(active = true)`, with a plain name on the
left, compares the text of `active` with `true`. In 6.5.0 it was always `false`.

### Added

- `ends-with()`, `exists()` and `empty()`, which give a boolean.
- `abs()`, `min()`, `max()` and `avg()`, which give a number. The last three
  give `NaN` if there are no nodes or if one of them is not a number.
- `round(n, decimals)`, such as `round(price, 2)`.
- `distinct-values()`, which keeps the first node of every distinct text. Use it
  in an array, `['distinct-values(//tag)', '.']`, or inside another function,
  `count(distinct-values(//tag))`.

### Faster

- `toJson()` no longer slows down with the square of the number of child elements
  that have different names.
- `number(path)` on decimal numbers.
- Expressions that give a string, such as `concat()`, `raw()` and `price * 2`.
- Results that contain `NaN` or an infinite number.

### Also fixed

- The TypeScript type of `round()` is `number`, which is what it always gave.
- Infinite numbers no longer break the result.
- `string-join()` joins the nodes in document order, and `string-join()` and
  `raw()` no longer read freed memory.
- In camaro-ts, `namespace-uri()` and `lang()` work like in camaro. They always
  gave `''` and `false`.
