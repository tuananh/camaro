const t = require("tape");
const { transform } = require("../");

// Simple paths are evaluated without the XPath engine, and have to give the
// same result as the XPath expression.

t.test("a path looks into every matching parent", async (t) => {
	const xml = '<r><a/><a><b>B</b></a><a><b>C</b></a><at/><at k="5"/><at k="6"/></r>';
	const result = await transform(xml, {
		text: "r/a/b",
		absolute: "/r/a/b",
		attribute: "r/at/@k",
		number: "number(r/at/@k)",
		missing: "r/a/c",
		missingNumber: "number(r/a/c)",
		item: ["r", { text: "a/b", attribute: "at/@k", number: "number(at/@k)" }],
		// needs the DOM evaluator in camaro-ts
		xpath: ["r", { text: "a/b", attribute: "at/@k", count: "count(a)" }],
	});
	t.deepEqual(result, {
		text: "B",
		absolute: "B",
		attribute: "5",
		number: 5,
		missing: "",
		missingNumber: NaN,
		item: [{ text: "B", attribute: "5", number: 5 }],
		xpath: [{ text: "B", attribute: "5", count: 3 }],
	});
	t.end();
});

t.test("the text of an element includes all of its descendants", async (t) => {
	const xml =
		"<r><c>x<d>y</d>z</c><h><i>in</i></h><m>1<n>2</n>3</m><s>p<![CDATA[q]]><!-- c -->s</s></r>";
	const template = {
		mixed: "r/c",
		wrapped: "r/h",
		number: "number(r/m)",
		cdata: "r/s",
		inner: "r/c/d",
		items: ["r/c", { inner: "d" }],
	};
	const expected = {
		mixed: "xyz",
		wrapped: "in",
		number: 123,
		cdata: "pqs",
		inner: "y",
		items: [{ inner: "y" }],
	};
	t.deepEqual(await transform(xml, template), expected);
	t.deepEqual(await transform(xml, { ...template, count: "count(r/c)" }), {
		...expected,
		count: 1,
	});
	t.equal((await transform(xml, { root: "/" })).root, "xyzin123pqs");
	t.end();
});

t.test("absolute paths start from the document inside array items", async (t) => {
	const xml = '<r v="7"><y>1</y><y>5</y><g id="a"><n>g1</n></g><g id="b"><n>g2</n></g></r>';
	const item = {
		text: "/r/y",
		number: "number(/r/y)",
		attribute: "/r/@v",
		nodes: ["/r/y", "."],
		descendants: ["//n", "."],
		relative: ["n", "."],
		relativeDescendants: [".//n", "."],
	};
	const expected = {
		text: "1",
		number: 1,
		attribute: "7",
		nodes: ["1", "5"],
		descendants: ["g1", "g2"],
	};
	const elements = await transform(xml, ["r/g", item]);
	t.deepEqual(elements, [
		{ ...expected, relative: ["g1"], relativeDescendants: ["g1"] },
		{ ...expected, relative: ["g2"], relativeDescendants: ["g2"] },
	]);

	const attributes = await transform(xml, ["r/g/@id", item]);
	const none = { ...expected, relative: [], relativeDescendants: [] };
	t.deepEqual(attributes, [none, none]);

	t.deepEqual(await transform(xml, ["r/g", "/r/y"]), ["1", "1"]);
	t.deepEqual(await transform(xml, ["r/g", "number(/r/y)"]), [1, 1]);
	t.end();
});

t.test("//@name selects attributes", async (t) => {
	const xml = '<r><a id="x">1</a><a id="y">2</a></r>';
	t.deepEqual(await transform(xml, ["//@id", "string(.)"]), ["x", "y"]);
	t.deepEqual(await transform(xml, { ids: ["//@id", { id: ".", of: ".." }] }), {
		ids: [
			{ id: "x", of: "1" },
			{ id: "y", of: "2" },
		],
	});
	t.end();
});

