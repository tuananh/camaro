const t = require("tape");
const { transform } = require("../");

const xml = `<r file="report.xml" blank="">
	<v>10</v><v>-3</v><v>9.5</v>
	<neg>-2</neg><neg>-7</neg>
	<bad>1</bad><bad>x</bad><bad>3</bad>
	<none/>
	<g><n>4</n><n>2</n></g><g/>
	<name>Phòng</name>
</r>`;

// NaN is not equal to itself in a plain comparison.
async function check(t, cases) {
	const template = Object.fromEntries(cases.map(([path]) => [path, path]));
	const result = await transform(xml, template);
	for (const [path, expected] of cases) t.ok(Object.is(result[path], expected), path);
}

t.test("ends-with()", async (t) => {
	await check(t, [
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
	await check(t, [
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
	await check(t, [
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

t.test("string-length() gives a number", async (t) => {
	await check(t, [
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

t.test("functions with a true or false result give booleans", async (t) => {
	await check(t, [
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
	await check(t, [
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
	]);
	t.end();
});
