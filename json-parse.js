"use strict";

function decodeNonFinite(value) {
	if (value === "__camaro_nan__") return NaN;
	if (value === "__camaro_infinity__") return Infinity;
	if (value === "__camaro_neg_infinity__") return -Infinity;
	return value;
}

/** Restore non-finite numbers in place; much faster than a JSON.parse reviver. */
function restoreNonFinite(container) {
	if (Array.isArray(container)) {
		for (let i = 0; i < container.length; i++) {
			const value = container[i];
			if (typeof value === "string") container[i] = decodeNonFinite(value);
			else if (value !== null && typeof value === "object") restoreNonFinite(value);
		}
	} else {
		for (const key of Object.keys(container)) {
			const value = container[key];
			if (typeof value === "string") {
				const decoded = decodeNonFinite(value);
				if (decoded !== value) container[key] = decoded;
			} else if (value !== null && typeof value === "object") restoreNonFinite(value);
		}
	}
	return container;
}

function parseCamaroJson(payload) {
	if (typeof payload === "string") {
		const first = payload[0];
		if (first === "{" || first === "[") return JSON.parse(payload);
		return payload;
	}
	if (payload && typeof payload === "object" && typeof payload.json === "string") {
		return restoreNonFinite(JSON.parse(payload.json));
	}
	return payload;
}

module.exports = { parseCamaroJson };
