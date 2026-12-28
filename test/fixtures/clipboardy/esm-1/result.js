import * as clipboard from 'tinyclip';

const text = 'text';

await clipboard.writeText(local);

const copied = await clipboard.readText();
