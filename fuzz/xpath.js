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
function pick(r, arr) {
	return arr[Math.floor(r() * arr.length)];
}
const TAGS = [
	"a",
	"b",
	"item",
	"x",
	"y",
	"m",
	"n",
	"phòng",
	"k",
	"v",
	"room",
	"日本語",
	"a-b",
	"_u",
	"n1",
];
const ATTRS = ["id", "v", "loại", "name", "x", "đ", "data-x"];
const TEXTS = [
	"",
	"1",
	"2",
	"-3.5",
	"true",
	"false",
	" x y ",
	"Tiếng Việt",
	"a😀b",
	"foo bar",
	"HELLO world",
	"đà nẵng",
	"&",
	"<",
	">",
	"0",
	"phòng 2 người",
	"日本語 🚗",
	"abcabc",
	"a-b",
	"  spaced  ",
	"Hello World",
];
const LITS = [
	"a",
	"b",
	"x",
	"item",
	" ",
	"0",
	"1",
	"true",
	"false",
	"TrUe",
	"phòng",
	"người",
	"đôi",
	"a😀b",
	"日本語",
	"foo bar",
	"Tiếng",
	"Việt",
	"-",
	"",
	"HELLO",
	"/",
	"\\",
	'"',
	"'",
];
const AXES = [
	"child::",
	"descendant::",
	"descendant-or-self::",
	"parent::",
	"ancestor::",
	"ancestor-or-self::",
	"following-sibling::",
	"preceding-sibling::",
	"following::",
	"preceding::",
	"self::",
	"attribute::",
];
const TESTS = [
	"*",
	"node()",
	"text()",
	"a",
	"b",
	"item",
	"x",
	"y",
	"n",
	"phòng",
	"k",
	"v",
	"room",
	"日本語",
	"a-b",
	"_u",
	"n1",
];
const NUMS = ["0", "1", "2", "3", "-1", "1.5", "-2.5", "0.0", "10"];
const PREDS = [
	"1",
	"2",
	"last()",
	"position()=1",
	"position()>1",
	"position()<last()",
	"last()-1",
	"true()",
	"false()",
	"not(@x)",
	"@id",
	"@*",
	'name()="a"',
	'contains(., "a")',
	'starts-with(., "a")',
	"string-length(.)>2",
	'normalize-space(.)!=""',
	'@v = "foo bar"',
	"boolean(@loại)",
	"self::a",
	"child::a",
	"text()",
	"number(.)>0",
	"number(@id)=1",
	'substring(.,1,2)="ab"',
];

