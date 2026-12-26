/**
 * @typedef {import('@ast-grep/napi').SgNode} SgNode
 * @typedef {import('@ast-grep/napi').Edit} Edit
 */

/**
 * Filter out comma tokens and comment trivia nodes from variadic matches.
 *
 * @param {SgNode[]} nodes - The matched AST nodes.
 * @returns {SgNode[]}
 */
export function filterSyntaxNodes(nodes) {
	return nodes.filter((m) => m.kind() !== ',' && m.kind() !== 'comment');
}

/**
 * Find named ESM imports and destructured CJS requires for a module.
 *
 * Handles:
 * - `import { X } from 'pkg'` / `import { X as Y } from 'pkg'`
 * - `const/var/let { X } = require('pkg')`
 *
 * @param {SgNode} root - The root of the AST.
 * @param {string} moduleName - The module to find.
 * @returns {{ imports: SgNode[], localNames: string[], exportToLocal: Record<string, string> }}
 */
export function findNamedImports(root, moduleName) {
	/** @type {SgNode[]} */
	const imports = [];
	/** @type {string[]} */
	const localNames = [];
	/** @type {Record<string, string>} */
	const exportToLocal = {};

	// 1. Handle named ESM imports: import { X as Y } from 'pkg'
	const namedEsm = root.findAll({
		rule: {
			pattern: {
				context: `import { $$$SPECS } from '${moduleName}'`,
				strictness: 'relaxed',
			},
		},
	});
	for (const imp of namedEsm) {
		imports.push(imp);
		const specs = filterSyntaxNodes(imp.getMultipleMatches('SPECS'));
		for (const spec of specs) {
			const alias = spec.field('alias');
			const name = spec.field('name');
			if (!name) continue;
			const exported = name.text();
			const local = alias ? alias.text() : exported;
			localNames.push(local);
			exportToLocal[exported] = local;
		}
	}

	// 2. Handle CJS destructured requires: const { X } = require('pkg')
	for (const decl of ['const', 'var', 'let']) {
		const cjsDestruct = root.findAll({
			rule: {
				pattern: {
					context: `${decl} { $$$PROPS } = require('${moduleName}')`,
					strictness: 'relaxed',
				},
			},
		});
		for (const imp of cjsDestruct) {
			imports.push(imp);
			const props = filterSyntaxNodes(imp.getMultipleMatches('PROPS'));
			for (const prop of props) {
				const key = prop.field('key');
				const value = prop.field('value');
				const exported = key ? key.text() : prop.text();
				const local = value ? value.text() : prop.text();
				localNames.push(local);
				exportToLocal[exported] = local;
			}
		}
	}

	return { imports, localNames, exportToLocal };
}

/**
 * Remove all import/require statements for a given module.
 *
 * Handles:
 * - `import X from 'pkg'`
 * - `import { X } from 'pkg'` / `import { X as Y } from 'pkg'`
 * - `import 'pkg'` (side-effect)
 * - `const/var X = require('pkg')`
 * - `const { X } = require('pkg')`
 * - `require('pkg')` (side-effect expression statement)
 *
 * @param {SgNode} root - The root of the AST.
 * @param {string} moduleName - The module to remove.
 * @returns {{ edits: Edit[], localNames: string[] }}
 */
export function removeImport(root, moduleName) {
	/** @type {Edit[]} */
	const edits = [];
	/** @type {string[]} */
	const localNames = [];

	// 1. Default imports/requires and assignments
	const { imports, localNames: defaultLocalNames } = findDefaultImports(
		root,
		moduleName,
	);

	for (const imp of imports) {
		edits.push(imp.replace(''));
	}
	localNames.push(...defaultLocalNames);

	// 2. Named ESM and destructured CJS imports
	const { imports: namedImports, localNames: namedLocalNames } =
		findNamedImports(root, moduleName);
	for (const imp of namedImports) {
		edits.push(imp.replace(''));
	}
	localNames.push(...namedLocalNames);

	// 3. Handle ESM side-effect imports: import 'pkg'
	const esmSideEffects = root.findAll({
		rule: {
			pattern: {
				context: `import '${moduleName}'`,
				strictness: 'relaxed',
			},
		},
	});
	for (const imp of esmSideEffects) {
		edits.push(imp.replace(''));
	}

	// 4. Handle CJS side-effect expressions: require('pkg')
	const cjsSideEffects = root.findAll({
		rule: {
			kind: 'expression_statement',
			has: {
				pattern: {
					context: `require('${moduleName}')`,
					strictness: 'relaxed',
				},
				not: {
					any: [
						{ inside: { kind: 'variable_declarator' } },
						{ inside: { kind: 'assignment_expression' } },
					],
				},
			},
		},
	});

	for (const imp of cjsSideEffects) {
		edits.push(imp.replace(''));
	}

	return { edits, localNames };
}

