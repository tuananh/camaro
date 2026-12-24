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
function validCp(r) {
	for (;;) {
		const k = r();
		let cp;
		if (k < 0.7) cp = 0x20 + Math.floor(r() * 0x60);
		else if (k < 0.9) cp = 0x80 + Math.floor(r() * 0xd700);
		else cp = 0x10000 + Math.floor(r() * 0x100000);
		if (cp === 0xfffe || cp === 0xffff) continue;
		if (cp >= 0xd800 && cp <= 0xdfff) continue;
		return cp;
	}
}
function randomText(r, len) {
	let s = "";
	for (let i = 0; i < len; i++) {
		const x = r();
		if (x < 0.7) s += String.fromCodePoint(validCp(r));
		else if (x < 0.8)
			s += pick(r, ["&amp;", "&lt;", "&gt;", "&quot;", "&#x1F600;", "&#10;", "&#9;"]);
		else s += pick(r, [" ", "\n", "\t", "phòng", "người", "a😀b", "日本語"]);
	}
	return s;
}
function escText(s) {
	return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
function escAttr(s) {
	return escText(s).replace(/"/g, "&quot;");
}
function makeXml(r) {
	const tags = ["a", "b", "item", "phòng", "日本語", "r"];
	let body = "";
	const n = 1 + Math.floor(r() * 5);
	for (let i = 0; i < n; i++) {
		const t = pick(r, tags);
		const val = randomText(r, 1 + Math.floor(r() * 20));
		const attr = r() < 0.5 ? ` x="${escAttr(randomText(r, 1 + Math.floor(r() * 10)))}"` : "";
		body +=
			r() < 0.2
				? `<${t}${attr}>${escText(val)}<![CDATA[${val.replace(/]]>/g, "")}]]></${t}>`
				: `<${t}${attr}>${escText(val)}</${t}>`;
	}
	return `<root>${body}</root>`;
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
			const xml = makeXml(r);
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
			try {
				const rr = await native.toJson(np);
				if (JSON.stringify(plain(rr)) !== JSON.stringify(plain(n))) {
					console.log("ROUNDTRIP MISMATCH", seed, round);
					console.log(JSON.stringify(xml));
					process.exit(1);
				}
			} catch (e) {
				console.log("ROUNDTRIP ERROR", seed, round, e.message);
				process.exit(1);
			}
		}
		if (seed % 100 === 0) console.log("ok seed", seed);
	}
	console.log("done");
})();
