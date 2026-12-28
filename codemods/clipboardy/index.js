import { Lang, parse } from '@ast-grep/napi';

const MODULE_NAME = 'clipboardy';

/**
 * @typedef {import('../../types.js').Codemod} Codemod
 * @typedef {import('../../types.js').CodemodOptions} CodemodOptions
 */

/**
 * @param {CodemodOptions} [options]
 * @returns {Codemod}
 */
export default function(options) {
  return {
    name: MODULE_NAME,
    transform: ({ file }) => {
      return '';
    },
  }
};
