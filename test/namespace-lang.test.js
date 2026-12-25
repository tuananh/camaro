const t = require("tape");
const { transform } = require("../");
const { check } = require("./helpers");

const xml = `<f:feed xmlns:f="urn:feed" xmlns="urn:default" xml:lang="en-US">
	<f:title>News</f:title>
	<item id="1" f:id="2">x</item>
	<g:item xmlns:g="urn:g" xmlns:f="urn:other"><f:inner/><g:inner/></g:item>
	<none xmlns=""><child/></none>
	<h:unknown/>
	<p xml:lang="VI">chào<b>bạn</b></p>
	<p xml:lang="">none</p>
	<p xml:lang="end">end</p>
</f:feed>`;

t.test("namespace-uri()", async (t) => {
	await check(t, xml, [
		["namespace-uri(/*)", "urn:feed"],
		["namespace-uri(//f:title)", "urn:feed"],
		["namespace-uri(//item)", "urn:default"],
		["namespace-uri(//item/@id)", ""],
		["namespace-uri(//item/@f:id)", "urn:feed"],
		["namespace-uri(//g:inner)", "urn:g"],
		["namespace-uri(//f:inner)", "urn:other"],
		["namespace-uri(//none/child)", ""],
		["namespace-uri(//h:unknown)", ""],
		["namespace-uri(//missing)", ""],
		["namespace-uri()", ""],
		["string(//*[namespace-uri() = 'urn:feed' and local-name() = 'title'])", "News"],
		["count(//*[namespace-uri() = 'urn:default'])", 5],
	]);
	t.deepEqual(await transform(xml, ["/*/*[position() < 4]", "namespace-uri()"]), [
		"urn:feed",
		"urn:default",
		"urn:g",
	]);
	t.end();
});

t.test("lang()", async (t) => {
	await check(t, xml, [
		["lang('en')", false],
		["string(//f:title[lang('en')])", "News"],
		["string(//f:title[lang('EN-us')])", "News"],
		["count(//f:title[lang('en-GB')])", 0],
		["count(//f:title[lang('e')])", 0],
		["count(//p[lang('en')])", 0],
		["string(//p[lang('vi')])", "chàobạn"],
		["string(//b[lang('vi')])", "bạn"],
		["count(//item/@id[lang('en')])", 0],
	]);
	t.deepEqual(await transform(xml, ["//p", "lang('vi')"]), [true, false, false]);
	t.end();
});
