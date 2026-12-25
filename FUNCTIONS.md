# Functions

The functions that camaro understands, and what they give in JavaScript.
Expressions are [XPath 1.0](https://www.w3.org/TR/xpath-10/) with some functions
of [XPath 2.0](#from-xpath-20) and a few of [camaro's own](#only-in-camaro).

- [Text](#text)
- [Numbers](#numbers)
- [True or false](#true-or-false)
- [Nodes](#nodes)
- [From XPath 2.0](#from-xpath-20)
- [Only in camaro](#only-in-camaro)
- [Result types](#result-types)
- [Common mistakes](#common-mistakes)
- [What is missing](#what-is-missing)

The examples use this document:

```xml
<shop>
  <item id="a1">
    <name>Red Shirt</name>
    <price>10</price>
    <tag>sale</tag>
    <tag>new</tag>
  </item>
  <item id="b2">
    <name>Blue Hat</name>
    <price>7.5</price>
    <tag>sale</tag>
    <note/>
  </item>
</shop>
```

The functions of XPath 1.0 have a link that explains them in detail. A `?` marks
an argument that you can leave out. `nodes` has to be a path, while `s` and `n`
can also be a text or a number. If a path is used as `s` or `n`, its first node
counts.

## Text

| Function | Description | Example | Gives |
| :--- | :--- | :--- | :--- |
| [`concat(a, b, …)`](https://developer.mozilla.org/en-US/docs/Web/XML/XPath/Reference/Functions/concat) | The texts one after another | `concat("#", //item/@id)` | `'#a1'` |
| [`contains(s, part)`](https://developer.mozilla.org/en-US/docs/Web/XML/XPath/Reference/Functions/contains) | Whether `s` contains `part` | `contains(//name, "Shirt")` | `true` |
| [`starts-with(s, prefix)`](https://developer.mozilla.org/en-US/docs/Web/XML/XPath/Reference/Functions/starts-with) | Whether `s` starts with `prefix` | `starts-with(//name, "Red")` | `true` |
| `ends-with(s, suffix)` | Whether `s` ends with `suffix` | `ends-with(//name, "Shirt")` | `true` |
| [`substring(s, start, length?)`](https://developer.mozilla.org/en-US/docs/Web/XML/XPath/Reference/Functions/substring) | Part of `s`; the first character is 1 | `substring("camaro", 2, 3)` | `'ama'` |
| [`substring-before(s, part)`](https://developer.mozilla.org/en-US/docs/Web/XML/XPath/Reference/Functions/substring-before) | The text before the first `part` | `substring-before("a-b-c", "-")` | `'a'` |
| [`substring-after(s, part)`](https://developer.mozilla.org/en-US/docs/Web/XML/XPath/Reference/Functions/substring-after) | The text after the first `part` | `substring-after("a-b-c", "-")` | `'b-c'` |
| [`string-length(s)`](https://developer.mozilla.org/en-US/docs/Web/XML/XPath/Reference/Functions/string-length) | The number of characters | `string-length("camaro")` | `6` |
| [`normalize-space(s)`](https://developer.mozilla.org/en-US/docs/Web/XML/XPath/Reference/Functions/normalize-space) | `s` without extra spaces | `normalize-space("  a   b ")` | `'a b'` |
| [`translate(s, from, to)`](https://developer.mozilla.org/en-US/docs/Web/XML/XPath/Reference/Functions/translate) | Replaces or removes single characters | `translate("1,250", ",", "")` | `'1250'` |
| `lower-case(s)` | `s` in lower case | `lower-case("Đà Nẵng")` | `'đà nẵng'` |
| `upper-case(s)` | `s` in upper case | `upper-case("Đà Nẵng")` | `'ĐÀ NẴNG'` |
| `string-join(nodes, separator?)` | The texts of all nodes, joined | `string-join(//name, ", ")` | `'Red Shirt, Blue Hat'` |
| [`string(value)`](https://developer.mozilla.org/en-US/docs/Web/XML/XPath/Reference/Functions/string) | The value as a string | `string(count(//item))` | `'2'` |

## Numbers

| Function | Description | Example | Gives |
| :--- | :--- | :--- | :--- |
| [`number(value)`](https://developer.mozilla.org/en-US/docs/Web/XML/XPath/Reference/Functions/number) | The value as a number, or `NaN` | `number(//price)` | `10` |
| [`count(nodes)`](https://developer.mozilla.org/en-US/docs/Web/XML/XPath/Reference/Functions/count) | How many nodes there are | `count(//item)` | `2` |
| [`sum(nodes)`](https://developer.mozilla.org/en-US/docs/Web/XML/XPath/Reference/Functions/sum) | The total | `sum(//price)` | `17.5` |
| `min(nodes)` | The lowest number | `min(//price)` | `7.5` |
| `max(nodes)` | The highest number | `max(//price)` | `10` |
| `avg(nodes)` | The average | `avg(//price)` | `8.75` |
| `abs(n)` | The number without its sign | `abs(-3.5)` | `3.5` |
| [`floor(n)`](https://developer.mozilla.org/en-US/docs/Web/XML/XPath/Reference/Functions/floor) | Rounded down | `floor(7.5)` | `7` |
| [`ceiling(n)`](https://developer.mozilla.org/en-US/docs/Web/XML/XPath/Reference/Functions/ceiling) | Rounded up | `ceiling(7.5)` | `8` |
| [`round(n)`](https://developer.mozilla.org/en-US/docs/Web/XML/XPath/Reference/Functions/round) | The nearest whole number | `round(7.4)` | `7` |
| `round(n, decimals)` | Rounded to a number of decimals | `round(12.345, 2)` | `12.35` |

`sum()`, `min()`, `max()` and `avg()` give `NaN` if the text of any node is not
a number. If there are no nodes, `sum()` gives `0` and the others give `NaN`.

## True or false

| Function | Description | Example | Gives |
| :--- | :--- | :--- | :--- |
| [`boolean(value)`](https://developer.mozilla.org/en-US/docs/Web/XML/XPath/Reference/Functions/boolean) | Whether a node exists, a text is not empty or a number is not 0 | `boolean(//note)` | `true` |
| [`not(value)`](https://developer.mozilla.org/en-US/docs/Web/XML/XPath/Reference/Functions/not) | The opposite of `boolean(value)` | `not(//note)` | `false` |
| `exists(nodes)` | Whether any node matches, even an empty one | `exists(//note)` | `true` |
| `empty(nodes)` | Whether no node matches | `empty(//missing)` | `true` |
| [`true()`](https://developer.mozilla.org/en-US/docs/Web/XML/XPath/Reference/Functions/true) | Always true | `true()` | `true` |
| [`false()`](https://developer.mozilla.org/en-US/docs/Web/XML/XPath/Reference/Functions/false) | Always false | `false()` | `false` |

`boolean(active)` only tells whether `<active>` exists. To read a flag, compare
its text: `boolean(active = "true")`.

## Nodes

| Function | Description | Example | Gives |
| :--- | :--- | :--- | :--- |
| `distinct-values(nodes)` | The first node of every distinct text | `["distinct-values(//tag)", "."]` | `['sale', 'new']` |
| [`name(node?)`](https://developer.mozilla.org/en-US/docs/Web/XML/XPath/Reference/Functions/name) | The name with its prefix | `name(//item/*)` | `'name'` |
| [`local-name(node?)`](https://developer.mozilla.org/en-US/docs/Web/XML/XPath/Reference/Functions/local-name) | The name without its prefix | `local-name(//item/@id)` | `'id'` |
| [`position()`](https://developer.mozilla.org/en-US/docs/Web/XML/XPath/Reference/Functions/position) | The position inside `[ ]`, from 1 | `string(//item[position() = 2]/name)` | `'Blue Hat'` |
| [`last()`](https://developer.mozilla.org/en-US/docs/Web/XML/XPath/Reference/Functions/last) | The number of nodes inside `[ ]` | `string(//item[last()]/@id)` | `'b2'` |

The result of `distinct-values()` is nodes, so you can read more than their text,
or put it inside another function:

| Example | Gives |
| :--- | :--- |
| `["distinct-values(//tag)", { tag: ".", item: "../@id" }]` | `[{ tag: 'sale', item: 'a1' }, { tag: 'new', item: 'a1' }]` |
| `count(distinct-values(//tag))` | `2` |
| `string-join(distinct-values(//tag), ", ")` | `'sale, new'` |

Two functions need a document with namespaces or languages. `id()` never finds
anything.

| Function | Description |
| :--- | :--- |
| [`namespace-uri(node?)`](https://developer.mozilla.org/en-US/docs/Web/XML/XPath/Reference/Functions/namespace-uri) | The namespace, such as `urn:example` for `<s:title>` below `xmlns:s="urn:example"` |
| [`lang(code)`](https://developer.mozilla.org/en-US/docs/Web/XML/XPath/Reference/Functions/lang) | Whether the nearest `xml:lang` is `code` or a variant of it; `en` includes `en-US` |

## From XPath 2.0

camaro adds these functions to XPath 1.0. Some differ from the standard, because
XPath 1.0 has no lists of values and camaro does not throw:

| Function | Compared to XPath 2.0 |
| :--- | :--- |
| [`ends-with()`](https://www.w3.org/TR/2010/REC-xpath-functions-20101214/#func-ends-with) | The same |
| [`lower-case()`](https://www.w3.org/TR/2010/REC-xpath-functions-20101214/#func-lower-case) | The same, except for letters that would become several |
| [`upper-case()`](https://www.w3.org/TR/2010/REC-xpath-functions-20101214/#func-upper-case) | The same, except for letters that would become several: `ß` stays `ß`, not `SS` |
| [`string-join()`](https://www.w3.org/TR/2010/REC-xpath-functions-20101214/#func-string-join) | Nodes only. The separator can be left out |
| [`exists()`](https://www.w3.org/TR/2010/REC-xpath-functions-20101214/#func-exists) | Nodes only |
| [`empty()`](https://www.w3.org/TR/2010/REC-xpath-functions-20101214/#func-empty) | Nodes only |
| [`distinct-values()`](https://www.w3.org/TR/2010/REC-xpath-functions-20101214/#func-distinct-values) | Nodes only. Gives the first node of every text, not the values |
| [`min()`](https://www.w3.org/TR/2010/REC-xpath-functions-20101214/#func-min) | Nodes only, compared as numbers. `NaN` instead of an empty result or an error |
| [`max()`](https://www.w3.org/TR/2010/REC-xpath-functions-20101214/#func-max) | Like `min()` |
| [`avg()`](https://www.w3.org/TR/2010/REC-xpath-functions-20101214/#func-avg) | Like `min()` |
| [`abs()`](https://www.w3.org/TR/2010/REC-xpath-functions-20101214/#func-abs) | `NaN` instead of an empty result or an error |

`round(n, decimals)` is from
[XPath 3.0](https://www.w3.org/TR/xpath-functions-30/#func-round). camaro rounds
the digits you see, so `round(1.005, 2)` is `1.01`. A half goes up, also for
negative numbers: `round(-1.25, 1)` is `-1.2`.

## Only in camaro

These are not part of any XPath version, so they don't work in other tools:

| Function | Description | Example | Gives |
| :--- | :--- | :--- | :--- |
| `title-case(s)` | Every word starts with a capital | `title-case("hello world")` | `'Hello World'` |
| `camel-case(s)` | A camel case name | `camel-case("hello world 2")` | `'helloWorld2'` |
| `snake-case(s)` | A snake case name | `snake-case("Hello World 2")` | `'hello_world_2'` |
| `raw(node?)` | The XML of the first node | `raw(//name)` | `'<name>Red Shirt</name>\n'` |

## Result types

The start of an expression decides its type in JavaScript:

| Expression starts with | Type |
| :--- | :--- |
| A function under [Numbers](#numbers), `string-length()`, `position()` or `last()` | Number |
| The same, and compared with `=`, `!=`, `<`, `>`, `and` or `or` | Boolean |
| A function under [True or false](#true-or-false), `contains()`, `starts-with()` or `ends-with()` | Boolean |
| Anything else | String |

So put a function first to get the type you want:

| Example | Gives |
| :--- | :--- |
| `//price` | `'10'` |
| `number(//price)` | `10` |
| `//price * 2` | `'20'` |
| `number(//price * 2)` | `20` |
| `number(//price) * 2` | `20` |
| `//price > 5` | `'true'` |
| `boolean(//price > 5)` | `true` |
| `count(//item) > 1` | `true` |
| `string(count(//item) > 1)` | `'true'` |

## Common mistakes

**Quotes around a path.** `"tag"` is a text and `tag` is an element. Functions
that need nodes don't accept a text:

| Example | Gives |
| :--- | :--- |
| `string-join(//tag, ", ")` | `'sale, new, sale'` |
| `string-join("tag", ", ")` | `''` |
| `count("tag")` | `NaN` |

**`//` inside an array.** It searches the whole document, not the current item.
Use `tag` for a child and `.//tag` for any element inside the item:

| Example | Gives |
| :--- | :--- |
| `["//item", "string-join(tag, \" \")"]` | `['sale new', 'sale']` |
| `["//item", "string-join(.//tag, \" \")"]` | `['sale new', 'sale']` |
| `["//item", "string-join(//tag, \" \")"]` | `['sale new sale', 'sale new sale']` |

**Invalid expressions don't throw.** The whole expression gives an empty result:
`''`, `NaN`, `false` or `[]`, depending on its type. A path that finds nothing
only leaves its own part empty:

| Example | Gives |
| :--- | :--- |
| `concat("Tag: ", //missing)` | `'Tag: '` |
| `concat("Tag: ", unknown(//tag))` | `''` |
| `concat("Tag: ", //tag[)` | `''` |

## What is missing

Other XPath 2.0 functions are not available, and neither is syntax such as
`if (…) then … else …` or `for $x in …`. These are easier in JavaScript, after the
transform:

| XPath 2.0 | In JavaScript |
| :--- | :--- |
| `matches(name, "^Red")` | `/^Red/.test(item.name)` |
| `replace(name, " ", "-")` | `item.name.replaceAll(' ', '-')` |
| `tokenize(list, ",")` | `item.list.split(',')` |
| `current-date()`, `year-from-date(date)` | `new Date()`, `new Date(item.date).getFullYear()` |
| `reverse(//item)`, `subsequence(//item, 1, 5)` | `items.toReversed()`, `items.slice(0, 5)` |

<!-- markdownlint-configure-file
{
  "MD013": { "tables": false }
}
-->
