const t = require("tape");
const { transform } = require("../");
const { check } = require("./helpers");

const xml = `<r file="report.xml" blank="">
	<v>10</v><v>-3</v><v>9.5</v>
	<neg>-2</neg><neg>-7</neg>
	<bad>1</bad><bad>x</bad><bad>3</bad>
	<none/>
	<g><n>4</n><n>2</n></g><g/>
	<name>Phòng</name>
</r>`;

t.test("ends-with()", async (t) => {
	await check(t, xml, [
		["ends-with(r/@file, '.xml')", true],
		["ends-with(r/@file, 'report')", false],
		["ends-with(r/name, 'òng')", true],
		["ends-with('abab', 'ab')", true],
		["ends-with('b', 'ab')", false],
		["ends-with('a', '')", true],
		["ends-with('', 'a')", false],
		["ends-with(r/missing, '')", true],
		["boolean(ends-with(r/@file, '.xml'))", true],
		["string(ends-with(r/@file, '.xml'))", "true"],
		["count(r/*[ends-with(name(), 'e')])", 2],
	]);
	t.end();
});

t.test("exists() and empty() only look at the presence of nodes", async (t) => {
	await check(t, xml, [
		["exists(r/v)", true],
		["exists(r/none)", true],
		["exists(r/@blank)", true],
		["exists(r/missing)", false],
		["empty(r/v)", false],
		["empty(r/none)", false],
		["empty(r/@blank)", false],
		["empty(r/missing)", true],
		["exists(r/missing | r/v)", true],
		["boolean(exists(r/v))", true],
		["string(empty(r/v))", "false"],
		["exists(r/v) and empty(r/missing)", true],
		["exists(r/v) and empty(r/v)", false],
		["count(r/g[empty(n)])", 1],
	]);
	t.end();
});

t.test("abs(), min(), max() and avg() give numbers", async (t) => {
	await check(t, xml, [
		["abs(-3.5)", 3.5],
		["abs(r/v[2])", 3],
		["abs(r/bad[2])", NaN],
		["abs(r/missing)", NaN],
		["min(r/v)", -3],
		["max(r/v)", 10],
		["avg(r/v)", 5.5],
		["max(r/neg)", -2],
		["min(r/v | r/neg)", -7],
		["max(r/v) - min(r/v)", 13],
		["number(max(r/v))", 10],
		["string(max(r/v))", "10"],
		["min(r/bad)", NaN],
		["max(r/bad)", NaN],
		["avg(r/bad)", NaN],
		["min(r/missing)", NaN],
		["max(r/missing)", NaN],
		["avg(r/missing)", NaN],
	]);
	t.end();
});

t.test("round() takes a number of decimals", async (t) => {
	await check(t, xml, [
		["round(12.345, 2)", 12.35],
		["round(12.345, 1)", 12.3],
		["round(12.345, 5)", 12.345],
		["round(1.005, 2)", 1.01],
		["round(1.255, 2)", 1.26],
		["round(0.1 + 0.2, 2)", 0.3],
		["round(9.999, 2)", 10],
		["round(0.04, 1)", 0],
		["round(7.5, 0)", 8],
		["round(-1.25, 1)", -1.2],
		["round(-1.251, 1)", -1.3],
		["round(1250, -2)", 1300],
		["round(60, -3)", 0],
		["round(avg(r/v), 0)", 6],
		["round(sum(r/v) div 7, 3)", 2.357],
		["round(12.345, 2) * 2", 24.7],
		["round(12.345, 2) > 12", true],
		["string(round(2.5, 2))", "2.5"],
		["round(r/missing, 2)", NaN],
		["round(1.5, 'x')", NaN],
		["round(7.4)", 7],
		["round(1, 2, 3)", NaN],
	]);
	t.end();
});

t.test("distinct-values() keeps the first node of every value", async (t) => {
	const tags = `<r><t k="x">b</t><t k="y">a</t><t k="x">b</t>
		<g><t k="z">a<i>c</i></t><t>ac</t><t/><t/></g><g><t>a</t></g></r>`;
	const result = await transform(tags, {
		siblings: ["distinct-values(r/t)", "."],
		all: ["distinct-values(//t)", "string(.)"],
		attributes: ["distinct-values(//@k)", "string(.)"],
		objects: ["distinct-values(r/t)", { text: ".", key: "@k" }],
		inItems: ["r/g", { tags: ["distinct-values(t)", "string(.)"] }],
		union: ["distinct-values(r/g/t | r/t)", "string(.)"],
		none: ["distinct-values(r/missing)", "."],
		invalid: ["distinct-values('a')", "."],
		first: "distinct-values(//t)",
		second: "string(distinct-values(//t)[2])",
		child: "string(distinct-values(//t)/i)",
		joined: "string-join(distinct-values(r/t), ', ')",
		count: "count(distinct-values(//t))",
		exists: "exists(distinct-values(r/missing))",
	});
	t.deepEqual(result, {
		siblings: ["b", "a"],
		all: ["b", "a", "ac", ""],
		attributes: ["x", "y", "z"],
		objects: [
			{ text: "b", key: "x" },
			{ text: "a", key: "y" },
		],
		inItems: [{ tags: ["ac", ""] }, { tags: ["a"] }],
		union: ["b", "a", "ac", ""],
		none: [],
		invalid: [],
		first: "b",
		second: "a",
		child: "c",
		joined: "b, a",
		count: 4,
		exists: false,
	});
	t.end();
});