t.test("number() follows XPath for paths", async (t) => {
	const cases = [
		["5", 5],
		["-1.5", -1.5],
		[" 12 ", 12],
		[".5", 0.5],
		["-.5", -0.5],
		["5.", 5],
		["1&#48;", 10],
		["19.99", 19.99],
		["1.50", 1.5],
		["0.1", 0.1],
		["-0.0", 0],
		["-0", 0],
		["007.5", 7.5],
		["\n3.25\t", 3.25],
		["12345678901234567890.5", 12345678901234567000],
		[`0.${"3".repeat(80)}`, 1 / 3],
		["9".repeat(400), Infinity],
		["", NaN],
		["abc", NaN],
		["12abc", NaN],
		["1e3", NaN],
		["0x10", NaN],
		["+5", NaN],
		["-", NaN],
		[".", NaN],
		["1.2.3", NaN],
		["inf", NaN],
		["Infinity", NaN],
		["nan", NaN],
	];
	for (const [text, expected] of cases) {
		const xml = `<r><v a="${text}">${text}</v></r>`;
		const result = await transform(xml, {
			text: "number(r/v)",
			attribute: "number(r/v/@a)",
			item: ["r/v", "number(@a)"],
			xpath: "number(string(r/v))",
		});
		t.deepEqual(
			result,
			{ text: expected, attribute: expected, item: [expected], xpath: expected },
			JSON.stringify(text),
		);
	}
	t.end();
});

t.test("numbers are not element names", async (t) => {
	const result = await transform("<r/>", {
		integer: "42",
		negative: "-5",
		number: "number(42)",
		negativeNumber: "number(-5)",
		doubleNegative: "number(--1)",
	});
	t.deepEqual(result, {
		integer: "42",
		negative: "-5",
		number: 42,
		negativeNumber: -5,
		doubleNegative: 1,
	});

	const names = await transform("<r><a1>x</a1><_b-2>y</_b-2></r>", {
		digit: "r/a1",
		hyphen: "r/_b-2",
	});
	t.deepEqual(names, { digit: "x", hyphen: "y" });
	t.end();
});

t.test("line endings and attribute whitespace are normalized", async (t) => {
	const xml =
		'<r><v a="1\r\n2\n3\t4\r5&#10;6">a\r\nb\rc\nd&#13;e</v><c><![CDATA[x\r\ny]]></c></r>';
	const template = { text: "r/v", attribute: "r/v/@a", cdata: "r/c" };
	const expected = { text: "a\nb\nc\nd\re", attribute: "1 2 3 4 5\n6", cdata: "x\ny" };
	t.deepEqual(await transform(xml, template), expected);
	t.deepEqual(await transform(xml, { ...template, count: "count(r/v)" }), {
		...expected,
		count: 1,
	});
	t.end();
});

t.test("camel-case() and snake-case() keep digits and split words", async (t) => {
	const cases = [
		["Room 2", "room2", "room_2"],
		["a1 b2", "a1B2", "a1_b2"],
		["the 2nd item", "the2ndItem", "the_2nd_item"],
		["Hello-World_foo", "helloWorldFoo", "hello_world_foo"],
		["_id", "id", "_id"],
		["a.b, c!", "abC", "ab_c"],
		["Phòng 2-người", "phòng2Người", "phòng_2_người"],
	];
	for (const [text, camel, snake] of cases) {
		const result = await transform("<r/>", {
			camel: `camel-case("${text}")`,
			snake: `snake-case("${text}")`,
		});
		t.deepEqual(result, { camel, snake }, text);
	}
	t.end();
});

t.test("strings of every length are complete", async (t) => {
	const lengths = [0, 1, 254, 255, 256, 257, 511, 512, 513, 3, 5000, 0, 2, 4999];
	const texts = lengths.map((length) => [..."aé😀z".repeat(length)].slice(0, length).join(""));
	const wrap = (text) => `<i>${text}</i>`;
	const result = await transform(`<r>${texts.map(wrap).join("")}</r>`, {
		joined: ["r/i", 'concat("[", ., "]")'],
		plain: ["r/i", "string(.)"],
	});
	t.deepEqual(
		result.joined,
		texts.map((text) => `[${text}]`),
	);
	t.deepEqual(result.plain, texts);

	const ascii = lengths.map((length) => "x".repeat(length));
	t.deepEqual(await transform(`<r>${ascii.map(wrap).join("")}</r>`, ["r/i", "string(.)"]), ascii);
	t.end();
});
