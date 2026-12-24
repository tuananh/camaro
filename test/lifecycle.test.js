"use strict";

const { execFileSync } = require("child_process");
const { resolve } = require("path");
const t = require("tape");
const { transform } = require("../");

/** Runs in its own process because it destroys the pool or needs a clean heap. */
function runScript(source, env) {
	const output = execFileSync(process.execPath, ["--expose-gc", "-e", source], {
		cwd: resolve(__dirname, ".."),
		env: { ...process.env, ...env },
		encoding: "utf8",
		timeout: 30000,
	});
	return JSON.parse(output);
}

t.test("a template changed after its first use is honoured", async (t) => {
	const xml = "<r><a>1</a><b>2</b></r>";
	const template = { value: "r/a" };
	t.deepEqual(await transform(xml, template), { value: "1" });
	template.value = "r/b";
	t.deepEqual(await transform(xml, template), { value: "2" });
	t.end();
});

t.test("a script with a single call exits without destroy()", (t) => {
	const result = runScript(
		`require('./').transform('<a>1</a>', { value: 'a' }).then((result) => console.log(JSON.stringify(result)));`,
	);
	t.deepEqual(result, { value: "1" });
	t.end();
});

for (const [name, env] of [
	["default settings", {}],
	["shared memory disabled", { CAMARO_SAB_IPC: "0" }],
	["a single thread", { CAMARO_FORCE_SINGLE_THREAD: "true" }],
]) {
	t.test(`destroy() lets unfinished tasks complete with ${name}`, (t) => {
		const result = runScript(
			`
			const { transform, destroy } = require('./');
			const ids = Array.from({ length: 64 }, (_, id) => String(id));
			const run = () => ids.map((id) => transform('<a>' + id + '</a>', { id: 'a' }));
			const correct = (results) => results.every((result, i) => result.id === ids[i]);
			(async () => {
				const tasks = run();
				await destroy();
				const unfinished = correct(await Promise.all(tasks));
				const reused = correct(await Promise.all(run()));
				await destroy();
				await destroy();
				console.log(JSON.stringify({ unfinished, reused }));
			})();
			`,
			{ CAMARO_POOL_SIZE: "4", ...env },
		);
		t.ok(result.unfinished, "every task resolves with its own result");
		t.ok(result.reused, "the pool can be used again");
		t.end();
	});
}

for (const [name, concurrency] of [
	["one call at a time", 1],
	["concurrent calls", 32],
]) {
	t.test(`thousands of distinct templates stay correct and bounded with ${name}`, (t) => {
		const result = runScript(
			`
			const { transform } = require('./');
			const xml = '<r><a>1</a><b>2</b></r>';
			let next = 0;
			let wrong = 0;
			async function check() {
				const id = next++;
				const result = await transform(xml, { ['key' + id]: 'concat(r/a, "-' + id + '")', same: 'r/b' });
				if (result['key' + id] !== '1-' + id || result.same !== '2') wrong++;
			}
			async function calls(count) {
				for (let i = 0; i < count; i += ${concurrency}) await Promise.all(Array.from({ length: ${concurrency} }, check));
				gc();
				await new Promise((done) => setTimeout(done, 50));
				gc();
				return process.memoryUsage().external;
			}
			(async () => {
				const before = await calls(3200);
				const after = await calls(9600);
				console.log(JSON.stringify({ wrong, grown: after - before }));
			})();
			`,
			{ CAMARO_POOL_SIZE: "2" },
		);
		t.equal(result.wrong, 0, "every result matches its template");
		t.ok(
			result.grown < 40 * 1024 * 1024,
			`external memory stays bounded (grew by ${result.grown} bytes)`,
		);
		t.end();
	});
}
