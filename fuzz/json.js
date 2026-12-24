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
	"phòng",
	"k",
	"v",
	"room",
	"日本語",
	"a-b",
	"a.b",
	"_u",
	"n1",
];
const ATTRS = ["id", "v", "loại", "name", "x", "a:b", "xml:lang", "data-x", "đ"];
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
	'"',
	"'",
	"\n\t ",
	"0",
	"phòng 2 người",
	"日本語 🚗",
	"line1\nline2",
	"tab\there",
	"  leading and trailing  ",
	"a&#x1F600;b",
	"mixed<b>nope</b>",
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
	const kind = r();
	if (depth <= 0 || kind < 0.3) {
		const t = pick(r, TEXTS);
		if (r() < 0.2) return `<${tag}${attrStr}/>`;
		return `<${tag}${attrStr}>${escText(t)}</${tag}>`;
	}
	let body = "";
	const n = 1 + Math.floor(r() * 4);
	for (let i = 0; i < n; i++) {
		const x = r();
		if (x < 0.25) body += escText(pick(r, TEXTS));
		else if (x < 0.35) {
			const c = pick(r, TEXTS).replace(/]]>/g, "");
			body += `<![CDATA[${c}]]>`;
		} else if (x < 0.4) body += `<!--${pick(r, TEXTS).replace(/--/g, "")}-->`;
		else body += makeNode(r, depth - 1);
	}
	return `<${tag}${attrStr}>${body}</${tag}>`;
}
function makeXml(r) {
	const depth = 1 + Math.floor(r() * 4);
	const tag = pick(r, TAGS);
	return `<?xml version="1.0" encoding="UTF-8"?>\n<root>${makeNode(r, depth, tag)}</root>`;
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
			const xml = makeXml(r);
			let nJson, tJson, nPretty, tPretty;
			try {
				nJson = await native.toJson(xml);
			} catch (e) {
				nJson = { __err: String(e) };
			}
			try {
				tJson = await ts.toJson(xml);
			} catch (e) {
				tJson = { __err: String(e) };
			}
			if (JSON.stringify(plain(nJson)) !== JSON.stringify(plain(tJson))) {
				console.log("TOJSON MISMATCH seed", seed, "round", round);
				console.log("XML:", JSON.stringify(xml));
				console.log("NATIVE:", JSON.stringify(nJson));
				console.log("TS:", JSON.stringify(tJson));
				process.exit(1);
			}
			try {
				nPretty = await native.prettyPrint(xml);
			} catch (e) {
				nPretty = { __err: String(e) };
			}
			try {
				tPretty = await ts.prettyPrint(xml);
			} catch (e) {
				tPretty = { __err: String(e) };
			}
			if (nPretty !== tPretty) {
				console.log("PRETTY MISMATCH seed", seed, "round", round);
				console.log("XML:", JSON.stringify(xml));
				console.log("NATIVE:", JSON.stringify(nPretty));
				console.log("TS:", JSON.stringify(tPretty));
				process.exit(1);
			}
			// Reparse checks for each implementation: pretty-printed XML must keep JSON shape,
			// and non-printed XML must survive a parse/print/parse cycle.
			try {
				const rn = await native.toJson(nPretty);
				if (JSON.stringify(plain(rn)) !== JSON.stringify(plain(nJson))) {
					console.log("NATIVE ROUNDTRIP MISMATCH seed", seed, "round", round);
					console.log("XML:", JSON.stringify(xml));
					console.log("PRETTY:", JSON.stringify(nPretty));
					console.log("JSON1:", JSON.stringify(nJson));
					console.log("JSON2:", JSON.stringify(rn));
					process.exit(1);
				}
				const rn2 = await native.prettyPrint(nPretty);
				if (rn2 !== nPretty) {
					console.log("NATIVE IDEMPOTENCE MISMATCH seed", seed, "round", round);
					console.log("XML:", JSON.stringify(xml));
					console.log("PRETTY1:", JSON.stringify(nPretty));
					console.log("PRETTY2:", JSON.stringify(rn2));
					process.exit(1);
				}
			} catch (e) {
				console.log("NATIVE ROUNDTRIP ERROR seed", seed, "round", round, e);
				process.exit(1);
			}
		}
		if (seed % 100 === 0) console.log("ok seed", seed);
	}
	console.log("done", start, count);
})();