/**
 * Find all default imports/requires for a package and extract common metadata.
 *
 * Handles:
 * - `import X from 'pkg'`
 * - `const/var X = require('pkg')`
 * - `const/var X = require('pkg').method(...)`
 * - `X = require('pkg')`
 *
 * @param {SgNode} root - The root of the AST.
 * @param {string} moduleName - The package to find imports for.
 * @returns {{ imports: SgNode[], localNames: string[], quoteType: string }}
 */
export function findDefaultImports(root, moduleName) {
	const imports = root.findAll({
		rule: {
			any: [
				{
					pattern: {
						context: `import $NAME from '${moduleName}'`,
						strictness: 'relaxed',
					},
				},
				{
					pattern: {
						context: `const $NAME = require('${moduleName}')`,
						strictness: 'relaxed',
					},
				},
				{
					pattern: {
						context: `const $NAME = require('${moduleName}')()`,
						strictness: 'relaxed',
					},
				},
				{
					pattern: {
						context: `const $NAME = require('${moduleName}').$METHOD($$$ARGS)`,
						strictness: 'relaxed',
					},
				},
				{
					pattern: {
						context: `var $NAME = require('${moduleName}')`,
						strictness: 'relaxed',
					},
				},
				{
					pattern: {
						context: `$NAME = require('${moduleName}')`,
						strictness: 'relaxed',
					},
				},
				{
					pattern: {
						context: `$NAME = require('${moduleName}');`,
						strictness: 'relaxed',
					},
				},
				{
					pattern: {
						context: `const $NAME = require('${moduleName}').default`,
						strictness: 'relaxed',
					},
				},
				{
					pattern: {
						context: `let $NAME = require('${moduleName}').default`,
						strictness: 'relaxed',
					},
				},
				{
					pattern: {
						context: `var $NAME = require('${moduleName}').default`,
						strictness: 'relaxed',
					},
				},
				{
					pattern: {
						context: `$NAME = require('${moduleName}').default`,
						strictness: 'relaxed',
					},
				},
			],
		},
	});

	/** @type {string[]} */
	const localNames = [];
	let quoteType = "'";

	for (let i = imports.length - 1; i >= 0; i--) {
		const imp = imports[i];
		const nameMatch = imp.getMatch('NAME');
		if (
			!nameMatch ||
			imp.find({ rule: { kind: 'named_imports' } }) ||
			imp.find({ rule: { kind: 'object_pattern' } })
		) {
			imports.splice(i, 1);
			continue;
		}
		localNames.push(nameMatch.text());
		const impText = imp.text();
		if (impText.includes('"')) quoteType = '"';
	}

	return { imports, localNames, quoteType };
}

/**
 * Find default imports of a module and resolve the local identifier name.
 *
 * @param {SgNode} root - The root of the AST.
 * @param {string} moduleName - The module to find imports for.
 * @returns {{ imports: SgNode[], identifierName: string | null }}
 */
export function findDefaultImportIdentifier(root, moduleName) {
	const { imports } = findDefaultImports(root, moduleName);
	const identifierName = imports[0]?.getMatch('NAME')?.text() ?? null;
	return { imports, identifierName };
}

/**
 * Low-level helper that finds all calls to `fromIdentifier(...)` and applies
 * a custom format callback to produce the replacement text for each call.
 * Return `null` from the callback to skip a call without producing an edit.
 *
 * @param {SgNode} root - The root of the AST.
 * @param {string} fromIdentifier - The identifier currently being called.
 * @param {(args: string[]) => string | null} formatReplacement - Receives the argument texts and returns the replacement string, or null to skip.
 * @returns {Edit[]}
 */
export function computeCallReplacementEdits(
	root,
	fromIdentifier,
	formatReplacement,
) {
	/** @type {Edit[]} */
	const edits = [];
	const calls = root.findAll({
		rule: {
			pattern: `${fromIdentifier}($$$ARGS)`,
		},
	});
	for (const call of calls) {
		const argsMatch = call.getMultipleMatches('ARGS');
		const args = argsMatch
			? filterSyntaxNodes(argsMatch).map((m) => m.text())
			: [];
		const replacement = formatReplacement(args);
		if (replacement === null) continue;
		edits.push(call.replace(replacement));
	}
	return edits;
}

