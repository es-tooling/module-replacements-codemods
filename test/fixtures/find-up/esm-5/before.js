import { findUp } from 'find-up'

const swd = './src'

const packagePath = await findUp('package.json', { cwd })

await findUp('package.json', { cwd, type: 'file' })
await findUp('package.json', { type: 'file', cwd })
