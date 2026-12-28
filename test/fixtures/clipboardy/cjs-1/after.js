const clipboard = require('tinyclip');

const text = 'text';

clipboard.writeText(text);
const copied = clipboard.readText();
