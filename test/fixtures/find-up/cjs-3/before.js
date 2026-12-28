const { findUpMultiple } = require('find-up');

const files = await findUpMultiple(['package.json', 'tsconfig.json'])
