/**
 * camaro - C++98 native transformation core
 *
 * Copyright (c) Camaro contributors
 * SPDX-License-Identifier: MIT
 */

#include "camaro.h"

#include "json_writer.hpp"
#include "template_value.hpp"
#include "utf8.hpp"

#include "pugixml.hpp"

#include <math.h>
#include <new>
#include <stdlib.h>
#include <string.h>
#include <time.h>
#include <wchar.h>

static const unsigned int kParseOptions = pugi::parse_cdata | pugi::parse_escapes | pugi::parse_eol | pugi::parse_wconv_attribute;

struct XPathEntry
{
	XPathEntry* next;
	char* expression;
	size_t expression_size;
	pugi::xpath_query query;

	XPathEntry()
	    : next(0)
	    , expression(0)
	    , expression_size(0)
	{
	}
};

struct TemplateEntry
{
	TemplateEntry* next;
	unsigned int id;
	char* source;
	size_t source_size;
	CamaroArena arena;
	TemplateValue* value;
	XPathEntry* xpath;
};

/** An element in a list of siblings. Indexes are relative to the first element of that list. */
struct NamedChild
{
	pugi::xml_node node;
	unsigned int hash;
	/** Index of the next sibling with the same name plus one, or 0. */
	unsigned int next_same;
	/** Index of the last sibling with the same name; only kept up to date on the first one. */
	unsigned int last_same;
	bool is_first;
};

struct camaro_context
{
	camaro_allocator allocator;
	TemplateEntry* templates;
	TemplateEntry* templates_tail;
	TemplateEntry** templates_by_id;
	unsigned int template_count;
	unsigned int templates_capacity;
	camaro_owned_bytes json_scratch;
	wchar_t* xpath_scratch;
	size_t xpath_scratch_capacity;
	char* utf8_scratch;
	size_t utf8_scratch_capacity;
	/** The child lists of all elements being written by toJson, innermost last. */
	NamedChild* children;
	size_t children_size;
	size_t children_capacity;
	/** Hash table used while a child list is built. */
	unsigned int* child_slots;
	size_t child_slots_capacity;
	pugi::xml_document inplace_document;
};

