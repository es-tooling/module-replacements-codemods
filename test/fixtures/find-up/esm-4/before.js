import { findUp } from 'find-up'

const packagePath = await findUp('package.json', { type: 'file' })
