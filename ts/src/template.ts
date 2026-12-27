/**
 * camaro template parsing and evaluation.
 *
 * Templates use the same JSON-shaped syntax as upstream camaro. A string leaf
 * is an XPath expression; the first character `#` makes it a string constant;
 * an array is a projection `[xpath, shape]`; an object describes the output
 * object. The small fast paths below mirror the ones in src/camaro.cpp so that
 * simple navigation does not go through the XPath evaluator.
 */

import { XmlNode } from "./xml";
import {
	createItemContext,
	evaluateBoolean,
	evaluateNodeSet,
	evaluateNumber,
	evaluateString,
	Expression,
	FUNCTIONS,
	isComparison,
	itemStringValue,
	parseXPath,
	stringToNumber,
	XPathContext,
	XPathItem,
} from "./xpath";

export type TemplateNode = TemplateObject | TemplateArray | TemplateString;

export interface TemplateMember {
	key: string;
	value: TemplateNode;
}

export interface TemplateObject {
	kind: "object";
	members: TemplateMember[];
}

export interface TemplateArray {
	kind: "array";
	items: TemplateNode[];
}

type ScalarReturnType = "string" | "number" | "boolean";

export interface TemplateString {
	kind: "string";
	value: string;
	/** Set on first use. */
	returnType?: ScalarReturnType;
}

export interface EvaluationResult {
	valid: boolean;
	value: unknown;
}

const INVALID: EvaluationResult = { valid: false, value: {} };

/** Parse the JSON-serialised template into camaro's compact representation. */
export function parseTemplate(value: unknown): TemplateNode | null {
	if (typeof value === "string") return { kind: "string", value };

	if (Array.isArray(value)) {
		const items: TemplateNode[] = [];
		for (const item of value) {
			const parsed = parseTemplate(item);
			if (!parsed) return null;
			items.push(parsed);
		}
		return { kind: "array", items };
	}

	if (value !== null && typeof value === "object") {
		const members: TemplateMember[] = [];
		for (const key of Object.keys(value as Record<string, unknown>)) {
			const parsed = parseTemplate((value as Record<string, unknown>)[key]);
			if (!parsed) return null;
			members.push({ key, value: parsed });
		}
		return { kind: "object", members };
	}

	return null;
}

export function evaluateTemplate(template: TemplateNode, context: XPathContext): EvaluationResult {
	return evaluateValue(template, context);
}

function evaluateValue(template: TemplateNode, context: XPathContext): EvaluationResult {
	if (template.kind === "object") {
		const output: Record<string, unknown> = {};
		for (const member of template.members) {
			const result = evaluateValue(member.value, context);
			if (!result.valid) return INVALID;
			output[member.key] = result.value;
		}
		return { valid: true, value: output };
	}

	if (template.kind === "array") return evaluateArray(template, context);

	return { valid: true, value: evaluateScalar(template, context) };
}

function evaluateArray(template: TemplateArray, context: XPathContext): EvaluationResult {
	if (template.items.length === 0) return { valid: true, value: [] };
	if (template.items.length < 2) return INVALID;

	const path = template.items[0];
	const inner = template.items[1];
	if (path.kind !== "string") return INVALID;

	const nodes = evaluateArrayPath(path.value, context);
	const output: unknown[] = [];

	for (const item of nodes) {
		const itemContext = createItemContext(item);

		if (inner.kind === "object") {
			const result = evaluateValue(inner, itemContext);
			if (!result.valid) return INVALID;
			output.push(result.value);
		} else if (inner.kind === "string") {
			output.push(evaluateScalar(inner, itemContext));
		}
		// An array nested directly inside an array is accepted by the parser but
		// contributes no item, matching writeArrayItem() in the C++ core.
	}

	return { valid: true, value: output };
}

/* -------------------------------------------------------------------------- */
/* Simple navigation fast paths                                               */
/* -------------------------------------------------------------------------- */

