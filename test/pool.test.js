"use strict";

const { execFileSync } = require("child_process");
const { resolve } = require("path");
const t = require("tape");
const { transform, toJson, prettyPrint } = require("../");

const CONCURRENCY = 64;
const range = (length) => Array.from({ length }, (_, i) => i + 1);

/** Larger than the default shared XML buffer, so it takes the transfer path. */
const largeXml = (id) => `<r><id>${id}</id>${"<x>0123456789</x>".repeat(12000)}</r>`;

function runScript(source, env) {
	return execFileSync(process.execPath, ["-e", source], {
		cwd: resolve(__dirname, ".."),
		env: { ...process.env, ...env },
		encoding: "utf8",
		timeout: 20000,
	});
}

t.test("pool drains queued tasks once warm workers are all busy", { timeout: 20000 }, async (t) => {
	for (let round = 0; round < 3; round++) {
		const results = await Promise.all(
			range(CONCURRENCY).map((id) => transform(`<a>${id}</a>`, { id: "a" })),
		);
		t.deepEqual(
			results.map((result) => result.id),
			range(CONCURRENCY).map(String),
			`round ${round + 1} settles every task with its own result`,
		);
	}
	t.end();
});

t.test("concurrent large XML strings do not share a buffer", { timeout: 20000 }, async (t) => {
	const results = await Promise.all(
		range(CONCURRENCY).map((id) => transform(largeXml(id), { id: "r/id" })),
	);
	t.deepEqual(
		results.map((result) => result.id),
		range(CONCURRENCY).map(String),
	);
	t.end();
});

t.test("concurrent results larger than the shared result buffer", { timeout: 20000 }, async (t) => {
	const xml = `<r>${'<i a="1"/>'.repeat(17000)}</r>`;
	const results = await Promise.all(range(4).map(() => toJson(xml)));
	t.deepEqual(
		results.map((result) => result.r.i.length),
		[17000, 17000, 17000, 17000],
	);
	t.end();
});

t.test(
	"a task that cannot be sent does not take its worker out of the pool",
	{ timeout: 20000 },
	async (t) => {
		const bad = range(CONCURRENCY).map(() =>
			prettyPrint("<a/>", { indentSize: 2, callback() {} }),
		);
		// Whether these reject depends on the implementation: only a worker needs cloneable options.
		await Promise.allSettled(bad);
		const results = await Promise.all(
			range(CONCURRENCY).map((id) => transform(`<a>${id}</a>`, { id: "a" })),
		);
		t.equal(results.length, CONCURRENCY, "later tasks still complete");
		t.end();
	},
);

const script = `
	const { transform } = require('./');
	const xml = (id) => '<r><id>' + id + '</id>' + '<x>0123456789</x>'.repeat(12000) + '</r>';
	Promise.all([1, 2, 3, 4, 5, 6].map((id) => transform(xml(id), { id: 'r/id' })))
		.then((results) => console.log(results.map((result) => result.id).join()));
`;

for (const [name, env] of [
	["default settings", {}],
	["a pool smaller than the load", { CAMARO_POOL_SIZE: "2" }],
	["shared memory disabled", { CAMARO_SAB_IPC: "0" }],
	["a single thread", { CAMARO_FORCE_SINGLE_THREAD: "true" }],
	["workers that never idle out", { CAMARO_IDLE_TIMEOUT: "Infinity" }],
]) {
	t.test(`a script finishes and exits by itself with ${name}`, (t) => {
		const started = Date.now();
		t.equal(runScript(script, env).trim(), "1,2,3,4,5,6");
		t.ok(Date.now() - started < 8000, "warm workers do not hold the process open");
		t.end();
	});
}
