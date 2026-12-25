# camaro

[![npm](https://img.shields.io/npm/v/camaro)](https://www.npmjs.com/package/camaro)
[![downloads](https://img.shields.io/npm/dm/camaro)](https://www.npmjs.com/package/camaro)
[![CI](https://github.com/tuananh/camaro/actions/workflows/ci.yaml/badge.svg)](https://github.com/tuananh/camaro/actions/workflows/ci.yaml)
[![license](https://img.shields.io/npm/l/camaro)](LICENSE)

> camaro is a Node.js library that transforms XML to JSON, using
> [pugixml](https://pugixml.org), one of the fastest XML parsers around, compiled
> to WebAssembly.

Describe the output you want with a template of
[XPath](https://developer.mozilla.org/en-US/docs/Web/XPath) expressions, and
camaro reads only those fields.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="intro-dark.png">
  <img alt="An XML document, a template and the resulting object" src="intro.png">
</picture>

- **Fast on large documents.** Only the fields in the template are turned into
  JavaScript values.
- **Nothing to compile.** The package has no native addon and no runtime
  dependencies, and works on Linux, macOS and Windows.
- **Uses all your cores.** Concurrent calls are spread over a pool of worker
  threads.
- **Typed results.** The TypeScript type of the result is inferred from the
  template.

## Installation

```sh
npm install camaro
```

camaro needs Node.js 20 or later.

## Quick start

```js
import { transform } from 'camaro'

const xml = `
<players>
    <player jerseyNumber="10">
        <name>wayne rooney</name>
        <isRetired>false</isRetired>
        <yearOfBirth>1985</yearOfBirth>
    </player>
    <player jerseyNumber="7">
        <name>eric cantona</name>
        <isRetired>true</isRetired>
        <yearOfBirth>1966</yearOfBirth>
    </player>
</players>`

const players = await transform(xml, ['players/player', {
    name: 'title-case(name)',
    jerseyNumber: 'number(@jerseyNumber)',
    yearOfBirth: 'number(yearOfBirth)',
    isRetired: 'boolean(isRetired = "true")'
}])

console.log(players)
```

```js
[
  {
    name: 'Wayne Rooney',
    jerseyNumber: 10,
    yearOfBirth: 1985,
    isRetired: false
  },
  {
    name: 'Eric Cantona',
    jerseyNumber: 7,
    yearOfBirth: 1966,
    isRetired: true
  }
]
```

With CommonJS, use `const { transform } = require('camaro')`.

## Templates

A template has the same shape as the output you want:

| Template | Output |
| :--- | :--- |
| `'path/to/node'` | The text of the first matching node, or `''` if there is none |
| `{ key: template }` | An object |
| `['path', template]` | An array with one item per matching node; paths inside `template` start from that node, except those starting with `/` |
| `'#text'` | The constant `text` |
| `''` | An empty string |

The top level of a template must be an object or an array.

Inside an array, `../` goes up to the parent, so each item can also have fields
from outside it: `../@id` is an attribute of the parent, and `../../name` is two
levels up. See [an example](examples/README.md#fields-of-a-parent-element).

### Functions

Expressions are XPath 1.0 with more functions, and give a string unless they
start with a function that gives another type. The most useful ones:

| Expression | Result |
| :--- | :--- |
| `number(price)` | A number, or `NaN` if there is no matching node or its text is not a number |
| `boolean(active = "true")` | `true` or `false` |
| `count(//item)`, `sum(//price)`, `max(//price)` | A number |
| `string-join(//tag, ", ")` | The text of all matching nodes, joined |
| `['distinct-values(//tag)', '.']` | Every distinct text |

[FUNCTIONS.md](FUNCTIONS.md) lists all of them, with result types and common
mistakes. [examples](examples/README.md) has templates for lists, conditions,
totals, default values, namespaces and more. There is also a
[blog post](https://mdleom.com/blog/2020/01/20/how-to-use-camaro-xml/) by Ming
Di Leom.

## API

All functions are asynchronous. `xml` can be a non-empty string, `Buffer`,
`Uint8Array` or `ArrayBuffer`.

### `transform(xml, template)`

Returns the data described by the template.

An invalid `xml` or `template` argument throws a `TypeError`, but malformed XML
and invalid XPath expressions **don't throw**: they give empty results. Validate
the output if you don't control the input.

### `toJson(xml)`

Converts the whole document, without a template. Attributes are in `$`, text
next to attributes or child elements is in `_text`, and repeated elements become
arrays.

```js
import { toJson } from 'camaro'

const book = '<book id="1"><title>Dune</title><tag>a</tag><tag>b</tag></book>'

console.log(await toJson(book))
// { book: { '$': { id: '1' }, title: 'Dune', tag: [ 'a', 'b' ] } }
```

### `prettyPrint(xml, options?)`

Returns the formatted XML. `indentSize` is the number of spaces per level (2 by
default).

```js
import { prettyPrint } from 'camaro'

const compact = '<book><title>Dune</title></book>'

console.log(await prettyPrint(compact, { indentSize: 4 }))
// <book>
//     <title>Dune</title>
// </book>
```

### `destroy()`

Waits for pending work and stops the worker threads. You rarely need it, because
idle workers don't keep the process alive.

## Configuration

Set these environment variables before camaro is loaded:

| Variable | Default | Description |
| :--- | :--- | :--- |
| `CAMARO_POOL_SIZE` | 1.5 × available CPUs | Maximum number of worker threads |
| `CAMARO_IDLE_TIMEOUT` | `10000` | Milliseconds before an idle worker stops, or `Infinity` |
| `CAMARO_FORCE_SINGLE_THREAD` | `false` | Set to `true` to run everything on the main thread |

A call made while no other is running stays on the main thread, because moving
it to a worker would cost more than it saves. The pool is used for concurrent
calls.

## Benchmark

Extracting hotel data from a 60 KB response of the Expedia API, on an Apple M4
with Node.js 26:

| Library | Average time | Compared to camaro |
| :--- | :--- | :--- |
| **camaro** | **57 µs** | |
| camaro-ts | 68 µs | 1.2× slower |
| txml | 181 µs | 3.1× slower |
| xml-js | 878 µs | 15× slower |
| fast-xml-parser | 996 µs | 17× slower |
| xml2js | 1,140 µs | 20× slower |

This is not a like-for-like comparison: camaro reads only the fields in the
template, while the other libraries convert the whole document. That is also the
reason to use it when you need only part of a large document. For small
documents, a pure JavaScript parser may be just as good.

Run it yourself with the scripts in [benchmark](benchmark/).

## camaro-ts

[camaro-ts](ts/) is a port to plain TypeScript with the same API and templates,
for environments where WebAssembly is not an option:

```sh
npm install camaro-ts
```

## Used by

- [NodeRSSBot](https://github.com/fengkx/NodeRSSBot)
- [hexo-migrator-wordpress](https://github.com/hexojs/hexo-migrator-wordpress)
- [hexo-migrator-rss](https://github.com/hexojs/hexo-migrator-rss)

## Deployment

camaro loads `dist/camaro.wasm` at run time. If you bundle your app or copy only
some of its files, include that file too.

## Similar projects

- [cruftless](https://github.com/wspringer/cruftless) has a template engine that
  may be more powerful than camaro's XPath templates.

## Contributing

Bug reports and pull requests are welcome. See
[CONTRIBUTING.md](CONTRIBUTING.md) to set up a development environment.

[![Stargazers over time](https://starchart.cc/tuananh/camaro.svg)](https://starchart.cc/tuananh/camaro)

## License

[MIT](LICENSE)

<!-- markdownlint-configure-file
{
  "MD013": { "tables": false },
  "MD033": { "allowed_elements": ["picture", "source", "img"] }
}
-->
