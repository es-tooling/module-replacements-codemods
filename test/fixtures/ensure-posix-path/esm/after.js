

const filePath = 'a/b/c.js';

const posix = filePath.startsWith('\\\\?\\') ? filePath : filePath.replaceAll('\\', '/');
