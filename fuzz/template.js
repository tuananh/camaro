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
const KEYS = ["a", "b", "x", "name", "phòng", "value", "_", "1", "$", "x.y", "日本"];
const LEAVES = [
	"",
	".",
	"..",
	"//*",
	"/root",
	"@id",
	"a",
	"b",
	"item",
	"//item",
	"//@*",
	"//@id",
	"string(.)",
	"string(//*)",
	"count(//*)",
	"sum(//n)",
	"number(.)",
	"number(@id)",
	"boolean(//item)",
	'boolean(@id = "x")',
	"upper-case(.)",
	"lower-case(.)",
	"title-case(.)",
	"camel-case(.)",
	"snake-case(.)",
	"string-length(.)",
	"substring(., 1, 2)",
	'translate(., "a", "b")',
	"normalize-space(.)",
	'concat(., "-", name())',
	"//*[1]",
	"//*[last()]",
	'//*[contains(., "a")]',
	'//*[@id="x"]',
	'//*[normalize-space(.)!=""]',
	"#literal",
	"#",
	"#đà nẵng",
	"#a😀b",
	"invalid(",
	"concat()",
	"unknown()",
	"a b",
	"//[",
	"//*[",
	"$x",
	"count(//*[1]) + 1",
	"1 + 2",
	"1 div 0",
	"0 div 0",
	"-1 div 0",
	"not(false())",
	"true()",
	"false()",
	"name(//*)",
	"local-name(//*)",
	'string-join(//item, ",")',
	"raw(//*)",
	"position()",
	"last()",
];
const XMLS = [
	'<root><a id="x">one</a><a id="y">two</a><n>1</n><n>2</n><item>hello</item></root>',
	"<root><item/a><b/></root>",
	'<r><phòng loại="đôi">phòng 2 người</phòng><phòng loại="đơn">phòng 1 người</phòng></r>',
];
function genValue(r, depth) {
	const k = r();
	if (depth <= 0 || k < 0.5) return pick(r, LEAVES);
	if (k < 0.72) {
		const obj = {};
		const n = 1 + Math.floor(r() * 3);
		for (let i = 0; i < n; i++)
			obj[pick(r, KEYS) + (r() < 0.1 ? i : "")] = genValue(r, depth - 1);
		return obj;
	}
	const n = Math.floor(r() * 4);
	const arr = [];
	for (let i = 0; i < n; i++) {
		if (r() < 0.25 && depth > 1) arr.push(genValue(r, depth - 1));
		else arr.push(pick(r, LEAVES));
	}
	return arr;
}
function genTemplate(r) {
	if (r() < 0.15)
		return [pick(r, ["//*", "root/a", "/root/item", "//item", "//phòng"]), genValue(r, 2)];
	return genValue(r, 3);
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
		for (let round = 0; round < 5; round++) {
			const xml = pick(r, XMLS);
			const tpl = genTemplate(r);
			if (tpl === null || typeof tpl !== "object" || (Array.isArray(tpl) && tpl.length === 0))
				continue;
			if (!Array.isArray(tpl) && Object.keys(tpl).length === 0) continue;
			let rn, rt;
			try {
				rn = await native.transform(xml, tpl);
			} catch (e) {
				rn = { __err: String((e && e.message) || e) };
			}
			try {
				rt = await ts.transform(xml, tpl);
			} catch (e) {
				rt = { __err: String((e && e.message) || e) };
			}
			if (JSON.stringify(plain(rn)) !== JSON.stringify(plain(rt))) {
				console.log("MISMATCH seed", seed, "round", round);
				console.log("XML:", xml);
				console.log("TEMPLATE:", JSON.stringify(tpl));
				console.log("NATIVE:", JSON.stringify(rn));
				console.log("TS:", JSON.stringify(rt));
				process.exit(1);
			}
		}
		if (seed % 100 === 0) console.log("ok seed", seed);
	}
	console.log("done", start, count);
})();