/**
 * Compute edits that replace every call of `fromIdentifier(...)` with
 * `toCallee(...)`, preserving the original argument list verbatim.
 *
 * @param {SgNode} root - The root of the AST.
 * @param {string} fromIdentifier - The identifier currently being called.
 * @param {string} toCallee - The replacement callee expression (e.g. `Array.of`).
 * @returns {Edit[]}
 */
export function computeSimpleCallReplacementEdits(
	root,
	fromIdentifier,
	toCallee,
) {
	/** @type {Edit[]} */
	const edits = [];
	const calls = root.findAll({
		rule: {
			pattern: `${fromIdentifier}($$$ARGS)`,
		},
	});
	for (const call of calls) {
		const fn = call.field('function');
		if (!fn) continue;
		edits.push(fn.replace(toCallee));
	}
	return edits;
}

/**
 * Iterate over call expressions of a specific identifier and generate edits.
 *
 * @param {SgNode} root - The root of the AST.
 * @param {string} identifierName - The identifier being called.
 * @param {string} methodName - The native method name to replace with (e.g., 'concat').
 * @param {((args: SgNode[]) => boolean)} shouldTransform - Function that receives args and returns whether to transform.
 * @returns {Edit[]}
 */
export function computePolyfillMethodCallReplacementEdits(
	root,
	identifierName,
	methodName,
	shouldTransform,
) {
	/** @type {Edit[]} */
	const edits = [];
	const callExpressions = root.findAll({
		rule: {
			pattern: `${identifierName}($$$ARGS)`,
		},
	});

	for (const call of callExpressions) {
		const argsMatch = call.getMultipleMatches('ARGS');
		if (!argsMatch) continue;

		const args = filterSyntaxNodes(argsMatch);

		if (!shouldTransform(args)) continue;

		const callee = args[0].text();
		const methodArgs = args
			.slice(1)
			.map((m) => m.text())
			.join(', ');

		edits.push(call.replace(`${callee}.${methodName}(${methodArgs})`));
	}

	return edits;
}

/**
 * Replace a default import/require of one package with another.
 * If toIdentifier is not provided, the original local name is preserved.
 *
 * @param {SgNode} root - The root of the AST.
 * @param {string} fromPackage - The package being replaced
 * @param {string} toPackage - The new package specifier
 * @param {string} [toIdentifier] - The local name to use in the replacement (defaults to original name)
 * @param {boolean} [asNamespace=false] - When true, uses `import * as NAME from` instead of `import NAME from`
 * @returns {{ edits: Edit[], localNames: string[], quoteType: string }}
 */
export function replaceDefaultImport(
	root,
	fromPackage,
	toPackage,
	toIdentifier,
	asNamespace = false,
) {
	const { imports, localNames, quoteType } = findDefaultImports(
		root,
		fromPackage,
	);

	/** @type {Edit[]} */
	const edits = [];

	for (const imp of imports) {
		const nameMatch = imp.getMatch('NAME');
		if (!nameMatch) continue;

		const identifier = toIdentifier || nameMatch.text();
		const isCommonJS = imp.find('require($SOURCE)') !== null;

		const kind = asNamespace ? 'namespace' : 'default';
		edits.push(
			imp.replace(
				generateImport(isCommonJS, quoteType, identifier, toPackage, kind),
			),
		);
	}

	return { edits, localNames, quoteType };
}

/**
 * Generate an import or require statement as a string.
 *
 * @param {boolean} useRequire - Use require() instead of import.
 * @param {string} quoteType - Quote character (" or ').
 * @param {string} name - The local identifier or import name.
 * @param {string} source - Module specifier.
 * @param {'named' | 'default' | 'namespace'} [kind='named'] - Import kind.
 * @returns {string}
 */
export function generateImport(
	useRequire,
	quoteType,
	name,
	source,
	kind = 'named',
) {
	const from = `${quoteType}${source}${quoteType}`;
	const specifier =
		kind === 'named'
			? `{ ${name} }`
			: kind === 'namespace'
				? `* as ${name}`
				: name;
	return useRequire
		? `const ${specifier} = require(${from});`
		: `import ${specifier} from ${from};`;
}

/**
 * Remove the import of a polyfill module and replace all references to its
 * default import identifier with the given replacement string.
 *
 * Handles:
 * - `import X from 'pkg'`
 * - `const/var X = require('pkg')`
 *
 * @param {SgNode} root - The root of the AST.
 * @param {string} moduleName - The polyfill module to remove.
 * @param {string} replacement - The replacement text for identifier references.
 * @returns {{ edits: Edit[] }}
 */
