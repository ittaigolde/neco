const assert = require('node:assert/strict');
const test = require('node:test');
const {
  findSearchMatches,
  highlightSearchMatches,
  nextMatchIndex,
  prevMatchIndex
} = require('../src/viewer-search');

test('findSearchMatches returns no matches for empty input or term', () => {
  assert.deepEqual(findSearchMatches('', 'x'), []);
  assert.deepEqual(findSearchMatches('abc', ''), []);
});

test('findSearchMatches finds case-insensitive occurrences by line and column', () => {
  assert.deepEqual(findSearchMatches('Alpha alpha\nbeta ALPHA', 'alpha'), [
    { line: 0, column: 0 },
    { line: 0, column: 6 },
    { line: 1, column: 5 }
  ]);
});

test('match index helpers wrap in both directions', () => {
  const matches = [{ line: 0, column: 0 }, { line: 2, column: 4 }];
  assert.equal(nextMatchIndex(matches, 0), 1);
  assert.equal(nextMatchIndex(matches, 1), 0);
  assert.equal(prevMatchIndex(matches, 0), 1);
  assert.equal(prevMatchIndex(matches, 1), 0);
  assert.equal(nextMatchIndex([], 0), -1);
  assert.equal(prevMatchIndex([], 0), -1);
});

test('highlightSearchMatches distinguishes active occurrence from inactive matches', () => {
  const content = 'alpha alpha';
  const matches = findSearchMatches(content, 'alpha');
  assert.equal(
    highlightSearchMatches(content, 'alpha', matches, 1),
    '{inverse}alpha{/inverse} {black-fg}{yellow-bg}alpha{/yellow-bg}{/black-fg}'
  );
});

test('highlightSearchMatches escapes blessed tags in unmatched and matched text', () => {
  const content = '{alpha} beta';
  const matches = findSearchMatches(content, 'alpha');
  assert.equal(
    highlightSearchMatches(content, 'alpha', matches, 0),
    '{open}{black-fg}{yellow-bg}alpha{/yellow-bg}{/black-fg}{close} beta'
  );
});

test('highlightSearchMatches returns escaped raw content when there are no matches', () => {
  assert.equal(highlightSearchMatches('{abc}', 'x', [], -1), '{open}abc{close}');
});