t.test("position() and last() give numbers", async (t) => {
	await check(t, xml, [
		["position()", 1],
		["last()", 1],
		["string(r/v[position() = 2])", "-3"],
		["string(r/v[last()])", "9.5"],
	]);
	t.deepEqual(await transform(xml, ["r/v", "position()"]), [1, 1, 1]);
	t.end();
});

t.test("string-length() gives a number", async (t) => {
	await check(t, xml, [
		["string-length(r/@file)", 10],
		["string-length(r/name)", 5],
		["string-length(r/missing)", 0],
		["string-length('a😀')", 2],
		["string-length(r/name) + 1", 6],
		["string(string-length(r/name))", "5"],
		["string-length('a', 'b')", NaN],
	]);
	t.end();
});

t.test("comparisons that start with a number function give booleans", async (t) => {
	await check(t, xml, [
		["count(r/v) = 3", true],
		["count(r/v) != 3", false],
		["count(r/v)>3", false],
		["count(r/v) >= 3 and count(r/g) = 2", true],
		["count(r/missing) or count(r/v)", true],
		["sum(r/v) < 0", false],
		["string-length(r/name) > 1", true],
		["string-length(r/name) = 1", false],
		["position() = 1", true],
		["last() > 1", false],
		["max(r/v) = 10", true],
		["max(r/missing) = 1", false],
		["number(r/v) > 5", true],
		["number(r/v) = number(r/v[2])", false],
		["count(r/v) + 1", 4],
		["count(r/v[. > 5])", 2],
		["count(r/v[. = 10 or . < 0]) * 2", 4],
		["count(r/*[name() = 'v'])", 3],
		["number(r/v = 10)", 1],
		["number(count(r/v) = 3)", 1],
		["string(count(r/v) = 3)", "true"],
		["boolean(count(r/v) = 3)", true],
		["count('a') = 1", NaN],
	]);
	t.deepEqual(await transform(xml, ["r/g", { some: "count(n) > 0" }]), [
		{ some: true },
		{ some: false },
	]);
	t.end();
});

t.test("expressions that start with number() or boolean() keep their type", async (t) => {
	await check(t, xml, [
		["number(r/v) * 2", 20],
		["number(r/v) + 1", 11],
		["number(r/v) div 4", 2.5],
		["number(r/v) - number(r/v[2])", 13],
		["number(r/v)*(r/v[2])", -30],
		["number(r/v) ", 10],
		["number(r/missing) + 1", NaN],
		["number('a', 1) * 2", NaN],
		["boolean(r/v) and r/name", true],
		["boolean(r/missing) or r/name", true],
		["boolean(r/missing) and r/name", false],
		["boolean(r/v) ", true],
		["boolean(r/v = '10') and (r/name = 'x')", false],
		["boolean('a', 1) and r/v", false],
	]);
	t.end();
});

t.test("functions with a true or false result give booleans", async (t) => {
	await check(t, xml, [
		["not(r/missing)", true],
		["not(r/v)", false],
		["true()", true],
		["false()", false],
		["contains(r/@file, 'port')", true],
		["contains(r/@file, 'pdf')", false],
		["starts-with(r/@file, 'report')", true],
		["starts-with(r/@file, 'xml')", false],
		["lang('vi')", false],
		["not(r/missing) and contains(r/@file, 'pdf')", false],
		["string(not(r/v))", "false"],
		["concat(true(), '')", "true"],
	]);
	t.end();
});

t.test("the functions work inside array items", async (t) => {
	const result = await transform(xml, ["r/g", { max: "max(n)", has: "exists(n)" }]);
	t.deepEqual(result, [
		{ max: 4, has: true },
		{ max: NaN, has: false },
	]);
	t.end();
});

t.test("elements named like the functions are still paths", async (t) => {
	const result = await transform("<r><min>1</min><empty>x</empty></r>", {
		min: "r/min",
		number: "number(r/min)",
		empty: "r/empty",
	});
	t.deepEqual(result, { min: "1", number: 1, empty: "x" });
	t.end();
});

t.test("wrong arguments make the expression invalid", async (t) => {
	await check(t, xml, [
		["ends-with('a')", false],
		["exists('a')", false],
		["empty('')", false],
		["exists()", false],
		["abs()", NaN],
		["abs(1, 2)", NaN],
		["min(1)", NaN],
		["max('a')", NaN],
		["avg(1)", NaN],
		["max(r/v, r/neg)", NaN],
		["count('a')", NaN],
		["sum(1)", NaN],
		["concat('ok', count('a'))", ""],
		["concat('ok', string-join('a'))", ""],
		["concat('ok', raw(1))", ""],
		["concat('ok', name('a'))", ""],
	]);
	t.end();
});
