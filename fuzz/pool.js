"use strict";
const native = require("..");
const ts = require("../ts/dist");
function rng(seed) {
	let s = seed >>> 0 || 1;
	return function () {
		s ^= s << 13;
		s >>>= 0;
		s ^= s >>> 17;
		s ^= s << 5;
		s >>>= 0;
		return s / 4294967296;
	};
}
function pick(r, a) {
	return a[Math.floor(r() * a.length)];
}
const TEXTS = [
	"one",
	"two",
	"three",
	"Tiếng Việt",
	"phòng 2 người",
	"a😀b",
	"x",
	"1",
	"2",
	"",
	"  spaced  ",
	"日本語",
];
const TAGS = ["a", "b", "item", "n", "phòng", "m"];
const EXPRS = [
	".",
	"string(.)",
	"string-length(.)",
	"upper-case(.)",
	"lower-case(.)",
	"title-case(.)",
	"camel-case(.)",
	"snake-case(.)",
	"normalize-space(.)",
	"number(.)",
	"boolean(.)",
	'concat(., "-", name())',
	"substring(., 2, 3)",
	'translate(., "abc", "xyz")',
];
function esc(s) {
	return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
function makeXml(r, big) {
	let body = "";
	const n = big ? 1200 : 1 + Math.floor(r() * 4);
	for (let i = 0; i < n; i++) {
		const tag = pick(r, TAGS);
		const attr = r() < 0.5 ? ` id="${pick(r, TEXTS)}"` : "";
		body += `<${tag}${attr}>${esc(pick(r, TEXTS))}${i}</${tag}>`;
	}
	return `<root>${body}</root>`;
}
function genTemplate(r) {
	const t = {};
	const n = 1 + Math.floor(r() * 3);
	for (let i = 0; i < n; i++) {
		const expr = pick(r, EXPRS);
		if (r() < 0.2) t["k" + i] = [pick(r, ["//*", "root/*", "//item", "//phòng"]), expr];
		else
			t["k" + i] = expr.includes(".")
				? expr.replace(
						/\./g,
						"(" + pick(r, ["//*[1]", "//@*", "root/*[1]", "//b", "//item"]) + ")",
					)
				: expr;
	}
	// unique key to force distinct template JSON where requested
	if (r() < 0.5) t["u" + Math.floor(r() * 1e9)] = "string(.)";
	return t;
}
function plain(x) {
	if (typeof x === "number" && !Number.isFinite(x)) return String(x);
	if (Array.isArray(x)) return x.map(plain);
	if (x && typeof x === "object") {
		const o = {};
		for (const k of Object.keys(x).sort()) o[k] = plain(x[k]);
		return o;
	}
	return x;
}
(async () => {
	const start = Number(process.argv[2] || 1),
		batches = Number(process.argv[3] || 40),
		batchSize = Number(process.argv[4] || 16);
	for (let b = 0; b < batches; b++) {
		const r = rng(start + b * 7919);
		const tasks = [];
		for (let i = 0; i < batchSize; i++) {
			const kind = r() < 0.25 ? "toJson" : r() < 0.35 ? "prettyPrint" : "transform";
			const xml = makeXml(r, r() < 0.2);
			const tpl = kind === "transform" ? genTemplate(r) : null;
			tasks.push({ kind, xml, tpl });
		}
		const expected = [];
		for (const task of tasks) {
			let v;
			try {
				if (task.kind === "transform")
					v = await ts.transform(Buffer.from(task.xml), task.tpl);
				else if (task.kind === "toJson") v = await ts.toJson(Buffer.from(task.xml));
				else v = await ts.prettyPrint(Buffer.from(task.xml));
			} catch (e) {
				v = { __err: String((e && e.message) || e) };
			}
			expected.push(v);
		}
		const actual = await Promise.all(
			tasks
				.map((task) => {
					try {
						if (task.kind === "transform") return native.transform(task.xml, task.tpl);
						if (task.kind === "toJson") return native.toJson(task.xml);
						return native.prettyPrint(task.xml);
					} catch (e) {
						return Promise.reject(e);
					}
				})
				.map((p) =>
					Promise.resolve(p).catch((e) => ({ __err: String((e && e.message) || e) })),
				),
		);
		for (let i = 0; i < tasks.length; i++) {
			if (JSON.stringify(plain(actual[i])) !== JSON.stringify(plain(expected[i]))) {
				console.log("BATCH MISMATCH", start + b, "task", i, tasks[i].kind);
				console.log("XML:", tasks[i].xml.slice(0, 400), "len", tasks[i].xml.length);
				console.log("TEMPLATE:", JSON.stringify(tasks[i].tpl));
				console.log("NATIVE:", JSON.stringify(actual[i]).slice(0, 1000));
				console.log("TS:", JSON.stringify(expected[i]).slice(0, 1000));
				process.exit(1);
			}
		}
		if (b % 5 === 0) console.log("ok batch", b);
	}
	console.log("done");
	await native.destroy();
})();
