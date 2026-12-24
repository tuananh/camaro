"use strict";

const { spawnSync } = require("node:child_process");
const { join } = require("node:path");

const runs = [
	["xpath.js", "1", "1000"],
	["json.js", "1", "300"],
	["template.js", "1", "300"],
	["xml-features.js", "1", "300"],
	["unicode-xml.js", "1", "300"],
	["pool.js", "1", "20", "16"],
	["bytes.js", "1", "1000"],
];

for (const [script, ...args] of runs) {
	const result = spawnSync(process.execPath, [join(__dirname, script), ...args], {
		stdio: "inherit",
		env: { ...process.env, CAMARO_POOL_SIZE: process.env.CAMARO_POOL_SIZE || "4" },
	});
	if (result.error) throw result.error;
	if (result.status !== 0) process.exit(result.status === null ? 1 : result.status);
}
