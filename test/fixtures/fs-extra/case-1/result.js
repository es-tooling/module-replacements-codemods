import fs from 'node:fs'

const dest = '/dest/path'
const path = '/some/path'
const src = '/src'
const dir = '/some/dir'
const file = '/some/file/path.txt'

const data = 'some data'

const obj = { some: 'obj' }

await fs.promises.cp(src, dest, { recursive: true })
fs.cpSync(src, dest, { recursive: true })

await fs.promises.rm(path, { recursive: true, force: true })
fs.rmSync(path, { recursive: true, force: true })

await fs.promises.mkdir(dir, { recursive: true })
fs.mkdirSync(dir, { recursive: true })

await fs.promises.access(path).then(() => true, () => false)
fs.existsSync(path)

await fs.promises.mkdir(path.dirname(file), { recursive: true })
await fs.promises.writeFile(file, data)

fs.mkdirSync(path.dirname(file), { recursive: true })
fs.writeFileSync(file, data)

await fs.promises.readFile(file, 'utf8').then(JSON.parse)

await fs.promises.mkdir(path.dirname(file), { recursive: true })
await fs.promises.writeFile(file, JSON.stringify(obj, null, 2))

await fs.promises.mkdir(path.dirname(file), { recursive: true })
await fs.promises.access(file).catch(() => fs.promises.writeFile(file, ''))

fs.mkdirSync(path.dirname(file), { recursive: true })
fs.writeFileSync(file, '')

await fs.promises.mkdir(path.dirname(dest), { recursive: true })
await fs.promises.link(src, dest)

fs.mkdirSync(path.dirname(dest), { recursive: true })
fs.linkSync(src, dest)

await fs.promises.mkdir(path.dirname(dest), { recursive: true })
await fs.promises.symlink(src, dest)

fs.mkdirSync(path.dirname(dest), { recursive: true })
fs.symlinkSync(src, dest)

await fs.promises.rm(dir, { recursive: true, force: true })
await fs.promises.mkdir(dir, { recursive: true })

await fs.promises.rename(src, dest)
