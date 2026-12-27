"use strict";

/**
 * Inputs that used to be much slower than similar ones. The first entry of every
 * group is the reference; the others should stay close to it.
 */

const camaro = require("..");
const { parseCamaroJson } = require("../json-parse");

const { transform, toJson, destroy } = camaro;

const COUNT = 4000;

function repeat(create) {
	return Array.from({ length: COUNT }, (_, i) => create(i)).join("");
}

/** The same elements, only the number of different names changes. */
function siblings(name_count) {
	const name = (i) => `n${String(i % name_count).padStart(4, "0")}`;
	return `<r>${repeat((i) => `<${name(i)}>${i}</${name(i)}>`)}</r>`;
}

function numbers(create) {
	return `<r>${repeat((i) => `<i><n>${create(i)}</n></i>`)}</r>`;
}

/** What the WASM module returns: a string, or an object if there are non-finite numbers. */
function nativeResult(price) {
	return JSON.stringify({
		items: Array.from({ length: COUNT }, (_, i) => ({
			id: i,
			name: `item ${i}`,
			price: price(i),
		})),
	});
}

const one_name = siblings(1);
const pairs = siblings(COUNT / 2);
const all_different = siblings(COUNT);

const integers = numbers((i) => 10000 + i);
const decimals = numbers((i) => `${100 + (i % 900)}.${10 + (i % 90)}`);
const number_template = { items: ["r/i", "number(n)"] };

const finite = nativeResult((i) => i + 0.5);
const one_nan = { json: nativeResult((i) => (i ? i + 0.5 : "__camaro_nan__")), hasNan: true };
const all_nan = { json: nativeResult(() => "__camaro_nan__"), hasNan: true };

(async () => {
	const { run, bench, summary } = await import("mitata");

	summary(() => {
		bench(`toJson: ${COUNT} siblings, one name`, function* () {
			yield async () => await toJson(one_name);
		}).baseline(true);
		bench(`toJson: ${COUNT} siblings, ${COUNT / 2} names`, function* () {
			yield async () => await toJson(pairs);
		});
		bench(`toJson: ${COUNT} siblings, all different`, function* () {
			yield async () => await toJson(all_different);
		});
	});

	summary(() => {
		bench(`number(): ${COUNT} integers`, function* () {
			yield async () => await transform(integers, number_template);
		}).baseline(true);
		bench(`number(): ${COUNT} decimals`, function* () {
			yield async () => await transform(decimals, number_template);
		});
	});

	summary(() => {
		bench("decode: no NaN", () => parseCamaroJson(finite)).baseline(true);
		bench("decode: one NaN", () => parseCamaroJson(one_nan));
		bench("decode: every price is NaN", () => parseCamaroJson(all_nan));
	});

	await run();
	await destroy();
})().catch((err) => {
	console.error(err);
	process.exitCode = 1;
});
