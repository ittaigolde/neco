const assert = require('node:assert/strict');
const test = require('node:test');
const MacroRunner = require('../src/macro-runner');

function createRunner(macros = {}, options = {}) {
  const writes = [];
  const sleeps = [];
  let openMenuCount = 0;
  const errors = [];
  const runner = new MacroRunner({
    getMacro: (id) => macros[id],
    onWrite: (value) => writes.push(value),
    onOpenMenu: () => { openMenuCount++; },
    onError: (error, id) => errors.push({ error, id }),
    sleep: async (ms) => { sleeps.push(ms); },
    ...options
  });
  return {
    runner,
    writes,
    sleeps,
    errors,
    get openMenuCount() { return openMenuCount; }
  };
}

test('runs plain text macros', async () => {
  const ctx = createRunner({ 2: 'hello' });
  await ctx.runner.run(2);
  assert.deepEqual(ctx.writes, ['hello']);
});

test('maps control tokens to terminal bytes', async () => {
  const ctx = createRunner({ 2: 'a<enter><up>' });
  await ctx.runner.run(2);
  assert.deepEqual(ctx.writes, ['a', '\r', '\x1b[A']);
});

test('wait tokens use injectable sleep', async () => {
  const ctx = createRunner({ 2: 'before<wait 2>after' });
  await ctx.runner.run(2);
  assert.deepEqual(ctx.writes, ['before', 'after']);
  assert.deepEqual(ctx.sleeps, [2000]);
});

test('typing mode writes one character at a time', async () => {
  const ctx = createRunner({ 2: '<typing-start>abc<typing-end>d' }, { typingSpeed: 7 });
  await ctx.runner.run(2);
  assert.deepEqual(ctx.writes, ['a', 'b', 'c', 'd']);
  assert.deepEqual(ctx.sleeps, [7, 7, 7]);
});

test('opt-1 opens the menu instead of writing bytes', async () => {
  const ctx = createRunner({ 2: '<opt-1>' });
  await ctx.runner.run(2);
  assert.equal(ctx.openMenuCount, 1);
  assert.deepEqual(ctx.writes, []);
});

test('opt macro tokens run nested macros', async () => {
  const ctx = createRunner({ 2: 'a<opt-3>c', 3: 'b' });
  await ctx.runner.run(2);
  assert.deepEqual(ctx.writes, ['a', 'b', 'c']);
});

test('max depth guard prevents runaway macro recursion', async () => {
  const ctx = createRunner({ 2: 'x<opt-2>y' }, { maxDepth: 2 });
  await ctx.runner.run(2);
  assert.deepEqual(ctx.writes, ['x', 'x', 'x', 'y', 'y', 'y']);
});

test('macro load errors are reported and do not throw', async () => {
  const ctx = createRunner({}, {
    getMacro: () => { throw new Error('settings failed'); }
  });
  await ctx.runner.run(2);
  assert.equal(ctx.errors.length, 1);
  assert.equal(ctx.errors[0].id, 2);
  assert.equal(ctx.errors[0].error.message, 'settings failed');
});

test('shouldSuppressInput is true only during typed playback', async () => {
  let duringTyping = false;
  const runner = new MacroRunner({
    getMacro: () => '<typing-start>a<typing-end>',
    onWrite: () => {
      duringTyping = runner.shouldSuppressInput();
    },
    onOpenMenu: () => {},
    sleep: async () => {}
  });

  assert.equal(runner.shouldSuppressInput(), false);
  await runner.run(2);
  assert.equal(duringTyping, true);
  assert.equal(runner.shouldSuppressInput(), false);
});
