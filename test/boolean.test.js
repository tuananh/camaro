const t = require("tape");
const { transform } = require("../");

const xml = `<r>
	<b>x</b><b>y</b><c>x</c><n>1.0</n>
	<m>x<i>y</i></m><d>x<![CDATA[y]]></d><e/><w> x </w><k>a=b</k><f>&lt;1&gt;</f><t>true</t>
</r>`;

const cases = [
	['b = "x"', true],
	['b = "y"', true],
	['b = "z"', false],
	["b='y'", true],
	['b  =  "y" ', true],
	['"y" = b', true],
	['b != "x"', true],
	['c != "x"', false],
	["n = 1", true],
	["n >= 1", true],
	["n <= 0", false],
	["b = c", true],
	['* = "y"', true],
	['b[2] = "y"', true],
	['b[1] = "y"', false],
	['c = "z" or b = "x"', true],
	['c = "x" and b = "z"', false],
	['m = "xy"', true],
	['m = "x"', false],
	['d = "xy"', true],
	['e = ""', true],
	['e != ""', false],
	['missing = ""', false],
	['w = " x "', true],
	['w = "x"', false],
	['k = "a=b"', true],
	['f = "<1>"', true],
	['t = "true"', true],
	["t = true()", true],
];

t.test("boolean() comparisons follow XPath 1.0", async (t) => {
	for (const [expression, expected] of cases) {
		const [relative] = await transform(xml, ["r", { value: `boolean(${expression})` }]);
		t.equal(relative.value, expected, `boolean(${expression})`);

		const predicate = await transform(xml, { value: `boolean(r[${expression}])` });
		t.equal(predicate.value, expected, `boolean(r[${expression}])`);
	}
	t.end();
});

t.test("boolean() accepts unquoted true and false as text", async (t) => {
	const source = "<r><i><on>true</on></i><i><on>false</on></i><i/></r>";
	const flags = { yes: "boolean(on = true)", no: "boolean( on=false )" };
	const expected = [
		{ yes: true, no: false },
		{ yes: false, no: true },
		{ yes: false, no: false },
	];
	t.deepEqual(await transform(source, ["r/i", flags]), expected);

	// The extra XPath expression takes camaro-ts off its streaming path.
	const results = await transform(source, [
		"r/i",
		{ ...flags, position: "count(preceding-sibling::i)" },
	]);
	t.deepEqual(
		results,
		expected.map((item, position) => ({ ...item, position })),
	);
	t.end();
});

t.test("boolean() compares the context node", async (t) => {
	t.deepEqual(await transform("<r><b>x</b><b>y</b></r>", ["r/b", 'boolean(. = "y")']), [
		false,
		true,
	]);
	t.end();
});

t.test("boolean() comparisons stay within their own array item", async (t) => {
	const items =
		"<r><i><b>y</b></i><i><b>x</b></i><i/><i><b>x</b><b>y</b></i><i><j><b>y</b></j></i></r>";
	t.deepEqual(await transform(items, ["r/i", { y: 'boolean(b = "y")', first: "b" }]), [
		{ y: true, first: "y" },
		{ y: false, first: "x" },
		{ y: false, first: "" },
		{ y: true, first: "x" },
		{ y: false, first: "" },
	]);
	t.end();
});
