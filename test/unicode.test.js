const t = require("tape");
const { transform } = require("../");

const xml = `<r>
	<v>phòng 2 người</v><u>ĐÀ NẴNG</u><e>a😀b</e>
	<m>x<i>1</i>y</m><m>z<i>2</i>w</m>
</r>`;

const cases = [
	["string(string-length(v))", "13"],
	["string(string-length(e))", "3"],

	["substring(v, 1, 3)", "phò"],
	["substring(v, 9)", "người"],
	["substring(v, 0, 4)", "phò"],
	["substring(v, 14)", ""],
	["substring(v, 10, 100)", "gười"],
	["substring(e, 2, 1)", "😀"],
	["substring(e, 3)", "b"],

	["translate(v, 'òườ', 'ouo')", "phong 2 nguoi"],
	["translate(v, 'pg', 'đ')", "đhòn 2 nười"],
	["translate(e, '😀b', 'xy')", "axy"],
	["translate(e, 'ab', '😀')", "😀😀"],
	["translate(e, '😀', '')", "ab"],

	["upper-case(v)", "PHÒNG 2 NGƯỜI"],
	["lower-case(u)", "đà nẵng"],
	["title-case(u)", "Đà Nẵng"],
	["camel-case(u)", "đàNẵng"],
	["snake-case(u)", "đà_nẵng"],
	["camel-case(v)", "phòng2Người"],
	["upper-case(e)", "A😀B"],

	// Only one-to-one mappings are used, whatever the surrounding text is.
	["upper-case('straße')", "STRAßE"],
	["lower-case('ΟΔΟΣ')", "οδοσ"],
	// The UTF-8 form of the result is longer than the source.
	["lower-case('Ⱥ')", "ⱥ"],

	["string-join(m, ', ')", "x1y, z2w"],
	["upper-case(string-join(m))", "X1YZ2W"],
];

t.test("string functions work on Unicode characters", async (t) => {
	for (const [expression, expected] of cases) {
		const [result] = await transform(xml, ["r", { value: expression }]);
		t.equal(result.value, expected, expression);
	}
	t.end();
});

t.test("case functions do not depend on earlier calls", async (t) => {
	const names = "<r><i>hello </i><i>world</i><i>a-</i><i>b</i></r>";
	const expected = [
		{ camel: "hello", title: "Hello " },
		{ camel: "world", title: "World" },
		{ camel: "a", title: "A-" },
		{ camel: "b", title: "B" },
	];
	t.deepEqual(
		await transform(names, ["r/i", { camel: "camel-case(.)", title: "title-case(.)" }]),
		expected,
	);
	t.end();
});

t.test("case functions convert every Vietnamese letter", async (t) => {
	const lower =
		"aàảãáạăằẳẵắặâầẩẫấậbcdđeèẻẽéẹêềểễếệghiìỉĩíịklmnoòỏõóọôồổỗốộơờởỡớợpqrstuùủũúụưừửữứựvxyỳỷỹýỵ";
	const upper =
		"AÀẢÃÁẠĂẰẲẴẮẶÂẦẨẪẤẬBCDĐEÈẺẼÉẸÊỀỂỄẾỆGHIÌỈĨÍỊKLMNOÒỎÕÓỌÔỒỔỖỐỘƠỜỞỠỚỢPQRSTUÙỦŨÚỤƯỪỬỮỨỰVXYỲỶỸÝỴ";
	const result = await transform(`<r><l>${lower}</l><u>${upper}</u></r>`, {
		upper: "upper-case(r/l)",
		lower: "lower-case(r/u)",
	});
	t.equal(result.upper, upper);
	t.equal(result.lower, lower);
	t.end();
});

t.test("string functions work on other scripts", async (t) => {
	const scripts = [
		["upper-case('привет')", "ПРИВЕТ"],
		["title-case('МОСКВА РЕКА')", "Москва Река"],
		["upper-case('αβγ')", "ΑΒΓ"],
		["lower-case('ԵՐԵՎԱՆ')", "երեվան"],
		["upper-case('𐐨𐐩')", "𐐀𐐁"],
		// Scripts without letter case are left as is.
		["title-case('東京 タワー')", "東京 タワー"],
		["substring('東京タワー', 3, 2)", "タワ"],
		["translate('東京', '京', '')", "東"],
		// A combining mark is a character of its own.
		["string(string-length('e\u0301'))", "2"],
		["upper-case('e\u0301')", "E\u0301"],
	];
	for (const [expression, expected] of scripts) {
		const result = await transform("<r/>", { value: expression });
		t.equal(result.value, expected, expression);
	}
	t.end();
});

t.test("substring() handles unusual positions in Unicode text", async (t) => {
	const positions = [
		["1.5, 2.6", "hòn"],
		["-1", "phòng"],
		["5", "g"],
		["6", ""],
		["2, 0", ""],
		["2, -1", ""],
		["0 div 0, 3", ""],
		["1, 0 div 0", ""],
		["-42, 1 div 0", "phòng"],
		["-1 div 0, 1 div 0", ""],
	];
	for (const [position, expected] of positions) {
		const expression = `substring(r, ${position})`;
		const result = await transform("<r>phòng</r>", { value: expression });
		t.equal(result.value, expected, expression);
	}
	t.end();
});

t.test("Unicode string functions work in a whole template", async (t) => {
	const hotels = `<?xml version="1.0" encoding="UTF-8"?>
<khách_sạn thành_phố="ĐÀ NẴNG">
	<phòng loại="ĐƠN"><tên>phòng hướng biển</tên><ghi_chú>c&#243; ban c&#244;ng</ghi_chú></phòng>
	<phòng loại="ĐÔI"><tên>phòng 2 người</tên></phòng>
	<phòng loại="ĐÔI"><tên>phòng gia đình</tên></phòng>
</khách_sạn>`;
	const result = await transform(hotels, {
		city: "title-case(//@thành_phố)",
		rooms: [
			"//phòng",
			{
				name: "title-case(tên)",
				type: "lower-case(@loại)",
				note: "upper-case(ghi_chú)",
				short: "concat(substring(tên, 1, 7), '…')",
			},
		],
		double: ["//phòng[lower-case(@loại) = 'đôi']", "tên"],
		long: ["//phòng[string-length(tên) > 14]", "tên"],
		slug: "string-join(//phòng[2]/tên, '')",
	});
	t.deepEqual(result, {
		city: "Đà Nẵng",
		rooms: [
			{ name: "Phòng Hướng Biển", type: "đơn", note: "CÓ BAN CÔNG", short: "phòng h…" },
			{ name: "Phòng 2 Người", type: "đôi", note: "", short: "phòng 2…" },
			{ name: "Phòng Gia Đình", type: "đôi", note: "", short: "phòng g…" },
		],
		double: ["phòng 2 người", "phòng gia đình"],
		long: ["phòng hướng biển"],
		slug: "phòng 2 người",
	});
	t.end();
});
