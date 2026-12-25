const { transform } = require("../");

/** Check the results of many expressions on one document. */
exports.check = async function check(t, xml, cases) {
	const template = Object.fromEntries(cases.map(([path]) => [path, path]));
	const result = await transform(xml, template);
	for (const [path, expected] of cases) t.equal(result[path], expected, path);
};
