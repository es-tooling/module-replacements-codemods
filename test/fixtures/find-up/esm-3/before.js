import { findUpMultiple } from 'find-up'

const files = await findUpMultiple(['package.json', 'tsconfig.json'])
