"use strict";
const native = require("..");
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
const CHARS = "abc<>/&;\"'= \t\r\n[]!?-_0123456789đàạẪ日本語😀\u0000\u0001\u007f\ufffd";
const SEEDS = [
	'<root><a id="x">one</a><b>two &amp; three</b><c><![CDATA[data]]></c></root>',
	'<?xml version="1.0"?><r xmlns:x="urn:a"><x:n x:a="1">đà nẵng</x:n><m>phòng 2 người</m></r>',
	'<!DOCTYPE r><r><!--c--><?pi x?><a b="&lt;&#x1F600;">a😀b</a></r>',
	"<r><a>1</a><a>2</a><a><b>3</b></a></r>",
	'<?xml version="1.0" encoding="ISO-8859-1"?><r><t>äöü</t></r>',
];
function mutate(r, s) {
	let out = s;
	const ops = 1 + Math.floor(r() * 5);
	for (let i = 0; i < ops; i++) {
		const at = Math.floor(r() * (out.length + 1));
		const k = r();
		if (k < 0.3) out = out.slice(0, at) + CHARS[Math.floor(r() * CHARS.length)] + out.slice(at);
		else if (k < 0.55) out = out.slice(0, at) + out.slice(at + 1);
		else if (k < 0.75)
			out =
				out.slice(0, at) + out.slice(at, at + 1 + Math.floor(r() * 6)) + out.slice(at + 1);
		else if (k < 0.9)
			out = out.slice(0, at) + String.fromCharCode(Math.floor(r() * 0x10000)) + out.slice(at);
		else if (at < out.length)
			out = out.slice(0, at) + out[at].repeat(1 + Math.floor(r() * 5)) + out.slice(at + 1);
	}
	return out;
}
(async () => {
	const start = Number(process.argv[2] || 1),
		count = Number(process.argv[3] || 3000);
	for (let seed = start; seed < start + count; seed++) {
		const r = rng(seed);
		let payload;
		if (seed % 5 === 0) {
			const len = 1 + Math.floor(r() * 200);
			payload = Buffer.alloc(len);
			for (let i = 0; i < len; i++) payload[i] = Math.floor(r() * 256);
		} else {
			let s = SEEDS[Math.floor(r() * SEEDS.length)];
			if (r() < 0.8) s = mutate(r, s);
			payload = seed % 2 === 0 ? s : Buffer.from(s, "utf8");
		}
		try {
			const out = await native.transform(payload, {
				v: "string(//*)",
				n: "number(//*)",
				b: "boolean(//*)",
				j: ["//*", "."],
			});
			if (typeof out !== "object") throw new Error("unexpected result type");
		} catch (e) {
			const msg = String((e && e.message) || e);
			if (
				/memory access out of bounds|Aborted|RuntimeError|worker exited|segmentation/i.test(
					msg,
				)
			) {
				console.log("CRASH seed", seed, msg);
				console.log(
					"PAYLOAD:",
					typeof payload === "string" ? JSON.stringify(payload) : payload.toString("hex"),
				);
				process.exit(1);
			}
			// TypeError for invalid xml input is allowed
		}
		try {
			await native.toJson(payload);
		} catch (e) {
			const msg = String((e && e.message) || e);
			if (
				/memory access out of bounds|Aborted|RuntimeError|worker exited|segmentation/i.test(
					msg,
				)
			) {
				console.log("TOJSON CRASH seed", seed, msg);
				process.exit(1);
			}
		}
		try {
			await native.prettyPrint(payload, { indentSize: Math.floor(r() * 5) });
		} catch (e) {
			const msg = String((e && e.message) || e);
			if (
				/memory access out of bounds|Aborted|RuntimeError|worker exited|segmentation/i.test(
					msg,
				)
			) {
				console.log("PRETTY CRASH seed", seed, msg);
				process.exit(1);
			}
		}
		if (seed % 500 === 0) console.log("ok seed", seed);
	}
	console.log("done", start, count);
})();
