import fsExtra from 'fs-extra'

const dest = '/dest/path'
const path = '/some/path'
const src = '/src'
const dir = '/some/dir'
const file = '/some/file/path.txt'

const data = 'some data'

const obj = { some: 'obj' }

await fsExtra.copy(src, dest)
fsExtra.copySync(src, dest)

await fsExtra.remove(path)
fsExtra.removeSync(path)

await fsExtra.mkdirs(dir)
fsExtra.mkdirsSync(dir)

await fsExtra.pathExists(path)
fsExtra.pathExistsSync(path)

await fsExtra.outputFile(file, data)

fsExtra.outputFileSync(file, data)

await fsExtra.readJson(file)

await fsExtra.writeJson(file, obj)

await fsExtra.ensureFile(file)

fsExtra.ensureFileSync(file)

await fsExtra.ensureLink(src, dest)

fsExtra.ensureLinkSync(src, dest)

await fsExtra.ensureSymlink(src, dest)

fsExtra.ensureSymlinkSync(src, dest)

await fsExtra.emptyDir(dir)

await fsExtra.move(src, dest)
