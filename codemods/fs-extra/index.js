import { Lang, parse } from '@ast-grep/napi';
import { findDefaultImports } from '../shared-ast-grep.js';

const MODULE_NAME = 'fs-extra';

/**
 * @typedef {import('../../types.js').Codemod} Codemod
 * @typedef {import('../../types.js').CodemodOptions} CodemodOptions
 * @typedef {import('@ast-grep/napi').Edit} Edit
 * @typedef {import('@ast-grep/napi').SgNode} SgNode
 */

const recurseOptions = '{ recursive: true }';
const removeOptions = '{ recursive: true, force: true }';

/**
 * @param {SgNode} call
 * @returns {string[]}
 */
function getCallArgs(call) {
	const args = call.field('arguments');
	if (!args) return [];
	return args
		.children()
		.filter(
			(child) =>
				child.kind() !== '(' &&
				child.kind() !== ')' &&
				child.kind() !== ',' &&
				child.kind() !== 'comment',
		)
		.map((child) => child.text());
}

/**
 * @param {SgNode} call
 * @param {string} source
 * @returns {string}
 */
function getIndent(call, source) {
	const index = call.range().start.index;
	const lineStart = source.lastIndexOf('\n', index - 1) + 1;
	const linePrefix = source.slice(lineStart, index);
	const match = linePrefix.match(/^[ \t]*/);
	return match ? match[0] : '';
}

/**
 * @param {string} method
 * @param {string[]} args
 * @param {{ indent: string, isAwaited: boolean }} options
 * @returns {string | null}
 */
function transformAsync(method, args, { indent, isAwaited }) {
	/** @param {string[]} statements */
	const multi = (statements) => {
		const [first, ...rest] = statements;
		const firstPrefix = isAwaited ? '' : 'await ';
		return [
			`${firstPrefix}${first}`,
			...rest.map((statement) => `await ${statement}`),
		].join(`\n${indent}`);
	};

	/** @param {string} path */
	const mkdir = (path) =>
		`fs.promises.mkdir(path.dirname(${path}), ${recurseOptions})`;

	switch (method) {
		case 'copy':
			if (args.length < 2) return null;
			return `fs.promises.cp(${args[0]}, ${args[1]}, ${recurseOptions})`;
		case 'remove':
			if (args.length < 1) return null;
			return `fs.promises.rm(${args[0]}, ${removeOptions})`;
		case 'mkdirs':
		case 'ensureDir':
			if (args.length < 1) return null;
			return `fs.promises.mkdir(${args[0]}, ${recurseOptions})`;
		case 'pathExists':
			if (args.length < 1) return null;
			return `fs.promises.access(${args[0]}).then(() => true, () => false)`;
		case 'outputFile':
			if (args.length < 2) return null;
			return multi([
				mkdir(args[0]),
				`fs.promises.writeFile(${args.join(', ')})`,
			]);
		case 'readJson':
			if (args.length < 1) return null;
			return `fs.promises.readFile(${args[0]}, 'utf8').then(JSON.parse)`;
		case 'writeJson':
		case 'outputJson':
			if (args.length < 2) return null;
			return multi([
				mkdir(args[0]),
				`fs.promises.writeFile(${args[0]}, JSON.stringify(${args[1]}, null, 2))`,
			]);
		case 'ensureFile':
			if (args.length < 1) return null;
			return multi([
				mkdir(args[0]),
				`fs.promises.access(${args[0]}).catch(() => fs.promises.writeFile(${args[0]}, ''))`,
			]);
		case 'ensureLink':
			if (args.length < 2) return null;
			return multi([
				mkdir(args[1]),
				`fs.promises.link(${args[0]}, ${args[1]})`,
			]);
		case 'ensureSymlink':
			if (args.length < 2) return null;
			return multi([
				mkdir(args[1]),
				`fs.promises.symlink(${args[0]}, ${args[1]})`,
			]);
		case 'emptyDir':
			if (args.length < 1) return null;
			return multi([
				`fs.promises.rm(${args[0]}, ${removeOptions})`,
				`fs.promises.mkdir(${args[0]}, ${recurseOptions})`,
			]);
		case 'move':
			if (args.length < 2) return null;
			return `fs.promises.rename(${args[0]}, ${args[1]})`;
		default:
			return null;
	}
}

/**
 * @param {string} method
 * @param {string[]} args
 * @param {{ indent: string }} options
 * @returns {string | null}
 */
