"use strict";

const { parseCamaroJson } = require("./json-parse");

/**
 * The native template registry only grows. Once this many distinct templates
 * are registered, the WASM instance is replaced by a fresh one, which releases
 * the registry together with its memory.
 */
const MAX_TEMPLATES = 1000;

/** The WASM instance with everything that is only valid for it: template ids and heap pointers. */
let runtime = null;
const profile_text_encoder = new TextEncoder();
let profile_utf8_scratch = null;

function callWasmBinding(method_name, ...args) {
	if (!runtime) throw new Error("camaro is not initialized yet.");
	return runtime.instance[method_name](...args);
}

function templateId(template) {
	let id = runtime.template_ids.get(template);
	if (id === undefined) {
		id = callWasmBinding("registerTemplate", template);
		runtime.template_ids.set(template, id);
	}
	return id;
}

function profileUtf8Bytes(xml) {
	if (typeof xml !== "string") return asUint8View(xml);
	const worst_case = xml.length * 3;
	if (!profile_utf8_scratch || profile_utf8_scratch.length < worst_case) {
		profile_utf8_scratch = new Uint8Array(Math.max(worst_case, 65536));
	}
	const { written } = profile_text_encoder.encodeInto(xml, profile_utf8_scratch);
	return profile_utf8_scratch.subarray(0, written);
}

function asUint8View(input) {
	if (input instanceof Uint8Array) return input;
	if (typeof Buffer !== "undefined" && Buffer.isBuffer(input)) {
		return new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
	}
	if (input instanceof ArrayBuffer) return new Uint8Array(input);
	return null;
}

function withMallocUtf8(u8_view, wasm_call) {
	const { instance } = runtime;
	const size = u8_view.byteLength;
	if (size === 0) return wasm_call(0, 0);
	const need = size + 1;
	if (!runtime.scratch || runtime.scratch_size < need) {
		if (runtime.scratch) instance._free(runtime.scratch);
		runtime.scratch_size = Math.max(need, runtime.scratch_size * 2 || 65536);
		runtime.scratch = instance._malloc(runtime.scratch_size);
		if (!runtime.scratch) throw new Error("camaro WASM heap allocation failed");
	}
	instance.HEAPU8.set(u8_view.subarray(0, size), runtime.scratch);
	instance.HEAPU8[runtime.scratch + size] = 0;
	return wasm_call(runtime.scratch, size);
}

// Non-MODULARIZE emscripten exports the Module object; wasm init is async.
function initRuntime(instance) {
	return new Promise((resolve) => {
		const finish = () => {
			runtime = { instance, template_ids: new Map(), scratch: 0, scratch_size: 0 };
			resolve();
		};
		if (instance.calledRun) {
			finish();
		} else {
			const previous = instance.onRuntimeInitialized;
			instance.onRuntimeInitialized = function () {
				if (typeof previous === "function") previous();
				finish();
			};
		}
	});
}

let ready = initRuntime(require("./dist/camaro"));
let replacing = false;
let can_replace = true;

/** Evaluate the emscripten module again: every evaluation owns a separate WASM instance. */
async function replaceRuntime() {
	try {
		const path = require.resolve("./dist/camaro");
		const previous = require.cache[path];
		delete require.cache[path];
		// The parent module also references its children; drop that too or the old instance stays alive.
		const index = module.children.indexOf(previous);
		if (index !== -1) module.children.splice(index, 1);
		await initRuntime(require("./dist/camaro"));
	} catch {
		// No usable module cache, e.g. in a bundle: carry on with the current instance.
		can_replace = false;
	} finally {
		replacing = false;
	}
}

function runTask({ fn, args }) {
	if (fn === "transform") {
		const [xml, tmpl_str] = args;
		const bytes = asUint8View(xml);
		if (bytes !== null)
			return withMallocUtf8(bytes, (ptr, len) =>
				callWasmBinding("transformFromUtf8WithTemplateId", ptr, len, templateId(tmpl_str)),
			);
		return callWasmBinding(fn, xml, tmpl_str);
	}
	if (fn === "toJson") {
		const [xml] = args;
		const bytes = asUint8View(xml);
		if (bytes !== null)
			return withMallocUtf8(bytes, (ptr, len) => callWasmBinding("toJsonFromUtf8", ptr, len));
		return callWasmBinding(fn, xml);
	}
	if (fn === "prettyPrint") {
		const [xml, opts] = args;
		const bytes = asUint8View(xml);
		if (bytes !== null)
			return withMallocUtf8(bytes, (ptr, len) =>
				callWasmBinding("prettyPrintFromUtf8", ptr, len, opts),
			);
		return callWasmBinding(fn, xml, opts);
	}
	return callWasmBinding(fn, ...args);
}

module.exports = async (task) => {
	if (can_replace && !replacing && runtime && runtime.template_ids.size >= MAX_TEMPLATES) {
		replacing = true;
		ready = replaceRuntime();
	}
	await ready;
	return runTask(task);
};
module.exports.whenReady = () => ready;
module.exports.runSync = (task) => {
	if (!runtime) throw new Error("camaro is not initialized yet.");
	return runTask(task);
};
module.exports.profileTransform = async (xml, template) => {
	await ready;
	const encode_started = performance.now();
	const bytes = profileUtf8Bytes(xml);
	const encode_finished = performance.now();
	if (bytes === null) throw new TypeError("XML must be a string or UTF-8 byte view");

	let copy_ms = 0;
	const native_profile = withMallocUtf8(bytes, (ptr, len) => {
		const copy_finished = performance.now();
		copy_ms = copy_finished - encode_finished;
		return callWasmBinding(
			"profileTransformFromUtf8WithTemplateId",
			ptr,
			len,
			templateId(template),
		);
	});
	const decode_started = performance.now();
	const result = parseCamaroJson(native_profile.result);
	const decode_finished = performance.now();

	return {
		result,
		timings: {
			encodeMs: encode_finished - encode_started,
			copyMs: copy_ms,
			parseMs: native_profile.parseMs,
			extractMs: native_profile.extractMs,
			decodeMs: decode_finished - decode_started,
		},
	};
};
module.exports.profileParse = async (xml) => {
	await ready;
	const bytes = profileUtf8Bytes(xml);
	return withMallocUtf8(bytes, (ptr, len) => callWasmBinding("profileParseFromUtf8", ptr, len));
};
