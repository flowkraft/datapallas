// Fast checks of the chat box's screenshot (tabShot.ts): which capture shows this tab, which part of it is the page offered, and what a page
// offers. No app, no server, no browser (the capture itself needs the user's yes in a real browser). Named *.unit.ts so the sets
// (*.spec.ts) never pick it up; run it alone:
//   cd frend/reporting && E2E_SPEC='tab-shot\.unit\.ts' npx playwright test --config e2e/playwright.config.ts
import { test, expect } from '@playwright/test';

import { cropOf, offerPageShot, pageShot, showsThisTab, subscribePageShot } from '../../../../asbl/src/main/external-resources/db-template/_apps/flowkraft/_ai-hub/ui-startpage/lib/hub-window/tabShot';

const page = { w: 1400, h: 900 };

test('a capture shows this tab when it has the page\'s proportion, at any scale', () => {
  expect(showsThisTab({ w: 1400, h: 900 }, page)).toBe(true);
  expect(showsThisTab({ w: 2800, h: 1800 }, page)).toBe(true); // a 2x screen
  expect(showsThisTab({ w: 2800, h: 1810 }, page)).toBe(true); // within 2 %
  expect(showsThisTab({ w: 2800, h: 1700 }, page)).toBe(false); // the page before the "sharing this tab" bar took its room
  expect(showsThisTab({ w: 1920, h: 1080 }, page)).toBe(false); // the screen, or another window
  expect(showsThisTab({ w: 0, h: 0 }, page)).toBe(false); // no picture yet
});

test('the part of the capture is the box, scaled to the capture', () => {
  expect(cropOf({ left: 0, top: 64, width: 1400, height: 836 }, page, page)).toEqual({ x: 0, y: 64, w: 1400, h: 836 });
  expect(cropOf({ left: 100, top: 64, width: 700, height: 400 }, { w: 2800, h: 1800 }, page)).toEqual({ x: 200, y: 128, w: 1400, h: 800 });
});

test('a box partly off the screen is cut to its edges; one off the screen gives nothing', () => {
  expect(cropOf({ left: -50, top: 800, width: 600, height: 400 }, page, page)).toEqual({ x: 0, y: 800, w: 550, h: 100 });
  expect(cropOf({ left: 0, top: 1000, width: 600, height: 400 }, page, page)).toBeNull();
  expect(cropOf({ left: 0, top: 895, width: 600, height: 400 }, page, page)).toBeNull(); // a 5 px sliver
});

test('a page offers what it shows, and takes it back when it leaves', () => {
  let told = 0;
  const off = subscribePageShot(() => { told++; });
  const canvas = { what: 'the canvas', el: () => null };
  offerPageShot(canvas);
  expect(pageShot()).toBe(canvas);
  offerPageShot(canvas); // the same: nobody told again
  offerPageShot(null);
  expect(pageShot()).toBeNull();
  expect(told).toBe(2);
  off();
  offerPageShot(canvas);
  expect(told).toBe(2);
  offerPageShot(null);
});
