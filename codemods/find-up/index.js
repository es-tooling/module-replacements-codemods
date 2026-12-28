import { Lang, parse } from '@ast-grep/napi';
import { filterSyntaxNodes, findNamedImports } from '../shared-ast-grep.js';

const MODULE_NAME = 'find-up';
const TARGET = 'empathic';
const REPLACEMENT_IDENTIFIER = 'find';
const REPLACEMENT = `${TARGET}/${REPLACEMENT_IDENTIFIER}`;

/** @type {Record<string, {method:'up', multiple:false}|{method:'any', multiple:true}>} */
const EXPORT_METHODS = {
	findUp: { method: 'up', multiple: false },
	findUpSync: { method: 'up', multiple: false },
	findUpMultiple: { method: 'any', multiple: true },
	findUpMultipleSync: { method: 'any', multiple: true },
};

/** @type {Record<string, string>} */
const TYPE_METHODS = {
	file: 'file',
	directory: 'dir',
	dir: 'dir',
};

/**
 * @typedef {import('../../types.js').Codemod} Codemod
 * @typedef {import('../../types.js').CodemodOptions} CodemodOptions
 */

/** @type {Array<unknown>} */
const NON_OBJECT_PROPERTIES = ['{', '}', ',', 'comment'];

/**
 * @param {import('@ast-grep/napi').SgNode} objectNode
 */
function getObjectProperties(objectNode) {
	return objectNode
		.children()
		.filter((child) => !NON_OBJECT_PROPERTIES.includes(child.kind()));
}

/**
 * @param {import('@ast-grep/napi').SgNode} prop
 * @returns {string | null}
 */
