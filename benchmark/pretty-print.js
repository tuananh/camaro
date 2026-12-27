"use strict";

const fs = require("fs");
const camaro = require("..");
const camaroTs = require("../ts");
const { prettyPrint, destroy } = camaro;
const { prettyPrint: prettyPrintTs, destroy: destroyTs } = camaroTs;

const prettyData = require("pretty-data");
const prettifyXml = require("prettify-xml");

const xml = fs.readFileSync(`${__dirname}/fixtures/60kb.xml`, "utf-8");

(async () => {
	const { run, bench, summary } = await import("mitata");

	summary(() => {
		bench("camaro v6", function* () {
			yield async () => await prettyPrint(xml);
		});
		bench("camaro v6 (ts)", function* () {
			yield async () => await prettyPrintTs(xml);
		});
		bench("pretty-data", () => prettyData.pd.xml(xml));
		bench("prettifyXml", () => prettifyXml(xml));
	});

	await run();
	await destroy();
	await destroyTs();
})().catch((err) => {
	console.error(err);
	process.exitCode = 1;
});
