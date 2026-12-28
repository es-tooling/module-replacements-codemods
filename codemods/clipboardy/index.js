import { Lang, parse } from '@ast-grep/napi';
import { replaceDefaultImport } from '../shared-ast-grep.js';

const MODULE_NAME = 'clipboardy';
const TARGET = 'tinyclip';

/** @type {Record<string, string>} */
const methodMap = {
	read: 'readText',
	write: 'writeText',
};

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
				undefined,
				true,
			);

			if (localNames.length > 0) {
				const calls = root.findAll({
					rule: {
						any: localNames.map((name) => ({
							pattern: `${name}.$METHOD($$$ARGS)`,
						})),
					},
				});

				for (const call of calls) {
					const fn = call.field('function');
					const method = call.getMatch('METHOD')?.text();
					if (!fn || !method) continue;

					const replacement = methodMap[method];
					if (!replacement) {
						throw new Error(
							`Could not auto-fix code as tinyclip does not support the ${method} method in source:\n\n${call.text()}`,
						);
					}

					const object = fn.field('object')?.text();
					if (!object) continue;

					edits.push(fn.replace(`${object}.${replacement}`));
				}
			}

			if (edits.length === 0) {
				return file.source;
			}

			return root.commitEdits(edits);
		},
	};
}
