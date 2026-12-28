const clipboard = require('clipboardy');

const text = 'text';

clipboard.write(text);
const copied = clipboard.read();