function escText(s) {
	return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
function escAttr(s) {
	return escText(s).replace(/"/g, "&quot;");
}
function makeNode(r, depth, tag) {
	if (tag === undefined) tag = pick(r, TAGS);
	const attrs = [];
	const used = new Set();
	const ac = Math.floor(r() * 3);
	for (let i = 0; i < ac; i++) {
		const an = pick(r, ATTRS);
		if (used.has(an)) continue;
		used.add(an);
		attrs.push(`${an}="${escAttr(pick(r, TEXTS))}"`);
	}
	const attrStr = attrs.length ? " " + attrs.join(" ") : "";
	if (depth <= 0 || r() < 0.25) {
		const t = pick(r, TEXTS);
		return `<${tag}${attrStr}>${escText(t)}</${tag}>`;
	}
	let body = "";
	const n = 1 + Math.floor(r() * 4);
	for (let i = 0; i < n; i++) {
		const x = r();
		if (x < 0.25) body += escText(pick(r, TEXTS));
		else if (x < 0.32) body += `<![CDATA[${pick(r, TEXTS).replace(/]]>/g, "")}]]>`;
		else body += makeNode(r, depth - 1);
	}
	return `<${tag}${attrStr}>${body}</${tag}>`;
}
function makeXml(r) {
	const depth = 1 + Math.floor(r() * 4);
	const n = 1 + Math.floor(r() * 4);
	let body = "";
	for (let i = 0; i < n; i++) body += makeNode(r, depth);
	return `<root>${body}</root>`;
}
function lit(r) {
	const v = pick(r, LITS);
	return v.includes('"') ? `'${v}'` : `"${v}"`;
}
function genPath(r, depth) {
	let path = "";
	const base = pick(r, ["", "/", "//", ".", ".."]);
	if (base === ".") {
		path = ".";
	} else if (base === "..") {
		path = "..";
	} else if (base === "/" || base === "//") {
		const test = pick(r, TESTS);
		path = base + test;
	} else {
		const first = pick(r, [".", "..", pick(r, TESTS), "@" + pick(r, ATTRS), "@*"]);
		path = first;
	}
	const extra = Math.floor(r() * 3);
	for (let i = 0; i < extra; i++) {
		let step;
		const kind = r();
		if (kind < 0.35)
			step = pick(r, ["@" + pick(r, ATTRS), "@*", ".", "..", "node()", "text()"]);
		else if (kind < 0.65) step = pick(r, TESTS);
		else step = pick(r, AXES) + pick(r, TESTS);
		const sep = pick(r, ["/", "//"]);
		path += sep + step;
	}
	if (r() < 0.5 && depth > 0 && path !== "." && path !== ".." && !/\/(\.|\.\.)$/.test(path)) {
		const pc = 1 + Math.floor(r() * 2);
		for (let i = 0; i < pc; i++) {
			let p = pick(r, PREDS);
			if (r() < 0.15) p = genExpr(r, depth - 1);
			path += "[" + p + "]";
		}
	}
	return path;
}
function genExpr(r, depth) {
	if (depth <= 0 || r() < 0.35) return genPath(r, 0);
	const kind = Math.floor(r() * 12);
	switch (kind) {
		case 0:
			return genPath(r, depth);
		case 1:
			return pick(r, NUMS);
		case 2:
			return lit(r);
		case 3:
			return pick(r, ["true()", "false()", "position()", "last()"]);
		case 4: {
			if (r() < 0.25) {
				const fn = pick(r, ["name", "local-name", "raw", "count", "sum"]);
				return `${fn}(${genPath(r, depth - 1)})`;
			}
			const fn = pick(r, [
				"string",
				"number",
				"boolean",
				"not",
				"floor",
				"ceiling",
				"round",
				"string-length",
				"normalize-space",
				"upper-case",
				"lower-case",
				"title-case",
				"camel-case",
				"snake-case",
			]);
			return `${fn}(${genExpr(r, depth - 1)})`;
		}
		case 5: {
			const fn = pick(r, [
				"concat",
				"contains",
				"starts-with",
				"substring-before",
				"substring-after",
			]);
			if (fn === "concat") {
				const n = 2 + Math.floor(r() * 3);
				const args = [];
				for (let i = 0; i < n; i++) args.push(genExpr(r, depth - 1));
				return `concat(${args.join(", ")})`;
			}
			return `${fn}(${genExpr(r, depth - 1)}, ${genExpr(r, depth - 1)})`;
		}
		case 6: {
			const fn = pick(r, ["substring", "string-join", "translate"]);
			if (fn === "substring") {
				return r() < 0.5
					? `substring(${genExpr(r, depth - 1)}, ${pick(r, NUMS)})`
					: `substring(${genExpr(r, depth - 1)}, ${pick(r, NUMS)}, ${pick(r, NUMS)})`;
			}
			if (fn === "string-join") return `string-join(${genPath(r, depth - 1)}, ${lit(r)})`;
			return `translate(${genExpr(r, depth - 1)}, ${lit(r)}, ${lit(r)})`;
		}
		case 7: {
			const op = pick(r, ["=", "!=", "<", ">", "<=", ">="]);
			return `${genExpr(r, depth - 1)} ${op} ${genExpr(r, depth - 1)}`;
		}
		case 8: {
			const op = pick(r, ["and", "or"]);
			return `${genExpr(r, depth - 1)} ${op} ${genExpr(r, depth - 1)}`;
		}
		case 9: {
			const op = pick(r, ["+", "-", "*", " div ", " mod "]);
			return `${genExpr(r, depth - 1)} ${op} ${genExpr(r, depth - 1)}`;
		}
		case 10:
			return pick(r, ["-", ""]) + genExpr(r, depth - 1);
		default:
			return "(" + genExpr(r, depth - 1) + ")";
	}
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
		count = Number(process.argv[3] || 1000);
	for (let seed = start; seed < start + count; seed++) {
		const r = rng(seed);
		for (let round = 0; round < 4; round++) {
			const xml = makeXml(r);
			const exprs = [];
			for (let i = 0; i < 5; i++) exprs.push(genExpr(r, 2 + Math.floor(r() * 2)));
			const template = {};
			exprs.forEach((e, i) => {
				template["e" + i] = e;
			});
			template.s0 = `string(${exprs[0]})`;
			template.b0 = `boolean(${exprs[1]})`;
			template.n0 = `number(${exprs[2]})`;
			let rn, rt;
			try {
				rn = await native.transform(xml, template);
			} catch (e) {
				rn = { __err: String(e) };
			}
			try {
				rt = await ts.transform(xml, template);
			} catch (e) {
				rt = { __err: String(e) };
			}
			if (JSON.stringify(plain(rn)) !== JSON.stringify(plain(rt))) {
				console.log("MISMATCH seed", seed, "round", round);
				console.log("XML:", xml);
				console.log("TEMPLATE:", JSON.stringify(template));
				console.log("EXPRS:", JSON.stringify(exprs));
				console.log("NATIVE:", JSON.stringify(rn));
				console.log("TS:", JSON.stringify(rt));
				process.exit(1);
			}
		}
		if (seed % 100 === 0) console.log("ok seed", seed);
	}
	console.log("done", start, count);
})();
