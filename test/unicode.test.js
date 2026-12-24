const t = require('tape');
const { transform } = require('../');

const xml = `<r>
	<v>phòng 2 người</v><u>ĐÀ NẴNG</u><e>a😀b</e>
	<m>x<i>1</i>y</m><m>z<i>2</i>w</m>
</r>`;

const cases = [
	['string(string-length(v))', '13'],
	['string(string-length(e))', '3'],

	['substring(v, 1, 3)', 'phò'],
	['substring(v, 9)', 'người'],
	['substring(v, 0, 4)', 'phò'],
	['substring(v, 14)', ''],
	['substring(v, 10, 100)', 'gười'],
	['substring(e, 2, 1)', '😀'],
	['substring(e, 3)', 'b'],

	["translate(v, 'òườ', 'ouo')", 'phong 2 nguoi'],
	["translate(v, 'pg', 'đ')", 'đhòn 2 nười'],
	["translate(e, '😀b', 'xy')", 'axy'],
	["translate(e, 'ab', '😀')", '😀😀'],
	["translate(e, '😀', '')", 'ab'],

	['upper-case(v)', 'PHÒNG 2 NGƯỜI'],
	['lower-case(u)', 'đà nẵng'],
	['title-case(u)', 'Đà Nẵng'],
	['camel-case(u)', 'đàNẵng'],
	['snake-case(u)', 'đà_nẵng'],
	['camel-case(v)', 'phòngNgười'],
	['upper-case(e)', 'A😀B'],

	// Only one-to-one mappings are used, whatever the surrounding text is.
	["upper-case('straße')", 'STRAßE'],
	["lower-case('ΟΔΟΣ')", 'οδοσ'],
	// The UTF-8 form of the result is longer than the source.
	["lower-case('Ⱥ')", 'ⱥ'],

	["string-join(m, ', ')", 'x1y, z2w'],
	['upper-case(string-join(m))', 'X1YZ2W'],
];

t.test('string functions work on Unicode characters', async (t) => {
	for (const [expression, expected] of cases) {
		const [result] = await transform(xml, ['r', { value: expression }]);
		t.equal(result.value, expected, expression);
	}
	t.end();
});

t.test('case functions do not depend on earlier calls', async (t) => {
	const names = '<r><i>hello </i><i>world</i><i>a-</i><i>b</i></r>';
	const expected = [
		{ camel: 'hello', title: 'Hello ' },
		{ camel: 'world', title: 'World' },
		{ camel: 'a', title: 'A-' },
		{ camel: 'b', title: 'B' },
	];
	t.deepEqual(await transform(names, ['r/i', { camel: 'camel-case(.)', title: 'title-case(.)' }]), expected);
	t.end();
});