namespace
{

static void* defaultAllocate(void*, size_t size)
{
	return malloc(size);
}

static void* defaultReallocate(void*, void* pointer, size_t size)
{
	return realloc(pointer, size);
}

static void defaultFree(void*, void* pointer)
{
	free(pointer);
}

static camaro_allocator defaultAllocator()
{
	camaro_allocator result;
	result.allocate = defaultAllocate;
	result.reallocate = defaultReallocate;
	result.free = defaultFree;
	result.user_data = 0;
	return result;
}

static bool validBytes(camaro_bytes value)
{
	return value.data || value.size == 0;
}

static camaro_status parseStatus(const pugi::xml_parse_result& result)
{
	if (result)
		return CAMARO_STATUS_OK;
	if (result.status == pugi::status_out_of_memory)
		return CAMARO_STATUS_OUT_OF_MEMORY;
	if (result.status == pugi::status_internal_error)
		return CAMARO_STATUS_INTERNAL_ERROR;
	return CAMARO_STATUS_INVALID_XML;
}

static void initializeOwnedBytes(camaro_owned_bytes& value, const camaro_allocator& allocator)
{
	value.data = 0;
	value.size = 0;
	value.capacity = 0;
	value.allocator = allocator;
}

static bool equalBytes(const char* left, size_t left_size, const unsigned char* right, size_t right_size)
{
	return left_size == right_size && (left_size == 0 || memcmp(left, right, left_size) == 0);
}

static TemplateEntry* findTemplate(camaro_context& context, camaro_bytes source)
{
	for (TemplateEntry* entry = context.templates; entry; entry = entry->next)
		if (equalBytes(entry->source, entry->source_size, source.data, source.size))
			return entry;

	return 0;
}

static TemplateEntry* findTemplate(camaro_context& context, unsigned int id)
{
	if (id == 0 || id > context.template_count)
		return 0;
	return context.templates_by_id[id - 1];
}

static double cachedNan()
{
	static double value = strtod("nan", 0);
	return value;
}

static bool ensureUtf8Scratch(camaro_context& context, size_t required)
{
	if (required == static_cast<size_t>(-1))
		return false;
	if (required + 1 <= context.utf8_scratch_capacity)
		return true;

	char* buffer = static_cast<char*>(context.allocator.reallocate(context.allocator.user_data, context.utf8_scratch, required + 1));
	if (!buffer)
		return false;
	context.utf8_scratch = buffer;
	context.utf8_scratch_capacity = required + 1;
	return true;
}

static bool wideToUtf8Scratch(camaro_context& context, const wchar_t* data, size_t size, const char*& output, size_t& output_size)
{
	size_t required = camaroWideToUtf8Length(data, size);
	if (!ensureUtf8Scratch(context, required))
		return false;
	camaroWideToUtf8(data, size, context.utf8_scratch);
	output = context.utf8_scratch;
	output_size = required;
	return true;
}

static camaro_status writeWideString(camaro_context& context, JsonWriter& writer, const wchar_t* data, size_t size)
{
	const char* value = 0;
	size_t value_size = 0;
	if (!wideToUtf8Scratch(context, data, size, value, value_size))
		return CAMARO_STATUS_OUT_OF_MEMORY;
	writer.writeString(value, value_size);
	return writer.status();
}

static camaro_status writeWideKey(camaro_context& context, JsonWriter& writer, const wchar_t* data, size_t size)
{
	const char* value = 0;
	size_t value_size = 0;
	if (!wideToUtf8Scratch(context, data, size, value, value_size))
		return CAMARO_STATUS_OUT_OF_MEMORY;
	StringView key = {value, value_size};
	writer.writeKey(key);
	return writer.status();
}

static void destroyXPathEntries(camaro_context& context, XPathEntry* entry)
{
	while (entry)
	{
		XPathEntry* next = entry->next;
		char* expression = entry->expression;
		entry->~XPathEntry();
		if (expression)
			context.allocator.free(context.allocator.user_data, expression);
		context.allocator.free(context.allocator.user_data, entry);
		entry = next;
	}
}

static void destroyTemplateEntry(camaro_context& context, TemplateEntry* entry)
{
	if (!entry)
		return;

	destroyXPathEntries(context, entry->xpath);
	entry->arena.destroy();
	if (entry->source)
		context.allocator.free(context.allocator.user_data, entry->source);
	context.allocator.free(context.allocator.user_data, entry);
}

static camaro_status createTemplate(camaro_context& context, camaro_bytes source, TemplateEntry*& result)
{
	result = 0;
	TemplateEntry* entry = static_cast<TemplateEntry*>(context.allocator.allocate(context.allocator.user_data, sizeof(TemplateEntry)));
	if (!entry)
		return CAMARO_STATUS_OUT_OF_MEMORY;
	memset(entry, 0, sizeof(*entry));
	entry->arena.init(context.allocator);

	entry->source = static_cast<char*>(context.allocator.allocate(context.allocator.user_data, source.size + 1));
	if (!entry->source)
	{
		destroyTemplateEntry(context, entry);
		return CAMARO_STATUS_OUT_OF_MEMORY;
	}
	if (source.size)
		memcpy(entry->source, source.data, source.size);
	entry->source[source.size] = '\0';
	entry->source_size = source.size;

	camaro_status status = parseTemplate(entry->arena, source, entry->value);
	if (status != CAMARO_STATUS_OK)
	{
		destroyTemplateEntry(context, entry);
		return status;
	}

	entry->id = ++context.template_count;
	if (context.template_count > context.templates_capacity)
	{
		unsigned int capacity = context.templates_capacity ? context.templates_capacity * 2 : 8;
		while (capacity < context.template_count)
			capacity *= 2;
		void* memory = context.allocator.reallocate(context.allocator.user_data, context.templates_by_id, sizeof(TemplateEntry*) * capacity);
		if (!memory)
		{
			--context.template_count;
			destroyTemplateEntry(context, entry);
			return CAMARO_STATUS_OUT_OF_MEMORY;
		}
		context.templates_by_id = static_cast<TemplateEntry**>(memory);
		context.templates_capacity = capacity;
	}
	context.templates_by_id[entry->id - 1] = entry;
	if (context.templates_tail)
		context.templates_tail->next = entry;
	else
		context.templates = entry;
	context.templates_tail = entry;
	result = entry;
	return CAMARO_STATUS_OK;
}

static camaro_status getTemplate(camaro_context& context, camaro_bytes source, TemplateEntry*& result)
{
	result = findTemplate(context, source);
	if (result)
		return CAMARO_STATUS_OK;
	return createTemplate(context, source, result);
}

static camaro_status getQuery(camaro_context& context, TemplateEntry& transform_template, const TemplateValue& value, pugi::xpath_query*& result)
{
	result = value.query;
	if (result)
		return CAMARO_STATUS_OK;

	StringView expression = value.string;
	for (XPathEntry* entry = transform_template.xpath; entry; entry = entry->next)
	{
		if (entry->expression_size == expression.size && memcmp(entry->expression, expression.data, expression.size) == 0)
		{
			result = value.query = &entry->query;
			return CAMARO_STATUS_OK;
		}
	}

	void* memory = context.allocator.allocate(context.allocator.user_data, sizeof(XPathEntry));
	if (!memory)
		return CAMARO_STATUS_OUT_OF_MEMORY;
	XPathEntry* entry = new (memory) XPathEntry();
	entry->expression = static_cast<char*>(context.allocator.allocate(context.allocator.user_data, expression.size + 1));
	if (!entry->expression)
	{
		entry->~XPathEntry();
		context.allocator.free(context.allocator.user_data, entry);
		return CAMARO_STATUS_OUT_OF_MEMORY;
	}
	memcpy(entry->expression, expression.data, expression.size);
	entry->expression[expression.size] = '\0';
	entry->expression_size = expression.size;

	size_t wide_size = camaroUtf8ToWideLength(expression.data, expression.size);
	wchar_t* wide_expression = static_cast<wchar_t*>(context.allocator.allocate(context.allocator.user_data, (wide_size + 1) * sizeof(wchar_t)));
	if (!wide_expression)
	{
		context.allocator.free(context.allocator.user_data, entry->expression);
		entry->~XPathEntry();
		context.allocator.free(context.allocator.user_data, entry);
		return CAMARO_STATUS_OUT_OF_MEMORY;
	}
	camaroUtf8ToWide(expression.data, expression.size, wide_expression);
	entry->query.~xpath_query();
	new (&entry->query) pugi::xpath_query(wide_expression);
	context.allocator.free(context.allocator.user_data, wide_expression);
	entry->next = transform_template.xpath;
	transform_template.xpath = entry;
	result = value.query = &entry->query;
	return CAMARO_STATUS_OK;
}

static pugi::xml_node contextNode(const pugi::xpath_node& node)
{
	return node.node();
}

/** The document that the context belongs to; attributes have no node of their own. */
static pugi::xml_node documentNode(const pugi::xpath_node& context)
{
	return context.node() ? context.node().root() : context.parent().root();
}

static pugi::xml_node pathStart(const pugi::xpath_node& context, const TemplateValue& path)
{
	return path.path_absolute ? documentNode(context) : contextNode(context);
}

/** Find the first node of a simple path in document order, looking into every matching parent. */
static pugi::xpath_node findSimplePath(pugi::xml_node node, const TemplateValue& path, const PathSegment* segment)
{
	if (!segment)
	{
		if (!path.path_has_attribute)
			return pugi::xpath_node(node);
		pugi::xml_attribute attribute = node.attribute(path.attribute_segment.name);
		return attribute ? pugi::xpath_node(attribute, node) : pugi::xpath_node();
	}

	for (pugi::xml_node child = node.child(segment->name); child; child = child.next_sibling(segment->name))
	{
		pugi::xpath_node result = findSimplePath(child, path, segment->next);
		if (result)
			return result;
	}
	return pugi::xpath_node();
}

/** Get the XPath string-value without copying it. Returns null when it has to be joined from several nodes. */
static const wchar_t* directStringValue(const pugi::xpath_node& target)
{
	if (target.attribute())
		return target.attribute().value();

	pugi::xml_node child = target.node().first_child();
	if (!child)
		return L"";
	bool is_text = child.type() == pugi::node_pcdata || child.type() == pugi::node_cdata;
	return is_text && !child.next_sibling() ? child.value() : 0;
}

static bool isXmlSpace(wchar_t c)
{
	return c == L' ' || c == L'\t' || c == L'\n' || c == L'\r';
}

static bool isDigit(wchar_t c)
{
	return c >= L'0' && c <= L'9';
}

/** XPath number(): an optional minus sign and a decimal number, where wcstod() also takes prefixes, exponents and hex. */
static double stringToNumber(const wchar_t* text)
{
	while (isXmlSpace(*text))
		++text;

	const wchar_t* end = text;
	if (*end == L'-')
		++end;
	if (!isDigit(end[0]) && (end[0] != L'.' || !isDigit(end[1])))
		return cachedNan();
	while (isDigit(*end))
		++end;
	if (*end == L'.')
		++end;
	while (isDigit(*end))
		++end;
	while (isXmlSpace(*end))
		++end;
	return *end ? cachedNan() : wcstod(text, 0);
}

/** Compare the XPath string-value of an element, i.e. all of its descendant text, without building it. */
static bool stringValueEquals(pugi::xml_node root, const wchar_t* expected)
{
	for (pugi::xml_node node = root.first_child(); node;)
	{
		if (node.type() == pugi::node_pcdata || node.type() == pugi::node_cdata)
		{
			size_t size = wcslen(node.value());
			if (wcsncmp(expected, node.value(), size) != 0)
				return false;
			expected += size;
		}

		pugi::xml_node next = node.first_child();
		while (!next && node != root)
		{
			next = node.next_sibling();
			if (!next)
				node = node.parent();
		}
		node = next;
	}
	return *expected == '\0';
}

/** `name = "literal"` holds when any matching child has that string-value. */
static bool fastBoolean(pugi::xml_node context, const TemplateValue& value)
{
	const wchar_t* name = value.boolean_left;
	for (pugi::xml_node child = context.child(name); child; child = child.next_sibling(name))
		if (stringValueEquals(child, value.boolean_right))
			return true;
	return false;
}

static camaro_status writeXPathString(camaro_context& context, TemplateEntry& transform_template, const pugi::xpath_node& node, const TemplateValue& value, JsonWriter& writer)
{
	if (value.string.size && value.string.data[0] == '#')
	{
		writer.writeString(value.string.data + 1, value.string.size - 1);
		return writer.status();
	}
	if (value.simple_nav_path)
	{
		pugi::xpath_node target = findSimplePath(pathStart(node, value), value, value.path_segments);
		if (!target)
		{
			writer.writeEmptyString();
			return writer.status();
		}
		const wchar_t* text = directStringValue(target);
		if (text)
			return writeWideString(context, writer, text, wcslen(text));
	}

	pugi::xpath_query* query = 0;
	camaro_status status = getQuery(context, transform_template, value, query);
	if (status != CAMARO_STATUS_OK)
		return status;
	// Evaluate again only if the result did not fit.
	size_t required = query->evaluate_string(context.xpath_scratch, context.xpath_scratch_capacity, node);
	if (required <= 1)
	{
		writer.writeEmptyString();
		return writer.status();
	}
	if (required > context.xpath_scratch_capacity)
	{
		// Grow in steps, so that slowly growing results do not all need a second evaluation.
		size_t capacity = context.xpath_scratch_capacity ? context.xpath_scratch_capacity : 256;
		while (capacity < required)
			capacity *= 2;
		wchar_t* buffer = static_cast<wchar_t*>(context.allocator.reallocate(context.allocator.user_data, context.xpath_scratch, capacity * sizeof(wchar_t)));
		if (!buffer)
			return CAMARO_STATUS_OUT_OF_MEMORY;
		context.xpath_scratch = buffer;
		context.xpath_scratch_capacity = capacity;
		query->evaluate_string(context.xpath_scratch, context.xpath_scratch_capacity, node);
	}
	return writeWideString(context, writer, context.xpath_scratch, required - 1);
}

/**
 * Copy text that already is a JSON number, without surrounding spaces, to output. Returns its size, or 0 for
 * anything that has to be converted: other notations, long numbers, and negative zero, which is written as 0.
 */
static size_t copyJsonNumber(const wchar_t* text, char* output, size_t capacity)
{
	while (isXmlSpace(*text))
		++text;

	const wchar_t* end = text;
	bool negative = *end == L'-';
	if (negative)
		++end;
	if (!isDigit(*end) || (*end == L'0' && isDigit(end[1])))
		return 0;

	bool is_zero = true;
	for (; isDigit(*end); ++end)
		is_zero = is_zero && *end == L'0';
	if (*end == L'.')
	{
		++end;
		if (!isDigit(*end))
			return 0;
		for (; isDigit(*end); ++end)
			is_zero = is_zero && *end == L'0';
	}

	size_t size = static_cast<size_t>(end - text);
	while (isXmlSpace(*end))
		++end;
	if (*end || size > capacity || (negative && is_zero))
		return 0;

	for (size_t i = 0; i < size; ++i)
		output[i] = static_cast<char>(text[i]);
	return size;
}

static camaro_status writeXPathNumber(camaro_context& context, TemplateEntry& transform_template, const pugi::xpath_node& node, const TemplateValue& value, JsonWriter& writer, bool& has_nan)
{
	if (value.fast_number)
	{
		pugi::xpath_node target = findSimplePath(pathStart(node, value), value, value.path_segments);
		const wchar_t* text = target ? directStringValue(target) : L"";
		if (text)
		{
			char buffer[64];
			size_t size = copyJsonNumber(text, buffer, sizeof(buffer));
			if (size)
				writer.writeNumberText(buffer, size);
			else
				writer.writeNumber(stringToNumber(text), has_nan);
			return writer.status();
		}
	}
	pugi::xpath_query* query = 0;
	camaro_status status = getQuery(context, transform_template, value, query);
	if (status != CAMARO_STATUS_OK)
		return status;
	writer.writeNumber(query->evaluate_number(node), has_nan);
	return writer.status();
}

static camaro_status queryBoolean(camaro_context& context, TemplateEntry& transform_template, const pugi::xpath_node& node, const TemplateValue& value, bool& result)
{
	if (value.fast_boolean)
	{
		result = fastBoolean(contextNode(node), value);
		return CAMARO_STATUS_OK;
	}
	pugi::xpath_query* query = 0;
	camaro_status status = getQuery(context, transform_template, value, query);
	if (status == CAMARO_STATUS_OK)
		result = query->evaluate_boolean(node);
	return status;
}

/** `count(a) > 1` starts with a number function, but the result of the whole expression is a boolean. */
static camaro_status getReturnType(camaro_context& context, TemplateEntry& transform_template, const TemplateValue& value, TemplateValue::ReturnType& result)
{
	result = value.return_type;
	if (result != TemplateValue::kReturnNumber || value.fast_number)
		return CAMARO_STATUS_OK;

	pugi::xpath_query* query = 0;
	camaro_status status = getQuery(context, transform_template, value, query);
	if (status == CAMARO_STATUS_OK && query->return_type() == pugi::xpath_type_boolean)
		result = TemplateValue::kReturnBoolean;
	return status;
}

static camaro_status writeValue(camaro_context& context, TemplateEntry& transform_template, const pugi::xpath_node& node, const TemplateValue& value, JsonWriter& writer, bool& has_nan);

static camaro_status writeArrayItem(camaro_context& context, TemplateEntry& transform_template, const pugi::xpath_node& node, const TemplateValue& inner, JsonWriter& writer, bool& has_nan)
{
	if (inner.kind == TemplateValue::kObject)
	{
		writer.beginObject();
		for (TemplateMember* member = inner.members; member; member = member->next)
		{
			writer.writeKey(member->key);
			camaro_status status = writeValue(context, transform_template, node, *member->value, writer, has_nan);
			if (status != CAMARO_STATUS_OK)
				return status;
		}
		writer.endObject();
		return writer.status();
	}
	if (inner.kind == TemplateValue::kString)
		return writeValue(context, transform_template, node, inner, writer, has_nan);
	return CAMARO_STATUS_OK;
}

static camaro_status visitSimplePath(camaro_context& context, TemplateEntry& transform_template, pugi::xml_node node, const TemplateValue& path, PathSegment* segment, const TemplateValue& inner, JsonWriter& writer, bool& has_nan)
{
	if (!segment)
		return writeArrayItem(context, transform_template, pugi::xpath_node(node), inner, writer, has_nan);

	for (pugi::xml_node child = node.child(segment->name); child; child = child.next_sibling(segment->name))
	{
		camaro_status status = visitSimplePath(context, transform_template, child, path, segment->next, inner, writer, has_nan);
		if (status != CAMARO_STATUS_OK)
			return status;
	}
	return CAMARO_STATUS_OK;
}

static camaro_status visitDescendants(camaro_context& context, TemplateEntry& transform_template, pugi::xml_node root, const TemplateValue& path, const TemplateValue& inner, JsonWriter& writer, bool& has_nan)
{
	for (pugi::xml_node node = root; node;)
	{
		if (node.type() == pugi::node_element && wcscmp(node.name(), path.descendant_name) == 0)
		{
			camaro_status status = writeArrayItem(context, transform_template, pugi::xpath_node(node), inner, writer, has_nan);
			if (status != CAMARO_STATUS_OK)
				return status;
		}
		pugi::xml_node child = node.first_child();
		if (child)
		{
			node = child;
			continue;
		}
		while (node && node != root && !node.next_sibling())
			node = node.parent();
		if (node == root)
			break;
		node = node.next_sibling();
	}
	return CAMARO_STATUS_OK;
}

static camaro_status writeArray(camaro_context& context, TemplateEntry& transform_template, const pugi::xpath_node& node, const TemplateValue& value, JsonWriter& writer, bool& has_nan)
{
	writer.beginArray();
	if (!value.items)
	{
		writer.endArray();
		return writer.status();
	}
	if (value.item_count < 2)
		return CAMARO_STATUS_INVALID_TEMPLATE;

	const TemplateValue& path = *value.items->value;
	const TemplateValue& inner = *value.items->next->value;
	if (path.kind != TemplateValue::kString)
		return CAMARO_STATUS_INVALID_TEMPLATE;

	camaro_status status = CAMARO_STATUS_OK;
	if (path.simple_nav_path && !path.path_has_attribute)
		status = visitSimplePath(context, transform_template, pathStart(node, path), path, path.path_segments, inner, writer, has_nan);
	else if (path.simple_descendant_name)
		status = visitDescendants(context, transform_template, documentNode(node), path, inner, writer, has_nan);
	else
	{
		pugi::xpath_query* query = 0;
		status = getQuery(context, transform_template, path, query);
		if (status == CAMARO_STATUS_OK)
		{
			pugi::xpath_node_set nodes = query->evaluate_node_set(node);
			for (size_t i = 0; i < nodes.size() && status == CAMARO_STATUS_OK; ++i)
				status = writeArrayItem(context, transform_template, nodes[i], inner, writer, has_nan);
		}
	}
	if (status != CAMARO_STATUS_OK)
		return status;
	writer.endArray();
	return writer.status();
}

static camaro_status writeValue(camaro_context& context, TemplateEntry& transform_template, const pugi::xpath_node& node, const TemplateValue& value, JsonWriter& writer, bool& has_nan)
{
	if (value.kind == TemplateValue::kArray)
		return writeArray(context, transform_template, node, value, writer, has_nan);
	if (value.kind == TemplateValue::kObject)
	{
		writer.beginObject();
		for (TemplateMember* member = value.members; member; member = member->next)
		{
			writer.writeKey(member->key);
			camaro_status status = writeValue(context, transform_template, node, *member->value, writer, has_nan);
			if (status != CAMARO_STATUS_OK)
				return status;
		}
		writer.endObject();
		return writer.status();
	}

	if (value.string.empty())
	{
		writer.writeEmptyString();
		return writer.status();
	}

	TemplateValue::ReturnType return_type;
	camaro_status status = getReturnType(context, transform_template, value, return_type);
	if (status != CAMARO_STATUS_OK)
		return status;

	if (return_type == TemplateValue::kReturnString)
		return writeXPathString(context, transform_template, node, value, writer);
	if (return_type == TemplateValue::kReturnNumber)
		return writeXPathNumber(context, transform_template, node, value, writer, has_nan);

	bool boolean = false;
	status = queryBoolean(context, transform_template, node, value, boolean);
	if (status == CAMARO_STATUS_OK)
		writer.writeBool(boolean);
	return status == CAMARO_STATUS_OK ? writer.status() : status;
}

static camaro_status transformDocument(camaro_context& context, pugi::xml_document& document, TemplateEntry& transform_template, camaro_transform_result& result)
{
	JsonWriter writer(context.allocator, context.json_scratch);
	writer.reserve(2048);
	bool has_nan = false;
	camaro_status status;
	pugi::xpath_node root(document);

	if (transform_template.value->kind == TemplateValue::kArray)
		status = writeArray(context, transform_template, root, *transform_template.value, writer, has_nan);
	else
	{
		writer.beginObject();
		status = CAMARO_STATUS_OK;
		for (TemplateMember* member = transform_template.value->members; member && status == CAMARO_STATUS_OK; member = member->next)
		{
			writer.writeKey(member->key);
			status = writeValue(context, transform_template, root, *member->value, writer, has_nan);
		}
		writer.endObject();
	}

	if (status == CAMARO_STATUS_OK)
		status = writer.status();
	if (status != CAMARO_STATUS_OK)
		return status;

	writer.release(result.json);
	result.has_nan = has_nan ? 1 : 0;
	return CAMARO_STATUS_OK;
}

static camaro_status transformCopy(camaro_context& context, camaro_bytes xml, TemplateEntry& transform_template, camaro_transform_result& result)
{
	pugi::xml_document document;
	pugi::xml_parse_result parsed = document.load_buffer(xml.data, xml.size, kParseOptions, pugi::encoding_utf8);
	if (!parsed)
		return parseStatus(parsed);
	return transformDocument(context, document, transform_template, result);
}

static camaro_status transformInPlace(camaro_context& context, unsigned char* xml, size_t xml_size, TemplateEntry& transform_template, camaro_transform_result& result)
{
	pugi::xml_parse_result parsed = context.inplace_document.load_buffer_inplace(xml, xml_size + 1, kParseOptions, pugi::encoding_utf8);
	if (!parsed)
		return parseStatus(parsed);
	return transformDocument(context, context.inplace_document, transform_template, result);
}

static unsigned int hashName(const wchar_t* name)
{
	unsigned int hash = 2166136261u;
	for (; *name; ++name)
		hash = (hash ^ static_cast<unsigned int>(*name)) * 16777619u;
	return hash ^ (hash >> 15);
}

static bool ensureChildren(camaro_context& context, size_t required)
{
	if (required <= context.children_capacity)
		return true;
	size_t capacity = context.children_capacity ? context.children_capacity : 64;
	while (capacity < required)
		capacity *= 2;
	void* memory = context.allocator.reallocate(context.allocator.user_data, context.children, capacity * sizeof(NamedChild));
	if (!memory)
		return false;
	context.children = static_cast<NamedChild*>(memory);
	context.children_capacity = capacity;
	return true;
}

static bool ensureChildSlots(camaro_context& context, size_t required)
{
	if (required <= context.child_slots_capacity)
		return true;
	void* memory = context.allocator.reallocate(context.allocator.user_data, context.child_slots, required * sizeof(unsigned int));
	if (!memory)
		return false;
	context.child_slots = static_cast<unsigned int*>(memory);
	context.child_slots_capacity = required;
	return true;
}

/** Append the child elements of parent to context.children and link those with the same name. */
static camaro_status collectChildren(camaro_context& context, pugi::xml_node parent, size_t& count)
{
	count = 0;
	for (pugi::xml_node child = parent.first_child(); child; child = child.next_sibling())
		if (child.type() == pugi::node_element)
			++count;
	if (!count)
		return CAMARO_STATUS_OK;

	size_t slot_count = 8;
	while (slot_count < count * 2)
		slot_count *= 2;
	if (!ensureChildren(context, context.children_size + count) || !ensureChildSlots(context, slot_count))
		return CAMARO_STATUS_OUT_OF_MEMORY;

	NamedChild* children = context.children + context.children_size;
	unsigned int* slots = context.child_slots;
	memset(slots, 0, slot_count * sizeof(unsigned int));

	unsigned int index = 0;
	for (pugi::xml_node node = parent.first_child(); node; node = node.next_sibling())
	{
		if (node.type() != pugi::node_element)
			continue;

		NamedChild* child = new (&children[index]) NamedChild();
		child->node = node;
		child->hash = hashName(node.name());
		child->next_same = 0;
		child->last_same = index;

		size_t slot = child->hash & (slot_count - 1);
		while (slots[slot])
		{
			const NamedChild& other = children[slots[slot] - 1];
			if (other.hash == child->hash && wcscmp(other.node.name(), node.name()) == 0)
				break;
			slot = (slot + 1) & (slot_count - 1);
		}

		child->is_first = slots[slot] == 0;
		if (child->is_first)
			slots[slot] = index + 1;
		else
		{
			NamedChild& first = children[slots[slot] - 1];
			children[first.last_same].next_same = index + 1;
			first.last_same = index;
		}
		++index;
	}

	context.children_size += count;
	return CAMARO_STATUS_OK;
}

static void trimText(const wchar_t*& data, size_t& size)
{
	while (size && (*data == L' ' || *data == L'\t' || *data == L'\n' || *data == L'\r'))
	{
		++data;
		--size;
	}
	while (size && (data[size - 1] == L' ' || data[size - 1] == L'\t' || data[size - 1] == L'\n' || data[size - 1] == L'\r'))
		--size;
}

static camaro_status collectElementText(camaro_context& context, pugi::xml_node node, char*& text, size_t& text_size)
{
	text = 0;
	text_size = 0;
	for (pugi::xml_node child = node.first_child(); child; child = child.next_sibling())
	{
		if (child.type() != pugi::node_pcdata && child.type() != pugi::node_cdata)
			continue;
		const wchar_t* value = child.value();
		size_t size = wcslen(value);
		trimText(value, size);
		text_size += camaroWideToUtf8Length(value, size);
	}
	if (!text_size)
		return CAMARO_STATUS_OK;

	text = static_cast<char*>(context.allocator.allocate(context.allocator.user_data, text_size + 1));
	if (!text)
		return CAMARO_STATUS_OUT_OF_MEMORY;
	size_t offset = 0;
	for (pugi::xml_node child = node.first_child(); child; child = child.next_sibling())
	{
		if (child.type() != pugi::node_pcdata && child.type() != pugi::node_cdata)
			continue;
		const wchar_t* value = child.value();
		size_t size = wcslen(value);
		trimText(value, size);
		if (size)
		{
			char* end = camaroWideToUtf8(value, size, text + offset);
			offset = static_cast<size_t>(end - text);
		}
	}
	return CAMARO_STATUS_OK;
}

static camaro_status writeXmlElement(camaro_context& context, pugi::xml_node node, JsonWriter& writer);

static camaro_status writeXmlChildren(camaro_context& context, pugi::xml_node parent, JsonWriter& writer)
{
	size_t base = context.children_size;
	size_t count = 0;
	camaro_status status = collectChildren(context, parent, count);

	for (size_t i = 0; i < count && status == CAMARO_STATUS_OK; ++i)
	{
		// Copied, because writing an element can move context.children.
		NamedChild child = context.children[base + i];
		if (!child.is_first)
			continue;

		status = writeWideKey(context, writer, child.node.name(), wcslen(child.node.name()));
		if (status != CAMARO_STATUS_OK)
			break;
		if (!child.next_same)
		{
			status = writeXmlElement(context, child.node, writer);
			continue;
		}

		writer.beginArray();
		status = writeXmlElement(context, child.node, writer);
		while (child.next_same && status == CAMARO_STATUS_OK)
		{
			child = context.children[base + child.next_same - 1];
			status = writeXmlElement(context, child.node, writer);
		}
		writer.endArray();
	}

	context.children_size = base;
	return status == CAMARO_STATUS_OK ? writer.status() : status;
}

static camaro_status writeXmlElement(camaro_context& context, pugi::xml_node node, JsonWriter& writer)
{
	bool has_attributes = node.first_attribute();
	bool has_children = node.first_child() && node.first_child().type() == pugi::node_element;
	if (!has_children)
		for (pugi::xml_node child = node.first_child(); child; child = child.next_sibling())
			if (child.type() == pugi::node_element)
				has_children = true;

	char* text = 0;
	size_t text_size = 0;
	camaro_status status = collectElementText(context, node, text, text_size);
	if (status != CAMARO_STATUS_OK)
		return status;

	if (!has_attributes && !has_children && text_size)
		writer.writeString(text, text_size);
	else
	{
		writer.beginObject();
		if (has_attributes)
		{
			writer.writeKey("$");
			writer.beginObject();
			for (pugi::xml_attribute attribute = node.first_attribute(); attribute; attribute = attribute.next_attribute())
			{
				status = writeWideKey(context, writer, attribute.name(), wcslen(attribute.name()));
				if (status != CAMARO_STATUS_OK)
				{
					if (text)
						context.allocator.free(context.allocator.user_data, text);
					return status;
				}
				status = writeWideString(context, writer, attribute.value(), wcslen(attribute.value()));
				if (status != CAMARO_STATUS_OK)
				{
					if (text)
						context.allocator.free(context.allocator.user_data, text);
					return status;
				}
			}
			writer.endObject();
		}
		status = writeXmlChildren(context, node, writer);
		if (status == CAMARO_STATUS_OK && text_size)
		{
			writer.writeKey("_text");
			writer.writeString(text, text_size);
		}
		writer.endObject();
	}

	if (text)
		context.allocator.free(context.allocator.user_data, text);
	return status == CAMARO_STATUS_OK ? writer.status() : status;
}

class XmlBufferWriter : public pugi::xml_writer
{
public:
	explicit XmlBufferWriter(JsonWriter& writer)
	    : writer_(writer)
	{
	}

