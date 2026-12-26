'use strict';

// Leave an unterminated line for the next append. The caller owns the byte cursor.
module.exports = function jsonLines(onLine) {
  const parts = [];
  return function feed(chunk) {
    let start = 0;
    for (let end = chunk.indexOf(10); end >= 0; end = chunk.indexOf(10, start)) {
      const line = chunk.subarray(start, end);
      if (parts.length) {
        parts.push(line);
        const joined = Buffer.concat(parts);
        parts.length = 0;
        onLine(joined);
      } else onLine(line);
      start = end + 1;
    }
    if (start < chunk.length) parts.push(chunk.subarray(start));
  };
};
