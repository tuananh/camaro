// Runs the examples in the Markdown files, so that they stay true.
const t = require("tape");
const fs = require("fs");
const path = require("path");
const camaro = require("../");

// Git may check the files out with CRLF on Windows.
const read = (file) =>
	fs.readFileSync(path.join(__dirname, "..", file), "utf-8").replaceAll("\r\n", "\n");
const evaluate = (code) => new Function(`return (${code})`)();
const AsyncFunction = (async () => {}).constructor;

/** The cells of every table row that has an example and its result in the last two columns. */
function exampleRows(markdown) {
	const rows = [];
	let inExamples = false;
	for (const line of markdown.split("\n")) {
		if (!line.startsWith("|")) {
			inExamples = false;
			continue;
		}
		const cells = line.split(/(?<!\\)\|/).slice(1, -1);
		if (cells.at(-1).trim() === "Gives") inExamples = true;
		else if (inExamples && !line.startsWith("| :---"))
			rows.push(
				cells.slice(-2).map((cell) => cell.trim().slice(1, -1).replaceAll("\\|", "|")),
			);
	}
	return rows;
}

t.test("the examples in FUNCTIONS.md", async (t) => {
	const markdown = read("FUNCTIONS.md");
	const xml = /```xml\n([^]*?)```/.exec(markdown)[1];
	const rows = exampleRows(markdown);
	t.ok(rows.length > 50, `${rows.length} examples`);

	for (const [example, expected] of rows) {
		const template = example.startsWith("[") ? evaluate(example) : example;
		const { value } = await camaro.transform(xml, { value: template });
		t.deepEqual(value, evaluate(expected), example);
	}
	t.end();
});

for (const file of ["README.md", "examples/README.md"]) {
	t.test(`the examples in ${file}`, async (t) => {
		// A block of code that is followed by a block with its output.
		const pairs = [...read(file).matchAll(/```js\n([^]*?)```\n\n```js\n([^]*?)```/g)];
		t.ok(pairs.length > 0, `${pairs.length} examples`);

		for (const [, code, expected] of pairs) {
			let logged;
			const run = new AsyncFunction(
				"transform",
				"console",
				code.replace(/^import .*$/gm, ""),
			);
			await run(camaro.transform, { log: (value) => (logged = value) });
			t.deepEqual(logged, evaluate(expected));
		}
		t.end();
	});
}