	virtual void write(const void* data, size_t size)
	{
		writer_.append(static_cast<const char*>(data), size);
	}

private:
	JsonWriter& writer_;
};

static double nowMilliseconds()
{
	return static_cast<double>(clock()) * 1000.0 / static_cast<double>(CLOCKS_PER_SEC);
}

} // namespace

extern "C"
{

camaro_status camaro_context_create(const camaro_allocator* allocator, camaro_context** context)
{
	if (!context)
		return CAMARO_STATUS_INVALID_ARGUMENT;
	*context = 0;

	camaro_allocator selected = allocator ? *allocator : defaultAllocator();
	if (!selected.allocate || !selected.reallocate || !selected.free)
		return CAMARO_STATUS_INVALID_ARGUMENT;

	void* memory = selected.allocate(selected.user_data, sizeof(camaro_context));
	if (!memory)
		return CAMARO_STATUS_OUT_OF_MEMORY;
	camaro_context* result = new (memory) camaro_context();
	result->allocator = selected;
	result->templates = 0;
	result->templates_tail = 0;
	result->templates_by_id = 0;
	result->template_count = 0;
	result->templates_capacity = 0;
	initializeOwnedBytes(result->json_scratch, selected);
	result->xpath_scratch = 0;
	result->xpath_scratch_capacity = 0;
	result->utf8_scratch = 0;
	result->utf8_scratch_capacity = 0;
	result->children = 0;
	result->children_size = 0;
	result->children_capacity = 0;
	result->child_slots = 0;
	result->child_slots_capacity = 0;
	*context = result;
	return CAMARO_STATUS_OK;
}

void camaro_context_destroy(camaro_context* context)
{
	if (!context)
		return;
	TemplateEntry* entry = context->templates;
	while (entry)
	{
		TemplateEntry* next = entry->next;
		destroyTemplateEntry(*context, entry);
		entry = next;
	}
	if (context->templates_by_id)
		context->allocator.free(context->allocator.user_data, context->templates_by_id);
	camaro_owned_bytes_release(&context->json_scratch);
	if (context->xpath_scratch)
		context->allocator.free(context->allocator.user_data, context->xpath_scratch);
	if (context->utf8_scratch)
		context->allocator.free(context->allocator.user_data, context->utf8_scratch);
	if (context->children)
		context->allocator.free(context->allocator.user_data, context->children);
	if (context->child_slots)
		context->allocator.free(context->allocator.user_data, context->child_slots);
	camaro_allocator allocator = context->allocator;
	context->~camaro_context();
	allocator.free(allocator.user_data, context);
}

camaro_status camaro_register_template(camaro_context* context, camaro_bytes json_template, unsigned int* template_id)
{
	if (!context || !template_id || !validBytes(json_template))
		return CAMARO_STATUS_INVALID_ARGUMENT;
	TemplateEntry* entry = 0;
	camaro_status status = getTemplate(*context, json_template, entry);
	if (status == CAMARO_STATUS_OK)
		*template_id = entry->id;
	return status;
}

camaro_status camaro_transform(camaro_context* context, camaro_bytes xml, camaro_bytes json_template, camaro_transform_result* result)
{
	if (!context || !result || !validBytes(xml) || !validBytes(json_template))
		return CAMARO_STATUS_INVALID_ARGUMENT;
	initializeOwnedBytes(result->json, context->allocator);
	result->has_nan = 0;
	TemplateEntry* entry = 0;
	camaro_status status = getTemplate(*context, json_template, entry);
	return status == CAMARO_STATUS_OK ? transformCopy(*context, xml, *entry, *result) : status;
}

camaro_status camaro_transform_with_template_id(camaro_context* context, camaro_bytes xml, unsigned int template_id, camaro_transform_result* result)
{
	if (!context || !result || !validBytes(xml))
		return CAMARO_STATUS_INVALID_ARGUMENT;
	initializeOwnedBytes(result->json, context->allocator);
	result->has_nan = 0;
	TemplateEntry* entry = findTemplate(*context, template_id);
	return entry ? transformCopy(*context, xml, *entry, *result) : CAMARO_STATUS_UNKNOWN_TEMPLATE;
}

camaro_status camaro_transform_in_place(camaro_context* context, unsigned char* xml, size_t xml_size, camaro_bytes json_template, camaro_transform_result* result)
{
	if (!context || !result || !xml || !validBytes(json_template))
		return CAMARO_STATUS_INVALID_ARGUMENT;
	initializeOwnedBytes(result->json, context->allocator);
	result->has_nan = 0;
	TemplateEntry* entry = 0;
	camaro_status status = getTemplate(*context, json_template, entry);
	return status == CAMARO_STATUS_OK ? transformInPlace(*context, xml, xml_size, *entry, *result) : status;
}

camaro_status camaro_transform_in_place_with_template_id(camaro_context* context, unsigned char* xml, size_t xml_size, unsigned int template_id, camaro_transform_result* result)
{
	if (!context || !result || !xml)
		return CAMARO_STATUS_INVALID_ARGUMENT;
	initializeOwnedBytes(result->json, context->allocator);
	result->has_nan = 0;
	TemplateEntry* entry = findTemplate(*context, template_id);
	return entry ? transformInPlace(*context, xml, xml_size, *entry, *result) : CAMARO_STATUS_UNKNOWN_TEMPLATE;
}

camaro_status camaro_profile_transform_in_place_with_template_id(camaro_context* context, unsigned char* xml, size_t xml_size, unsigned int template_id, camaro_profile_result* result)
{
	if (!context || !result || !xml)
		return CAMARO_STATUS_INVALID_ARGUMENT;
	initializeOwnedBytes(result->result.json, context->allocator);
	result->result.has_nan = 0;
	TemplateEntry* entry = findTemplate(*context, template_id);
	if (!entry)
		return CAMARO_STATUS_UNKNOWN_TEMPLATE;

	double started = nowMilliseconds();
	pugi::xml_parse_result parsed = context->inplace_document.load_buffer_inplace(xml, xml_size + 1, kParseOptions, pugi::encoding_utf8);
	double parsed_at = nowMilliseconds();
	camaro_status status = parsed ? transformDocument(*context, context->inplace_document, *entry, result->result) : parseStatus(parsed);
	double finished = nowMilliseconds();
	result->parse_ms = parsed_at - started;
	result->extract_ms = finished - parsed_at;
	return status;
}

camaro_status camaro_profile_parse_in_place(camaro_context* context, unsigned char* xml, size_t xml_size, double* parse_ms)
{
	if (!context || !xml || !parse_ms)
		return CAMARO_STATUS_INVALID_ARGUMENT;
	double started = nowMilliseconds();
	pugi::xml_parse_result parsed = context->inplace_document.load_buffer_inplace(xml, xml_size + 1, kParseOptions, pugi::encoding_utf8);
	*parse_ms = nowMilliseconds() - started;
	return parseStatus(parsed);
}

camaro_status camaro_to_json(camaro_context* context, camaro_bytes xml, camaro_owned_bytes* json)
{
	if (!context || !json || !validBytes(xml))
		return CAMARO_STATUS_INVALID_ARGUMENT;
	initializeOwnedBytes(*json, context->allocator);
	pugi::xml_document document;
	pugi::xml_parse_result parsed = document.load_buffer(xml.data, xml.size, kParseOptions, pugi::encoding_utf8);
	if (!parsed)
		return parseStatus(parsed);

	JsonWriter writer(context->allocator, context->json_scratch);
	writer.reserve(32768);
	writer.beginObject();
	camaro_status status = writeXmlChildren(*context, document, writer);
	writer.endObject();
	if (status == CAMARO_STATUS_OK)
		status = writer.status();
	if (status == CAMARO_STATUS_OK)
		writer.release(*json);
	return status;
}

camaro_status camaro_pretty_print(camaro_context* context, camaro_bytes xml, int indent_size, camaro_owned_bytes* output)
{
	if (!context || !output || !validBytes(xml) || indent_size < 0)
		return CAMARO_STATUS_INVALID_ARGUMENT;
	initializeOwnedBytes(*output, context->allocator);
	pugi::xml_document document;
	pugi::xml_parse_result parsed = document.load_buffer(xml.data, xml.size, kParseOptions, pugi::encoding_utf8);
	if (!parsed)
		return parseStatus(parsed);

	JsonWriter writer(context->allocator);
	XmlBufferWriter xml_writer(writer);
	wchar_t* indent = static_cast<wchar_t*>(context->allocator.allocate(context->allocator.user_data, (static_cast<size_t>(indent_size) + 1) * sizeof(wchar_t)));
	if (!indent)
		return CAMARO_STATUS_OUT_OF_MEMORY;
	for (int i = 0; i < indent_size; ++i)
		indent[i] = L' ';
	indent[indent_size] = 0;
	document.print(xml_writer, indent, pugi::format_default, pugi::encoding_utf8);
	context->allocator.free(context->allocator.user_data, indent);
	camaro_status status = writer.status();
	if (status == CAMARO_STATUS_OK)
		writer.release(*output);
	return status;
}

void camaro_owned_bytes_release(camaro_owned_bytes* bytes)
{
	if (!bytes)
		return;
	if (bytes->data && bytes->allocator.free)
		bytes->allocator.free(bytes->allocator.user_data, bytes->data);
	bytes->data = 0;
	bytes->size = 0;
	bytes->capacity = 0;
}

void camaro_owned_bytes_recycle(camaro_context* context, camaro_owned_bytes* bytes)
{
	if (!bytes)
		return;
	if (!context)
	{
		camaro_owned_bytes_release(bytes);
		return;
	}
	if (bytes->capacity > context->json_scratch.capacity)
	{
		camaro_owned_bytes_release(&context->json_scratch);
		context->json_scratch = *bytes;
		context->json_scratch.size = 0;
		bytes->data = 0;
		bytes->size = 0;
		bytes->capacity = 0;
		return;
	}
	camaro_owned_bytes_release(bytes);
}

const char* camaro_status_string(camaro_status status)
{
	switch (status)
	{
	case CAMARO_STATUS_OK:
		return "ok";
	case CAMARO_STATUS_INVALID_ARGUMENT:
		return "invalid argument";
	case CAMARO_STATUS_OUT_OF_MEMORY:
		return "out of memory";
	case CAMARO_STATUS_INVALID_XML:
		return "invalid xml";
	case CAMARO_STATUS_INVALID_TEMPLATE:
		return "invalid template";
	case CAMARO_STATUS_INVALID_XPATH:
		return "invalid xpath";
	case CAMARO_STATUS_UNKNOWN_TEMPLATE:
		return "unknown transform template";
	default:
		return "internal error";
	}
}

} // extern "C"