function transformSync(method, args, { indent }) {
	/** @param {string[]} statements */
	const multi = (statements) => statements.join(`\n${indent}`);
	/** @param {string} path */
	const mkdir = (path) =>
		`fs.mkdirSync(path.dirname(${path}), ${recurseOptions})`;

	switch (method) {
		case 'copySync':
			if (args.length < 2) return null;
			return `fs.cpSync(${args[0]}, ${args[1]}, ${recurseOptions})`;
		case 'removeSync':
			if (args.length < 1) return null;
			return `fs.rmSync(${args[0]}, ${removeOptions})`;
		case 'mkdirsSync':
		case 'ensureDirSync':
			if (args.length < 1) return null;
			return `fs.mkdirSync(${args[0]}, ${recurseOptions})`;
		case 'pathExistsSync':
			if (args.length < 1) return null;
			return `fs.existsSync(${args[0]})`;
		case 'outputFileSync':
			if (args.length < 2) return null;
			return multi([mkdir(args[0]), `fs.writeFileSync(${args.join(', ')})`]);
		case 'readJsonSync':
			if (args.length < 1) return null;
			return `JSON.parse(fs.readFileSync(${args[0]}, 'utf8'))`;
		case 'writeJsonSync':
		case 'outputJsonSync':
			if (args.length < 2) return null;
			return multi([
				mkdir(args[0]),
				`fs.writeFileSync(${args[0]}, JSON.stringify(${args[1]}, null, 2))`,
			]);
		case 'ensureFileSync':
			if (args.length < 1) return null;
			return multi([mkdir(args[0]), `fs.writeFileSync(${args[0]}, '')`]);
		case 'ensureLinkSync':
			if (args.length < 2) return null;
			return multi([mkdir(args[1]), `fs.linkSync(${args[0]}, ${args[1]})`]);
		case 'ensureSymlinkSync':
			if (args.length < 2) return null;
			return multi([mkdir(args[1]), `fs.symlinkSync(${args[0]}, ${args[1]})`]);
		case 'emptyDirSync':
			if (args.length < 1) return null;
			return multi([
				`fs.rmSync(${args[0]}, ${removeOptions})`,
				`fs.mkdirSync(${args[0]}, ${recurseOptions})`,
			]);
		case 'moveSync':
			if (args.length < 2) return null;
			return `fs.renameSync(${args[0]}, ${args[1]})`;
		default:
			return null;
	}
}

/**
 * @param {CodemodOptions} [options]
 * @returns {Codemod}
 */
export default function (options) {
	return {
		name: MODULE_NAME,
		to: 'native',
		transform: ({ file }) => {
			const ast = parse(Lang.TypeScript, file.source);
			const root = ast.root();

			const { imports: defaultImports, localNames: defaultLocals } =
				findDefaultImports(root, MODULE_NAME);

			const namespaceImports = root.findAll({
				rule: {
					pattern: {
						context: `import * as $NAME from '${MODULE_NAME}'`,
						strictness: 'relaxed',
					},
				},
			});

			const imports = [...defaultImports, ...namespaceImports];

			if (imports.length === 0) {
				return file.source;
			}

			const localNames = [...defaultLocals];
			for (const imp of namespaceImports) {
				const name = imp.getMatch('NAME')?.text();
				if (name) localNames.push(name);
			}

			/** @type {Edit[]} */
			const edits = [];

			const callExpressions = root.findAll({
				rule: { kind: 'call_expression' },
			});

			for (const call of callExpressions) {
				const fn = call.field('function');
				if (fn?.kind() !== 'member_expression') continue;

				const object = fn.field('object');
				const property = fn.field('property');
				if (!object || !property) continue;

				const objectText = object.text();
				if (!localNames.includes(objectText)) continue;

				const method = property.text();
				const args = getCallArgs(call);
				const indent = getIndent(call, file.source);
				const isAwaited = call.parent()?.kind() === 'await_expression';

				const replacement =
					transformAsync(method, args, {
						indent,
						isAwaited,
					}) ?? transformSync(method, args, { indent });

				if (replacement !== null) {
					edits.push(call.replace(replacement));
				}
			}

			const [firstImport, ...remainingImports] = imports;
			const firstImportText = firstImport.text();
			const quoteType = firstImportText.includes('"') ? '"' : "'";
			const semicolon = firstImportText.trimEnd().endsWith(';') ? ';' : '';
			const isCommonJS = firstImport.find('require($SOURCE)') !== null;

			edits.push(
				firstImport.replace(
					isCommonJS
						? `const fs = require(${quoteType}node:fs${quoteType})${semicolon}`
						: `import fs from ${quoteType}node:fs${quoteType}${semicolon}`,
				),
			);

			for (const imp of remainingImports) {
				edits.push(imp.replace(''));
			}

			return root.commitEdits(edits);
		},
	};
}
