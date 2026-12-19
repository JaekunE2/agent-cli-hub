'use strict';

function formatMessageQuote(text, quote) {
  if (!quote) return text;
  const excerpt = quote.text.split(/\r?\n/).map(line => '> ' + line).join('\n');
  return `> [참조 #${quote.index + 1}]\n${excerpt}\n\n${text}`;
}

module.exports = { formatMessageQuote };
