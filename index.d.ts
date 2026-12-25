/** Whether `=`, `<`, `>`, `and` or `or` is used outside of brackets and quotes. */
type HasComparison<
	T extends string,
	Depth extends unknown[] = [],
	Quote extends string = "",
> = T extends `${infer Char}${infer Rest}`
	? Quote extends ""
		? Char extends '"' | "'"
			? HasComparison<Rest, Depth, Char>
			: Char extends "(" | "["
				? HasComparison<Rest, [...Depth, 0]>
				: Char extends ")" | "]"
					? HasComparison<Rest, Depth extends [unknown, ...infer Outer] ? Outer : []>
					: Depth extends []
						? Char extends "=" | "<" | ">"
							? true
							: T extends ` and ${string}` | ` or ${string}`
								? true
								: HasComparison<Rest, Depth>
						: HasComparison<Rest, Depth>
		: HasComparison<Rest, Depth, Char extends Quote ? "" : Quote>
	: false;

/** `count(a)` is a number, but `count(a) > 1` is a boolean. */
type NumberOrComparison<T> = T extends `${string}${"=" | "<" | ">" | " and " | " or "}${string}`
	? HasComparison<T> extends true
		? boolean
		: number
	: number;

type Mapped<T> = T extends readonly []
	? []
	: T extends ""
		? ""
		: T extends
					| `boolean(${string}`
					| `not(${string}`
					| `true(${string}`
					| `false(${string}`
					| `contains(${string}`
					| `starts-with(${string}`
					| `ends-with(${string}`
					| `lang(${string}`
					| `exists(${string}`
					| `empty(${string}`
			? boolean
			: T extends
						| `count(${string}`
						| `ceiling(${string}`
						| `floor(${string}`
						| `number(${string}`
						| `round(${string}`
						| `sum(${string}`
						| `abs(${string}`
						| `min(${string}`
						| `max(${string}`
						| `avg(${string}`
						| `string-length(${string}`
						| `position(${string}`
						| `last(${string}`
				? NumberOrComparison<T>
				: T extends string
					? string
					: T extends readonly [string, infer X]
						? X extends Readonly<Record<string, any>>
							? Transformed<X>[]
							: Mapped<X>[]
						: never;
export type Transformed<T extends Record<string, any>> = {
	[K in keyof T]: Mapped<T[K]>;
};

type TransformResult<T> = T extends readonly [string, any]
	? Mapped<T>
	: T extends Record<string, any>
		? Transformed<T>
		: never;

export type XmlInput = string | Uint8Array | ArrayBuffer | Buffer;

export function prettyPrint(xml: XmlInput, opts?: { indentSize: number }): Promise<string>;
export function toJson(xml: XmlInput): Promise<any>;
export function transform<const T>(xml: XmlInput, template: T): Promise<TransformResult<T>>;
export function destroy(): Promise<void>;
