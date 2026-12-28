export type Codemod = import('../../types.js').Codemod;
export type CodemodOptions = import('../../types.js').CodemodOptions;
export type SgNode = import('@ast-grep/napi').SgNode;
export type Edit = import('@ast-grep/napi').Edit;
/**
 * @param {CodemodOptions} [options]
 * @returns {Codemod}
 */
export default function (options?: CodemodOptions): Codemod;
