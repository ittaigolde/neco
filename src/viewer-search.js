const { escapeBlessedTags } = require('./file-utils');

function findSearchMatches(content, term) {
  if (!content || !term) return [];
  const matches = [];
  const lines = content.split('\n');
  const lowerTerm = term.toLowerCase();

  for (let lineIndex = 0; lineIndex < lines.length; lineIndex++) {
    const lowerLine = lines[lineIndex].toLowerCase();
    let pos = 0;
    let idx;
    while ((idx = lowerLine.indexOf(lowerTerm, pos)) !== -1) {
      matches.push({ line: lineIndex, column: idx });
      pos = idx + lowerTerm.length;
    }
  }

  return matches;
}

function nextMatchIndex(matches, currentIndex) {
  if (!matches.length) return -1;
  return (currentIndex + 1) % matches.length;
}

function prevMatchIndex(matches, currentIndex) {
  if (!matches.length) return -1;
  return (currentIndex - 1 + matches.length) % matches.length;
}

function highlightSearchMatches(content, term, matches, activeIndex) {
  if (!term || !matches.length) return escapeBlessedTags(content || '');

  const lines = content.split('\n');
  const lowerTerm = term.toLowerCase();
  const currentMatch = matches[activeIndex];

  return lines.map((line, lineIndex) => {
    const lowerLine = line.toLowerCase();
    let result = '';
    let pos = 0;
    let idx;

    while ((idx = lowerLine.indexOf(lowerTerm, pos)) !== -1) {
      result += escapeBlessedTags(line.slice(pos, idx));
      const matchText = escapeBlessedTags(line.slice(idx, idx + term.length));
      const isCurrentMatch = currentMatch && lineIndex === currentMatch.line && idx === currentMatch.column;
      result += isCurrentMatch
        ? `{black-fg}{yellow-bg}${matchText}{/yellow-bg}{/black-fg}`
        : `{inverse}${matchText}{/inverse}`;
      pos = idx + term.length;
    }

    result += escapeBlessedTags(line.slice(pos));
    return result;
  }).join('\n');
}

module.exports = {
  findSearchMatches,
  highlightSearchMatches,
  nextMatchIndex,
  prevMatchIndex
};
