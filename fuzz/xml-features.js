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
	"hi",
	"Tiếng Việt",
	"a😀b",
	"  spaced  ",
	"x &amp; y",
	"&lt;tag&gt;",
	"&quot;q&quot;",
	"&apos;a&apos;",
	"&#x1F600;",
	"&#65;",
	"&#10;",
	"tab\there",
	"line\nbreak",
	"đà nẵng",
	"日本語",
	"",
	"0",
	"&amp;amp;",
];
const NAMES = ["a", "b", "item", "phòng", "日本語", "x", "n", "r", "a-b", "_u"];
const ATTRS = ["id", "x", "loại", "name", "xml:lang", "xml:space", "data-x", "đ", "a.b"];
function escText(s) {
	return s
		.replace(/&(?!amp;|lt;|gt;|quot;|apos;|#)/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;");
}
function escAttr(s) {
	return escText(s).replace(/"/g, "&quot;");
}
function element(r, depth, tag) {
	if (!tag) tag = pick(r, NAMES);
	const attrs = [];
	const used = new Set();
	const ac = Math.floor(r() * 3);
	for (let i = 0; i < ac; i++) {
		let an = pick(r, ATTRS);
		if (used.has(an)) continue;
		used.add(an);
		let val = pick(r, TEXTS);
		if (an === "xml:space") val = pick(r, ["preserve", "default"]);
		attrs.push(`${an}="${escAttr(val)}"`);
	}
	const attr = attrs.length ? " " + attrs.join(" ") : "";
	if (depth <= 0 || r() < 0.35) {
		const body = pick(r, TEXTS);
		return `<${tag}${attr}>${escText(body)}</${tag}>`;
	}
	let body = "";
	const n = 1 + Math.floor(r() * 4);
	for (let i = 0; i < n; i++) {
		const k = r();
		if (k < 0.2) body += escText(pick(r, TEXTS));
		else if (k < 0.28) body += `<![CDATA[${pick(r, TEXTS).replace(/]]>/g, "")}]]>`;
		else if (k < 0.34)
			body += `<!--${pick(
				r,
				["comment", "đà nẵng", "a😀b", "!!", "x--y"].map((x) => x.replace(/--/g, "")),
			)}-->`;
		else if (k < 0.38) body += `<?pi data?>`;
		else if (k < 0.42)
			body += `<${pick(r, ["ns:x", "x:y", "y"])} xmlns:x="urn:x" xmlns="${pick(r, ["", "urn:d"])}">v</${pick(r, ["ns:x", "x:y", "y"]).replace(/^.*/, "")}>`;
		else body += element(r, depth - 1);
	}
	return `<${tag}${attr}>${body}</${tag}>`;
}
function document(r) {
	let s = "";
	if (r() < 0.5) s += '<?xml version="1.0" encoding="UTF-8"?>\n';
	if (r() < 0.15) s += "<!DOCTYPE root>\n";
	if (r() < 0.5) s += "<!-- top comment -->\n";
	if (r() < 0.2) s += '<?xml-stylesheet href="x"?>\n';
	s +=
		"<root>" +
		Array.from({ length: 1 + Math.floor(r() * 4) }, () =>
			element(r, 1 + Math.floor(r() * 3)),
		).join("") +
		"</root>";
	return s;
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
		for (let round = 0; round < 3; round++) {
			const xml = document(r);
			let n, t, np, tp;
			try {
				n = await native.toJson(xml);
			} catch (e) {
				n = { __err: String((e && e.message) || e) };
			}
			try {
				t = await ts.toJson(xml);
			} catch (e) {
				t = { __err: String((e && e.message) || e) };
			}
			if (JSON.stringify(plain(n)) !== JSON.stringify(plain(t))) {
				console.log("TOJSON MISMATCH", seed, round);
				console.log("XML:", JSON.stringify(xml));
				console.log("N:", JSON.stringify(n));
				console.log("T:", JSON.stringify(t));
				process.exit(1);
			}
			try {
				np = await native.prettyPrint(xml);
			} catch (e) {
				np = { __err: String((e && e.message) || e) };
			}
			try {
				tp = await ts.prettyPrint(xml);
			} catch (e) {
				tp = { __err: String((e && e.message) || e) };
			}
			if (np !== tp) {
				console.log("PRETTY MISMATCH", seed, round);
				console.log("XML:", JSON.stringify(xml));
				console.log("N:", JSON.stringify(np));
				console.log("T:", JSON.stringify(tp));
				process.exit(1);
			}
		}
		if (seed % 100 === 0) console.log("ok seed", seed);
	}
	console.log("done");
})();
