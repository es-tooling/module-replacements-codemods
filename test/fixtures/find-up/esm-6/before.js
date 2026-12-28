import { findUp } from 'find-up'

await findUp('package.json', { stopAt: '/some/dir' })
await findUp('package.json', { stopAt: '/some/dir', type: 'file' })