export interface NavPath {
	segments: string[];
	attribute: string | null;
	absolute: boolean;
}

// XPath would read names that start with a digit or a hyphen as numbers or operators.
export const SIMPLE_NAME = /^[A-Za-z_][A-Za-z0-9_-]*$/;

/** Child steps and an optional final attribute, such as `a/b/@c`. */
export function isSimpleNavPath(path: string): boolean {
	return (
		/^\/?(?:@?[A-Za-z_][A-Za-z0-9_-]*(?:\/@?[A-Za-z_][A-Za-z0-9_-]*)*\/?)?$/.test(path) &&
		path !== ""
	);
}

export function parseNavPath(path: string): NavPath | null {
	const segments: string[] = [];
	let attribute: string | null = null;
	let start = path.startsWith("/") ? 1 : 0;

	while (start < path.length) {
		let end = path.indexOf("/", start);
		if (end === -1) end = path.length;

		if (path[start] === "@") {
			if (end !== path.length) return null;
			attribute = path.slice(start + 1, end);
		} else {
			segments.push(path.slice(start, end));
		}
		start = end + 1;
	}

	return { segments, attribute, absolute: path.startsWith("/") };
}

const navPathCache = new Map<string, NavPath | null>();

function cachedNavPath(path: string): NavPath | null {
	let cached = navPathCache.get(path);
	if (cached === undefined) {
		cached = isSimpleNavPath(path) ? parseNavPath(path) : null;
		navPathCache.set(path, cached);
	}
	return cached;
}

/** The document that the context belongs to. */
function documentNode(item: XPathItem): XmlNode {
	let node: XmlNode = item.kind === "attribute" ? item.attribute.owner : item.node;
	while (node.parent) node = node.parent;
	return node;
}

/** The node that a path starts from; attributes have no child nodes. */
function pathStart(item: XPathItem, path: NavPath): XmlNode | null {
	if (path.absolute) return documentNode(item);
	return item.kind === "attribute" ? null : item.node;
}

/** Find the first node of a path in document order, looking into every matching parent. */
function findNavPath(node: XmlNode, path: NavPath, index: number): XPathItem | null {
	if (index === path.segments.length) {
		if (path.attribute === null) return { kind: "node", node, order: node.order };
		for (const attribute of node.attributes) {
			if (attribute.name === path.attribute)
				return { kind: "attribute", attribute, order: attribute.order };
		}
		return null;
	}

	for (const child of node.children) {
		if (child.type !== "element" || child.name !== path.segments[index]) continue;
		const result = findNavPath(child, path, index + 1);
		if (result) return result;
	}
	return null;
}

function simpleStringValue(path: NavPath, item: XPathItem): string {
	const start = pathStart(item, path);
	const target = start && findNavPath(start, path, 0);
	return target ? itemStringValue(target) : "";
}

/* -------------------------------------------------------------------------- */
/* Scalar evaluation                                                          */
/* -------------------------------------------------------------------------- */

const expressionCache = new Map<string, Expression | null>();

function expression(path: string): Expression | null {
	let parsed = expressionCache.get(path);
	if (parsed === undefined) {
		parsed = parseXPath(path);
		expressionCache.set(path, parsed);
	}
	return parsed;
}

function visitSimplePath(node: XmlNode | null, segments: string[]): XPathItem[] {
	let current: XmlNode[] = node ? [node] : [];

	for (const segment of segments) {
		const next: XmlNode[] = [];
		for (const parent of current) {
			for (const child of parent.children) {
				if (child.type === "element" && child.name === segment) next.push(child);
			}
		}
		current = next;
	}

	return current.map((element) => ({ kind: "node", node: element, order: element.order }));
}

