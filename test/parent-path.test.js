const t = require("tape");
const { transform } = require("../");

const xml = `<order id="A-17">
	<customer>An</customer>
	<item><name>Shirt</name><tag>sale</tag><tag>new</tag></item>
	<item><name>Hat</name><tag>sale</tag></item>
</order>`;

t.test("../ goes up to the parent of an item", async (t) => {
	const result = await transform(xml, [
		"order/item",
		{
			name: "name",
			order: "../@id",
			customer: "upper-case(../customer)",
			items: "count(../item)",
			first: "../item[1]/name",
			names: ["../item", "name"],
			tags: ["tag", { tag: ".", item: "../name", order: "../../@id" }],
		},
	]);
	const shared = {
		order: "A-17",
		customer: "AN",
		items: 2,
		first: "Shirt",
		names: ["Shirt", "Hat"],
	};
	t.deepEqual(result, [
		{
			name: "Shirt",
			...shared,
			tags: [
				{ tag: "sale", item: "Shirt", order: "A-17" },
				{ tag: "new", item: "Shirt", order: "A-17" },
			],
		},
		{ name: "Hat", ...shared, tags: [{ tag: "sale", item: "Hat", order: "A-17" }] },
	]);
	t.end();
});

t.test(".. at the end of a path and above the root", async (t) => {
	const result = await transform(xml, {
		parents: ["//tag/..", "name"],
		above: "../order/@id",
	});
	t.deepEqual(result, { parents: ["Shirt", "Hat"], above: "" });
	t.end();
});
