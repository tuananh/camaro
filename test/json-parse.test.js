const t = require("tape");
const { parseCamaroJson } = require("../json-parse");

t.test("non-finite numbers are restored at every level", (t) => {
	const json = JSON.stringify({
		nan: "__camaro_nan__",
		list: ["__camaro_infinity__", "text", null, true, 1, ["__camaro_neg_infinity__"]],
		nested: { nan: "__camaro_nan__", similar: "__camaro_nan__ " },
	});
	t.deepEqual(parseCamaroJson({ json, hasNan: true }), {
		nan: NaN,
		list: [Infinity, "text", null, true, 1, [-Infinity]],
		nested: { nan: NaN, similar: "__camaro_nan__ " },
	});
	t.deepEqual(parseCamaroJson({ json: '["__camaro_nan__"]', hasNan: true }), [NaN]);
	t.end();
});

t.test("a __proto__ key stays an own property", (t) => {
	const result = parseCamaroJson({
		json: '{"__proto__":"__camaro_nan__","a":{"__proto__":{"b":"__camaro_nan__"}}}',
		hasNan: true,
	});
	t.ok(Number.isNaN(Object.getOwnPropertyDescriptor(result, "__proto__").value));
	t.ok(Number.isNaN(Object.getOwnPropertyDescriptor(result.a, "__proto__").value.b));
	t.equal(Object.getPrototypeOf(result), Object.prototype);
	t.end();
});
