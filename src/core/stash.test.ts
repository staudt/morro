import { expect, test } from 'vitest';
import { bringHome, parseStash, stashWorth } from './stash';

test('a save survives the round trip, and damage or unknown things are dropped', () => {
  const stash = parseStash(null);
  bringHome(stash, ['watch', 'coffee', 'coffee']);
  expect(parseStash(JSON.stringify(stash))).toEqual(stash);
  expect(stash).toMatchObject({ out: 1, best: stashWorth(stash), items: { watch: 1, coffee: 2 } });
  expect(parseStash('{broken')).toEqual(parseStash(null));
  expect(parseStash('{"version":1,"items":{"coffee":"many","nonsense":3,"watch":2},"raids":-4}')).toMatchObject({ items: { watch: 2 }, raids: 0 });
});