function getStringValue(prop) {
	const value = prop.field('value');
	if (!value) return null;
	const text = value.text();
	const match = text.match(/^(['"])(.*)\1$/);
	return match ? match[2] : null;
}

/**
 * @param {import('@ast-grep/napi').SgNode} objectNode
 * @param {boolean} multiple
 */
function transformOptionsObject(objectNode, multiple) {
	const props = getObjectProperties(objectNode);
	const objectStart = objectNode.range().start.index;

	/** @type {Array<{ start: number, end: number, text: string }>} */
	const edits = [];
	/** @type {string | null} */
	let method = null;
	let removeOptions = false;

	const typeIndex = props.findIndex(
		(prop) => prop.field('key')?.text() === 'type',
	);

	if (typeIndex !== -1) {
		const typeProp = props[typeIndex];
		const typeValue = getStringValue(typeProp);

		if (typeValue !== null) {
			if (multiple) {
				if (typeValue === 'directory') {
					const valueNode = typeProp.field('value');
					if (valueNode) {
						const quote = valueNode.text().startsWith('"') ? '"' : "'";
						edits.push({
							start: valueNode.range().start.index - objectStart,
							end: valueNode.range().end.index - objectStart,
							text: `${quote}dir${quote}`,
						});
					}
				}
			} else if (TYPE_METHODS[typeValue]) {
				method = TYPE_METHODS[typeValue];

				if (props.length === 1) {
					removeOptions = true;
				} else if (typeIndex === 0) {
					edits.push({
						start: typeProp.range().start.index - objectStart,
						end: props[1].range().start.index - objectStart,
						text: '',
					});
				} else {
					edits.push({
						start: props[typeIndex - 1].range().end.index - objectStart,
						end: typeProp.range().end.index - objectStart,
						text: '',
					});
				}
			}
		}
	}

	for (const prop of props) {
		const keyNode = prop.field('key');
		if (keyNode && keyNode.text() === 'stopAt') {
			edits.push({
				start: keyNode.range().start.index - objectStart,
				end: keyNode.range().end.index - objectStart,
				text: 'last',
			});
		}
	}

	if (removeOptions) {
		return { method, removeOptions, text: '' };
	}

	let text = objectNode.text();
	edits.sort((a, b) => b.start - a.start);
	for (const edit of edits) {
		text = text.slice(0, edit.start) + edit.text + text.slice(edit.end);
	}

	return { method, removeOptions, text };
}

/**
 * @param {import('@ast-grep/napi').SgNode} call
 * @param {{ method: string, multiple: boolean }} info
 */
function transformCall(call, info) {
	const callStart = call.range().start.index;
	const callText = call.text();
	const args = filterSyntaxNodes(call.getMultipleMatches('ARGS'));

	/** @type {Array<{ start: number, end: number, text: string }>} */
	const edits = [];
	let method = info.method;

	const fn = call.field('function');
	if (fn) {
		edits.push({
			start: fn.range().start.index - callStart,
			end: fn.range().end.index - callStart,
			text: `${REPLACEMENT_IDENTIFIER}.${method}`,
		});
	}

	const optionsArg = args[1];
	if (optionsArg && optionsArg.kind() === 'object') {
		const {
			method: optionsMethod,
			removeOptions,
			text: optionsText,
		} = transformOptionsObject(optionsArg, info.multiple);

		if (optionsMethod) {
			method = optionsMethod;
			if (fn) {
				edits[0].text = `${REPLACEMENT_IDENTIFIER}.${method}`;
			}
		}

		if (removeOptions) {
			const firstArg = args[0];
			if (firstArg) {
				edits.push({
					start: firstArg.range().end.index - callStart,
					end: optionsArg.range().end.index - callStart,
					text: '',
				});
			}
		} else {
			edits.push({
				start: optionsArg.range().start.index - callStart,
				end: optionsArg.range().end.index - callStart,
				text: optionsText,
			});
		}
	}

	let text = callText;
	edits.sort((a, b) => b.start - a.start);
	for (const edit of edits) {
		text = text.slice(0, edit.start) + edit.text + text.slice(edit.end);
	}

	return text;
}

/**
 * @param {CodemodOptions} [options]
 * @returns {Codemod}
 */
export default function (options) {
	return {
		name: MODULE_NAME,
		to: TARGET,
		transform: ({ file }) => {
			const ast = parse(Lang.TypeScript, file.source);
			const root = ast.root();

			const { imports, exportToLocal } = findNamedImports(root, MODULE_NAME);

			if (imports.length === 0) {
				return file.source;
			}

			/** @type {import('@ast-grep/napi').Edit[]} */
			const edits = [];

			const [firstImport, ...remainingImports] = imports;
			const importText = firstImport.text();
			const quoteType = importText.includes('"') ? '"' : "'";
			const isCommonJS = importText.includes('require(');
			const hasSemicolon = importText.trimEnd().endsWith(';');

			const replacement = isCommonJS
				? `const ${REPLACEMENT_IDENTIFIER} = require(${quoteType}${REPLACEMENT}${quoteType})${hasSemicolon ? ';' : ''}`
				: `import * as ${REPLACEMENT_IDENTIFIER} from ${quoteType}${REPLACEMENT}${quoteType}${hasSemicolon ? ';' : ''}`;

			edits.push(firstImport.replace(replacement));
			for (const imp of remainingImports) {
				edits.push(imp.replace(''));
			}

			/** @type {Record<string, { method: string, multiple: boolean }>} */
			const localMethods = {};
			for (const [exported, local] of Object.entries(exportToLocal)) {
				const info = EXPORT_METHODS[exported];
				if (info) {
					localMethods[local] = info;
				}
			}

			for (const [local, info] of Object.entries(localMethods)) {
				const calls = root.findAll({
					rule: {
						pattern: `${local}($$$ARGS)`,
					},
				});

				for (const call of calls) {
					if (call.kind() !== 'call_expression') continue;
					const fn = call.field('function');
					if (!fn || fn.text() !== local) continue;

					const replacementText = transformCall(call, info);
					const parent = call.parent();

					if (
						parent &&
						parent.kind() === 'await_expression' &&
						parent.text().startsWith('await')
					) {
						edits.push(parent.replace(replacementText));
					} else {
						edits.push(call.replace(replacementText));
					}
				}
			}

			return edits.length > 0 ? root.commitEdits(edits) : file.source;
		},
	};
}
