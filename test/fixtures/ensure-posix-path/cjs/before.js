const ensurePosixPath = require('ensure-posix-path');

const filePath = 'a/b/c.js';

const posix = ensurePosixPath(filePath);
