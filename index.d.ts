/** An expression without its quoted texts. */
type RemoveTexts<T extends string> = T extends `${infer Head}"${string}"${infer Tail}`
	? Head extends `${string}'${string}`
		? RemoveSingleQuoted<T>
		: RemoveTexts<`${Head}${Tail}`>
	: RemoveSingleQuoted<T>;

type RemoveSingleQuoted<T extends string> = T extends `${infer Head}'${string}'${infer Tail}`
	? RemoveTexts<`${Head}${Tail}`>
	: T;

type BeforeLast<
	T extends string,
	Separator extends string,
> = T extends `${infer Head}${Separator}${infer Tail}`
	? Tail extends `${string}${Separator}${string}`
		? `${Head}${Separator}${BeforeLast<Tail, Separator>}`
		: Head
	: T;

/** An expression without its brackets and what is inside them, from the innermost out. */
type RemoveBrackets<
	T extends string,
	Open extends string,
	Close extends string,
> = T extends `${infer Head}${Close}${infer Tail}`
	? RemoveBrackets<`${BeforeLast<Head, Open>}${Tail}`, Open, Close>
	: T;

type Comparison = `${string}${"=" | "<" | ">" | " and " | " or "}${string}`;

/** `count(a)` is a number, but `count(a) > 1` is a boolean. */
type NumberOrComparison<T extends string> = T extends Comparison
	? RemoveBrackets<RemoveBrackets<RemoveTexts<T>, "(", ")">, "[", "]"> extends Comparison
		? boolean
		: number
	: number;

type BooleanFunction =
	| "boolean"
	| "not"
	| "true"
	| "false"
	| "contains"
	| "starts-with"
	| "ends-with"
	| "lang"
	| "exists"
	| "empty";

type NumberFunction =
	| "number"
	| "count"
	| "sum"
	| "min"
	| "max"
	| "avg"
	| "abs"
	| "floor"
	| "ceiling"
	| "round"
	| "string-length"
	| "position"
	| "last";

type Mapped<T> = T extends readonly []
	? []
	: T extends ""
		? ""
		: T extends `${BooleanFunction}(${string}`
			? boolean
			: T extends `${NumberFunction}(${string}`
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
