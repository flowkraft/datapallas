//   npm test        (inside frend/rb-webcomponents)
//   node --experimental-strip-types --test src/shared/frame-look.test.ts

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { lookOf } from './frame-look.ts';

/** An element on a page with this style. Its ground is painted, layer by layer, by a canvas nobody has here: it says the last one. */
function onPage(says: Record<string, string>, then: () => void) {
  const g = globalThis as Record<string, unknown>;
  const saved = { getComputedStyle: g.getComputedStyle, document: g.document };
  const paint = { fillStyle: '', fillRect() {}, getImageData: () => ({ data: [10, 20, 30] }) };
  g.getComputedStyle = () => ({ color: 'rgb(200, 200, 200)', colorScheme: 'dark', fontFamily: 'Inter, sans-serif', fontSize: '14px', backgroundColor: 'transparent', ...says, getPropertyValue: (name: string) => says[name] ?? '' });
  g.document = { createElement: () => ({ getContext: () => paint }) };
  try { then(); } finally { Object.assign(g, saved); }
}
const element = { parentElement: null, getRootNode: () => ({}) } as unknown as Element;

test('the frame has the text, the ground, the font and the scheme of the place it stands in', () => {
  onPage({ '--color-primary': ' oklch(65% 0.2 250) ' }, () => {
    const look = lookOf(element, ['#111111', '#222222']);
    assert.match(look, /^:root\{color-scheme:dark;--color-base-100:rgb\(10, 20, 30\);--color-base-content:rgb\(200, 200, 200\);--color-primary:oklch\(65% 0\.2 250\);--color-1:#111111;--color-2:#222222;--color-3:#0c0c0c;/);
    assert.match(look, /body\{margin:0;background:transparent;color:rgb\(200, 200, 200\);font-family:Inter, sans-serif;font-size:14px/);
    assert.match(look, /@media print\{:root\{--color-base-content:#000;print-color-adjust:exact\}body\{color:#000\}\}$/, 'on paper it is black on white, with its bars');
    assert.doesNotMatch(look, /--color-error/, 'a color the page does not have is not named');
  });
});

test('eight colors of the charts, also of a set that has fewer, and nothing of the page ends the rule it stands in', () => {
  onPage({ '--color-primary': 'red}</style><script>x()</script>', fontFamily: '"My Font"' }, () => {
    const look = lookOf(element, Array.from({ length: 12 }, (_, i) => `#00000${i % 10}`));
    assert.doesNotMatch(look, /--color-9|script|--color-primary/);
    assert.match(look, /--color-8:/);
    assert.match(lookOf(element, ['#111111']), /--color-8:/);
    assert.match(look, /font-family:"My Font"/);
  });
});
