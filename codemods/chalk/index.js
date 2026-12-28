import { Lang, parse } from '@ast-grep/napi';
import { replaceDefaultImport } from '../shared-ast-grep.js';

const MODULE_NAME = 'chalk';
const TARGET = 'picocolors';

const picoNames = [
	'isColorSupported',
	'reset',
	'bold',
	'dim',
	'italic',
	'underline',
	'inverse',
	'hidden',
	'strikethrough',
	'black',
	'red',
	'green',
	'yellow',
	'blue',
	'magenta',
	'cyan',
	'white',
	'gray',
	'bgBlack',
	'bgRed',
	'bgGreen',
	'bgYellow',
	'bgBlue',
	'bgMagenta',
	'bgCyan',
	'bgWhite',

	'blackBright',
	'redBright',
	'greenBright',
	'yellowBright',
	'blueBright',
	'magentaBright',
	'cyanBright',
	'whiteBright',

	'bgBlackBright',
	'bgRedBright',
	'bgGreenBright',
	'bgYellowBright',
	'bgBlueBright',
	'bgMagentaBright',
	'bgCyanBright',
	'bgWhiteBright',
];

/**
 * @typedef {import('../../types.js').Codemod} Codemod
 * @typedef {import('../../types.js').CodemodOptions} CodemodOptions
 */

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
			const { edits, localNames } = replaceDefaultImport(
				root,
				MODULE_NAME,
				TARGET,
				'pc',
				true,
			);

			const requires = root.findAll({
				rule: {
					pattern: {
						context: `require('${MODULE_NAME}')`,
						strictness: 'relaxed',
					},
				},
			});

			for (const req of requires) {
				const parent = req.parent();
				if (parent?.kind() !== 'variable_declarator') continue;
				const name = parent.field('name');
				if (name?.kind() !== 'object_pattern') continue;

				const args = req.field('arguments');
				const firstArg = args?.child(1);
				const quoteType = firstArg?.text().startsWith('"') ? '"' : "'";
				edits.push(req.replace(`require(${quoteType}${TARGET}${quoteType})`));
			}

			for (const chalkName of localNames) {
				const chalkMethods = root.findAll({
					utils: {
						has_ident: {
							any: [
								{
									has: {
										kind: 'identifier',
										regex: chalkName,
									},
								},
								{
									has: {
										kind: 'member_expression',
										matches: 'has_ident',
									},
								},
							],
						},
					},
					rule: {
						kind: 'call_expression',
						has: {
							kind: 'member_expression',
							matches: 'has_ident',
						},
					},
				});

				for (const method of chalkMethods) {
					const fn = method.field('function');
					const args = method.field('arguments');

					if (!fn || !args) {
						continue;
					}

					const fnParts = fn.text().split('.');
					const extraNesting = ')'.repeat(fnParts.length - 2);

					let newFn = '';

					for (let i = 1; i < fnParts.length; i++) {
						const part = fnParts[i];

						if (!picoNames.includes(part)) {
							throw new Error(
								`Could not auto-fix code as picocolors does not support the ${part} export in source:\n\n${method.text()}`,
							);
						}

						const last = i === fnParts.length - 1;
						newFn += `pc.${part}${last ? '' : '('}`;
					}

					edits.push(fn.replace(newFn));

					const argsChildren = args.children();
					const argsFirstChild = argsChildren[0];
					const argsLastChild = argsChildren[argsChildren.length - 1];

					if (argsFirstChild.kind() !== '(') {
						edits.push(argsFirstChild.replace(`(${argsFirstChild.text()}`));
						edits.push(
							argsLastChild.replace(`${argsLastChild.text()})${extraNesting}`),
						);
					} else {
						edits.push(
							argsLastChild.replace(`${argsLastChild.text()}${extraNesting}`),
						);
					}
				}
			}

			return edits.length > 0 ? root.commitEdits(edits) : file.source;
		},
	};
}