function visitDescendants(root: XmlNode, name: string): XPathItem[] {
	const result: XPathItem[] = [];
	const stack: XmlNode[] = [root];

	while (stack.length > 0) {
		const node = stack.pop() as XmlNode;
		if (node.type === "element" && node.name === name) {
			result.push({ kind: "node", node, order: node.order });
		}

		const children = node.children;
		for (let index = children.length - 1; index >= 0; index--) {
			const child = children[index];
			if (child.type === "element") stack.push(child);
		}
	}

	return result;
}

function evaluateArrayPath(path: string, context: XPathContext): XPathItem[] {
	// Match the fast paths in writeArray()/src/camaro.cpp.
	const nav = cachedNavPath(path);
	if (nav && nav.attribute === null) {
		return visitSimplePath(pathStart(context.item, nav), nav.segments);
	}

	if (path.length >= 3 && path.startsWith("//") && path.indexOf("/", 2) === -1) {
		const name = path.slice(2);
		if (SIMPLE_NAME.test(name)) {
			return visitDescendants(documentNode(context.item), name);
		}
	}

	const parsed = expression(path);
	if (!parsed) return [];
	return evaluateNodeSet(parsed, context);
}

/** The type of the result, which is decided by the function that the expression starts with. */
function returnType(path: string): ScalarReturnType {
	const result = FUNCTIONS.get(path.slice(0, Math.max(path.indexOf("("), 0)))?.result;
	if (result === "boolean") return "boolean";
	if (result !== "number") return "string";

	// `count(a) > 1` starts with a number function, but the whole expression is a boolean.
	const parsed = expression(path);
	return parsed && isComparison(parsed) ? "boolean" : "number";
}

function evaluateNumberScalar(path: string, context: XPathContext): number {
	if (path.startsWith("number(") && path.length >= 9 && path.endsWith(")")) {
		const inner = path.slice(7, -1);
		const nav = cachedNavPath(inner);
		if (nav) return stringToNumber(simpleStringValue(nav, context.item));
	}

	const parsed = expression(path);
	if (!parsed) return Number.NaN;
	return evaluateNumber(parsed, context);
}

const NAME_EQUALS_TEXT =
	/^[ \t]*([A-Za-z_][\w.-]*)[ \t]*=[ \t]*("[^"]*"|'[^']*'|true|false)[ \t]*$/;

/**
 * Match the inside of `boolean(name = "literal")`. Unquoted true and false are
 * element names in XPath, but templates have always been able to use them as
 * text, so `name = true` keeps working.
 */
export function parseNameEqualsText(inner: string): { name: string; text: string } | null {
	const match = NAME_EQUALS_TEXT.exec(inner);
	if (!match) return null;
	const right = match[2];
	return {
		name: match[1],
		text: right === "true" || right === "false" ? right : right.slice(1, -1),
	};
}

function evaluateBooleanScalar(path: string, context: XPathContext): boolean {
	const bare =
		path.startsWith("boolean(") && path.endsWith(")")
			? parseNameEqualsText(path.slice(8, -1))
			: null;
	if (bare && (bare.text === "true" || bare.text === "false"))
		path = `boolean(${bare.name} = "${bare.text}")`;

	const parsed = expression(path);
	if (!parsed) return false;
	return evaluateBoolean(parsed, context);
}

function evaluateStringScalar(path: string, context: XPathContext): string {
	if (path.length > 0 && path[0] === "#") return path.slice(1);

	const nav = cachedNavPath(path);
	if (nav) return simpleStringValue(nav, context.item);

	const parsed = expression(path);
	if (!parsed) return "";
	return evaluateString(parsed, context);
}

function evaluateScalar(template: TemplateString, context: XPathContext): unknown {
	const path = template.value;
	if (path.length === 0) return "";

	const type = (template.returnType ??= returnType(path));
	// Adding 0 turns -0 into 0, which is what camaro returns.
	if (type === "number") return evaluateNumberScalar(path, context) + 0;
	if (type === "boolean") return evaluateBooleanScalar(path, context);
	return evaluateStringScalar(path, context);
}
