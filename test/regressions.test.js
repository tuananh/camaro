const t = require("tape");
const { transform } = require("../");

t.test("attribute axes do not use the owner element", async (t) => {
	const xml = '<root><m id="x">1</m></root>';
	const result = await transform(xml, {
		filtered: 'string-join(//@*[@id], "|")',
		selfName: 'string-join(//@id/self::id, "|")',
		selfNode: 'string-join(//@id/self::node(), "|")',
		child: 'string-join(//@id/child::*, "|")',
		attributes: 'string-join(//@id/attribute::*, "|")',
		raw: "raw(//@id)",
	});
	t.equal(result.filtered, "");
	t.equal(result.selfName, "");
	t.equal(result.selfNode, "x");
	t.equal(result.child, "");
	t.equal(result.attributes, "");
	t.equal(result.raw, "");
	t.end();
});

t.test("following and preceding axes from the root and attributes", async (t) => {
	const root = await transform("<root><a>one</a><b>two</b></root>", {
		preceding: 'string-join(./preceding::node(), "|")',
		following: 'string-join(./following::node(), "|")',
	});
	t.equal(root.preceding, "");
	t.equal(root.following, "");

	const following = await transform('<root><a id="x"><b>inner</b></a><c>after</c></root>', {
		element: "string(//@id/following::c)",
		text: 'string-join(//@id/following::text(), "|")',
	});
	t.equal(following.element, "after");
	t.equal(following.text, "inner|after");

	const preceding = await transform('<root><a>before</a><b id="x"><c>inner</c></b></root>', {
		element: "string(//@id/preceding::a)",
		text: 'string-join(//@id/preceding::text(), "|")',
	});
	t.equal(preceding.element, "before");
	t.equal(preceding.text, "before");
	t.end();
});

t.test("XPath number conversion matches pugixml formatting", async (t) => {
	const result = await transform("<root/>", {
		small: "string(number('0.0000001'))",
		large: "string(number('12345678901234567890'))",
		positiveInfinity: "number(1 div 0)",
		negativeInfinity: "number(-1 div 0)",
		nan: "number(0 div 0)",
		infinityText: "string(1 div 0)",
	});
	t.equal(result.small, "0.0000001");
	t.equal(result.large, "12345678901234570000");
	t.equal(result.positiveInfinity, Infinity);
	t.equal(result.negativeInfinity, -Infinity);
	t.ok(Number.isNaN(result.nan));
	t.equal(result.infinityText, "Infinity");
	t.end();
});

t.test("string-join joins nested element text in document order", async (t) => {
	const nested = await transform("<n><m>x<i>1</i>y</m><m>z<i>2</i>w</m><m>q<i>3</i>k</m></n>", {
		joined: "string-join(/n/m)",
		delimiter: 'string-join(/n/m, ", ")',
		rawAndCase: "concat(raw(/n/m/i), upper-case(string-join(/n/m)))",
	});
	t.equal(nested.joined, "x1yz2wq3k");
	t.equal(nested.delimiter, "x1y, z2w, q3k");
	t.equal(nested.rawAndCase, "<i>1</i>\nX1YZ2WQ3K");

	const ordered = await transform("<root><m><_u>1</_u>Tiếng Việt</m><m>a</m></root>", {
		joined: 'string-join(.//text()/.., "0")',
	});
	t.equal(ordered.joined, "1Tiếng Việt010a");
	t.end();
});
