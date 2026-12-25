# Examples

- [A list of objects](#a-list-of-objects)
- [Lists inside a list](#lists-inside-a-list)
- [Fields of a parent element](#fields-of-a-parent-element)
- [Only some elements](#only-some-elements)
- [Totals](#totals)
- [Unique values](#unique-values)
- [A default value](#a-default-value)
- [Namespaces](#namespaces)
- [The XML of an element](#the-xml-of-an-element)

Every example starts with `import { transform } from 'camaro'`. All functions are
listed in [FUNCTIONS.md](../FUNCTIONS.md).

## A list of objects

Paths inside the second part start from each matching element. Use a string
instead of an object to get a plain list.

```js
const xml = `
<users>
    <user id="1"><name>An</name><active>true</active></user>
    <user id="2"><name>Bình</name><active>false</active></user>
</users>`

const result = await transform(xml, {
    users: ['users/user', {
        id: 'number(@id)',
        name: 'name',
        active: 'boolean(active = "true")'
    }],
    names: ['users/user', 'name']
})

console.log(result)
```

```js
{
  users: [
    { id: 1, name: 'An', active: true },
    { id: 2, name: 'Bình', active: false }
  ],
  names: [ 'An', 'Bình' ]
}
```

## Lists inside a list

```js
const xml = `
<menu>
    <group name="Drinks"><dish>Tea</dish><dish>Coffee</dish></group>
    <group name="Soups"><dish>Phở</dish></group>
    <group name="Desserts"/>
</menu>`

const result = await transform(xml, ['menu/group', {
    name: '@name',
    dishes: ['dish', '.']
}])

console.log(result)
```

```js
[
  { name: 'Drinks', dishes: [ 'Tea', 'Coffee' ] },
  { name: 'Soups', dishes: [ 'Phở' ] },
  { name: 'Desserts', dishes: [] }
]
```

## Fields of a parent element

`../` goes up one level and `../../` goes up two. `ancestor::menu` goes up to the
`menu` element, however far that is.

```js
const xml = `
<menu name="Lunch" currency="VND">
    <group name="Drinks"><dish>Tea</dish><dish>Coffee</dish></group>
    <group name="Soups"><dish>Phở</dish></group>
</menu>`

const result = await transform(xml, ['//dish', {
    dish: '.',
    group: '../@name',
    count: 'count(../dish)',
    currency: '../../@currency',
    menu: 'ancestor::menu/@name'
}])

console.log(result)
```

```js
[
  { dish: 'Tea', group: 'Drinks', count: 2, currency: 'VND', menu: 'Lunch' },
  { dish: 'Coffee', group: 'Drinks', count: 2, currency: 'VND', menu: 'Lunch' },
  { dish: 'Phở', group: 'Soups', count: 1, currency: 'VND', menu: 'Lunch' }
]
```

## Only some elements

Put a condition in `[ ]`.

```js
const xml = `
<shop>
    <item type="book"><name>Dune</name><price>12</price></item>
    <item type="book"><name>Emma</name><price>8</price></item>
    <item type="game"><name>Chess</name><price>20</price><sale/></item>
</shop>`

const result = await transform(xml, {
    books: ['//item[@type = "book"]', 'name'],
    from10: ['//item[price >= 10]', 'name'],
    onSale: ['//item[sale]', 'name'],
    withE: ['//item[contains(lower-case(name), "e")]', 'name'],
    first: '//item[1]/name',
    last: '//item[last()]/name'
})

console.log(result)
```

```js
{
  books: [ 'Dune', 'Emma' ],
  from10: [ 'Dune', 'Chess' ],
  onSale: [ 'Chess' ],
  withE: [ 'Dune', 'Emma', 'Chess' ],
  first: 'Dune',
  last: 'Chess'
}
```

## Totals

```js
const xml = `
<orders>
    <order id="A"><line qty="2">10</line><line qty="1">5.5</line></order>
    <order id="B"><line qty="3">4</line></order>
</orders>`

const result = await transform(xml, {
    orders: ['orders/order', {
        id: '@id',
        lines: 'count(line)',
        quantity: 'sum(line/@qty)',
        highest: 'max(line)'
    }],
    average: 'avg(//line)',
    severalOrders: 'count(//order) > 1'
})

console.log(result)
```

```js
{
  orders: [
    { id: 'A', lines: 2, quantity: 3, highest: 10 },
    { id: 'B', lines: 1, quantity: 3, highest: 4 }
  ],
  average: 6.5,
  severalOrders: true
}
```

## Unique values

```js
const xml = `
<posts>
    <post><tag>xml</tag><tag>node</tag></post>
    <post><tag>node</tag><tag>json</tag></post>
</posts>`

const result = await transform(xml, {
    tags: ['distinct-values(//tag)', '.'],
    text: 'string-join(distinct-values(//tag), ", ")',
    count: 'count(distinct-values(//tag))'
})

console.log(result)
```

```js
{ tags: [ 'xml', 'node', 'json' ], text: 'xml, node, json', count: 3 }
```

## A default value

A missing or empty element gives `''`, so the simplest way is to add the default
in JavaScript:

```js
const xml = '<items><item>hello</item><item/><item>world</item></items>'

const items = await transform(xml, ['items/item', '.'])

console.log(items.map((item) => item || 'nothing'))
```

```js
[ 'hello', 'nothing', 'world' ]
```

XPath 1.0 has no `if`, but the template can do it too. `substring()` takes the
whole default if the element is empty, and none of it otherwise:

```js
const xml = '<items><item>hello</item><item/><item>world</item></items>'

const withDefault = (path, text) =>
    `concat(${path}, substring("${text}", 1, number(string(${path}) = "") * ${text.length}))`

console.log(await transform(xml, ['items/item', withDefault('.', 'nothing')]))
```

```js
[ 'hello', 'nothing', 'world' ]
```

## Namespaces

Use the prefix as it is written in the document, or match on the local name to
ignore it.

```js
const xml = '<s:feed xmlns:s="urn:example"><s:title>News</s:title></s:feed>'

const result = await transform(xml, {
    withPrefix: 's:feed/s:title',
    anyPrefix: '//*[local-name() = "title"]'
})

console.log(result)
```

```js
{ withPrefix: 'News', anyPrefix: 'News' }
```

## The XML of an element

`raw()` formats the XML, so line breaks and spaces may differ from the document.

```js
const xml = '<items><item id="1"><b>hello</b></item><item id="2"/></items>'

const result = await transform(xml, {
    text: 'items/item',
    xml: 'raw(items/item)',
    all: ['items/item', 'raw()']
})

console.log(result)
```

```js
{
  text: 'hello',
  xml: '<item id="1">\n\t<b>hello</b>\n</item>\n',
  all: [ '<item id="1">\n\t<b>hello</b>\n</item>\n', '<item id="2" />\n' ]
}
```