export function replacePolyfillUsage(root, moduleName, replacement) {
	const { edits, localNames } = removeImport(root, moduleName);
	const identifierName = localNames[0];
	if (!identifierName) return { edits };
	const usages = root.findAll({
		rule: {
			kind: 'identifier',
			pattern: identifierName,
		},
	});
	for (const usage of usages) {
		const text = needsParentheses(usage, replacement)
			? `(${replacement})`
			: replacement;
		edits.push(usage.replace(text));
	}
	return { edits };
}

/**
 * Node kinds in which a function expression cannot appear without parentheses.
 *
 * @type {Set<string>}
 */
const UNSAFE_PARENT_KINDS = new Set([
	'unary_expression',
	'binary_expression',
	'logical_expression',
	'ternary_expression',
	'conditional_expression',
	'member_expression',
	'tagged_template_expression',
]);

/**
 * Check whether a replacement string is a function expression. Unlike
 * identifiers and member accesses, function expressions have low precedence
 * and need parentheses around operator or callee positions.
 *
 * @param {string} replacement - The replacement text for identifier references.
 * @returns {boolean}
 */
function isFunctionExpressionReplacement(replacement) {
	return (
		replacement.trimStart().startsWith('function') || replacement.includes('=>')
	);
}

/**
 * Check whether substituting the replacement into the usage position requires
 * parentheses for the result to stay syntactically valid.
 *
 * @param {SgNode} usageNode - The identifier usage node.
 * @param {string} replacement - The replacement text for identifier references.
 * @returns {boolean}
 */
function needsParentheses(usageNode, replacement) {
	if (!isFunctionExpressionReplacement(replacement)) {
		return false;
	}
	const parent = usageNode.parent();
	if (!parent) return false;
	const kind = parent.kind();
	if (UNSAFE_PARENT_KINDS.has(String(kind))) {
		return (
			kind !== 'member_expression' ||
			parent.field('object')?.id() === usageNode.id()
		);
	}
	if (kind === 'call_expression') {
		return parent.field('function')?.id() === usageNode.id();
	}
	if (kind === 'new_expression') {
		return parent.field('callee')?.id() === usageNode.id();
	}
	return false;
}

/**
 * Compute edits that replace every call of `identifierName(arg)` with
 * `arg.propertyName`, converting a polyfill function call to a native property access.
 *
 * @param {SgNode} root - The root of the AST.
 * @param {string} identifierName - The identifier currently being called.
 * @param {string} propertyName - The native property name to replace with (e.g., 'length').
 * @returns {Edit[]}
 */
export function computePolyfillPropertyReplacementEdits(
	root,
	identifierName,
	propertyName,
) {
	return computeCallReplacementEdits(root, identifierName, (args) => {
		if (args.length !== 1) return null;
		return `${args[0]}.${propertyName}`;
	});
}

/**
 * Replace a default import/require of one package with a named import from another package.
 *
 * @param {SgNode} root - The root of the AST.
 * @param {string} fromPackage - The package being replaced
 * @param {string} toPackage - The new package specifier
 * @param {string} namedImport - The named import to use (e.g., 'stripVTControlCharacters')
 * @returns {{ edits: Edit[], localNames: string[], quoteType: string }}
 */
export function replaceDefaultWithNamedImport(
	root,
	fromPackage,
	toPackage,
	namedImport,
) {
	const { imports, localNames, quoteType } = findDefaultImports(
		root,
		fromPackage,
	);

	/** @type {Edit[]} */
	const edits = [];

	for (const imp of imports) {
		const nameMatch = imp.getMatch('NAME');
		if (!nameMatch) continue;

		const isCommonJS = imp.find('require($SOURCE)') !== null;

		edits.push(
			imp.replace(
				generateImport(isCommonJS, quoteType, namedImport, toPackage),
			),
		);
	}

	const namespaceImports = root.findAll({
		rule: {
			pattern: {
				context: `import * as $NS from '${fromPackage}'`,
				strictness: 'relaxed',
			},
		},
	});

	for (const imp of namespaceImports) {
		const nsName = imp.getMatch('NS')?.text();
		if (!nsName) continue;

		const aliases = root.findAll({
			rule: {
				any: [
					{ pattern: { context: `const $NAME = ${nsName}.default` } },
					{ pattern: { context: `const { default: $NAME } = ${nsName}` } },
				],
			},
		});

		for (const decl of aliases) {
			const nameMatch = decl.getMatch('NAME');
			if (nameMatch) {
				localNames.push(nameMatch.text());
				edits.push(decl.replace(''));
			}
		}

		edits.push(
			imp.replace(generateImport(false, quoteType, namedImport, toPackage)),
		);
	}

	return { edits, localNames, quoteType };
}
