// ═══════════════════════════════════════════════════════════════════════════════
// SCREENSHOTS — Cubes / Semantic Layer (for datapallas.com docs)
// ═══════════════════════════════════════════════════════════════════════════════
//
// Captures the 3 PNGs referenced from the docs MDX:
//   - 200_00_cubes-left-menu.png        (cubes list with sample cubes — index.mdx)
//   - 200_15_cube-dsl-editor-dp.png     (Cube modal with DSL + preview tree — index.mdx)
//   - 200_20_cube-renderer-preview.png  (Cube modal with selections + Show SQL — quickstart Step 3)
//
// These all live inside the DataPallas Electron Angular UI (Reports, Connections
// & Cubes → Cubes / Semantic Layer), so we capture from the Electron Page
// (`firstPage`) — no external browser, no Agora.
//
// Output: writes directly into the docs repo at
//   c:\Projects\kraft-src-company-biz\flowkraft\www\datapallas.com\public\images\docs\
//
// HOW TO RUN
//     cd frend/reporting
//     npx cross-env TEST_ENV=electron TEST_LICENSE_KEY=51b0aa18f2bbc066efdca8b53c2dacc8 ^
//       RUNNING_IN_E2E=true PORTABLE_EXECUTABLE_DIR=testground/e2e ^
//       playwright test -c e2e/playwright.config.ts ^
//       e2e/specs/screenshots/cubes.screens.ts
//
//   Or via the gulp wrapper:
//     npm run custom:start-server-and-e2e-electron-grep -- --grep "Cubes — docs screenshots"
//
// ═══════════════════════════════════════════════════════════════════════════════

import * as fs from 'fs';
import * as path from 'path';
import { test } from '@playwright/test';

import { electronBeforeAfterAllTest } from '../../../utils/common-setup';
import { Constants } from '../../../utils/constants';
import { FluentTester } from '../../../helpers/fluent-tester';
import {
  DOCS_IMAGES_DIR,
  captureDocsScreenshot,
  captureDocsScreenshotWithHighlights,
} from '../../../utils/docs-screenshot-helper';

// ── CONSTANTS ─────────────────────────────────────────────────────────────────

/** The sample connection that comes with DataPallas: the cube of the docs reads its online store. */
const CONNECTION_CODE = 'rbt-sample-northwind-duckdb-4f2';

/** The cube of "Your First Cube", read from the page itself, so that the pictures always show what the page says. */
const SAMPLE_CUBE_DSL = /```groovy[^\n]*\n([\s\S]*?)\n```/.exec(
  fs.readFileSync(path.resolve(DOCS_IMAGES_DIR, '../../../content/docs/semantic-layer/quickstart.mdx'), 'utf8')
    .replace(/\r\n/g, '\n'))![1];

// ── SPEC ──────────────────────────────────────────────────────────────────────
//
// Single test captures all 3 screenshots in one Electron-app session.
// Setup is driven by the existing FluentTester chain — no new infrastructure.
// Mirrors the structure of cubes-definitions.spec.ts §4.3 ("View SQL" test).

electronBeforeAfterAllTest(
  'Cubes — docs screenshots',
  async ({ beforeAfterEach: firstPage }) => {
    test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);

    const ft = new FluentTester(firstPage);

    // ── CAPTURE 1: cubes list (plain — current UI) ──────────────────────────
    // No annotation overlay: the show/hide-samples control has moved (it now
    // lives under Configuration → More Settings), so the docs page carries
    // that as a Note beside the image rather than a baked-in gear/arrow.
    await ft
      .gotoCubeDefinitions()
      .waitOnElementToBecomeVisible('#northwind-customers')
      .waitOnElementToBecomeVisible('#northwind-sales');

    // Hide any transient toasts globally for the rest of the test.
    // One CSS rule, applied once, no need to restore.
    await firstPage.evaluate(() => {
      const style = document.createElement('style');
      style.id = '__hide_toasts_for_screenshots';
      style.textContent = `.toast { display: none !important; }`;
      document.head.appendChild(style);
    });

    // Brief settle so any tooltip/spinner from navigation has cleared.
    await firstPage.waitForTimeout(800);
    await captureDocsScreenshot(firstPage, '200_00_cubes-left-menu-dp.png');

    // ── The Create Cube screen, filled in the way the first-steps page says ───
    await ft
      .click('#btnCreateCube')
      .waitOnElementToBecomeVisible('#cubeName')
      .click('#cubeName')
      .typeText('Online Orders')
      .click('#cubeDescription')
      .typeText('Orders of the online store');
    await firstPage.selectOption('#cubeConnectionId', CONNECTION_CODE);

    // ── CAPTURE 2: same modal, DSL pasted in → preview tree renders ──────────
    // Before capturing, we highlight the "Hey AI, Help Me ..." button and add
    // a reassurance callout — the docs reader sees the cube DSL code and
    // could freak out thinking they need to write Groovy by hand. The
    // highlight + label make it instantly clear that the AI drafts the cube
    // for them. Box + label removed after the capture so they don't leak
    // into 200_20.
    await ft
      .setCodeJarContentSingleShot('#cubeDslEditor', SAMPLE_CUBE_DSL)
      .waitOnElementToBecomeVisible('#cubePreviewContainer')
      // The joined tables start collapsed in the default view: open the customers, so the
      // screenshot shows the joined field, and so it can be ticked below.
      .click('#grp-join-cube_demo-shop_customers')
      .waitOnElementToBecomeVisible('#dim-Country')
      .waitOnElementToBecomeVisible('#meas-Revenue');
    await firstPage.waitForTimeout(800);

    // Ring the "Hey AI, Help Me..." button. It sits flush against the adjacent
    // "Expand Code Editor" button and the modal footer, so an OUTSIDE ring gets
    // overpainted on those two sides. The INSET ring is painted just inside the
    // button's edges instead, so all four sides are always fully visible (the
    // same trick the connections docs use for flush-against-boundary targets).
    await captureDocsScreenshotWithHighlights(
      firstPage,
      '200_15_cube-dsl-editor-dp.png',
      [{ selector: '#btnAiHelpCubeDsl', inset: true }],
    );

    // ── CAPTURE 3: same modal — tick 2 fields, click Show SQL, REPOSITION ────
    // Country and Revenue, as the first-steps page says.
    // After the SQL popup appears we drag it to the bottom-left of the cube
    // modal so the reader sees BOTH the ticked fields (right side) AND the
    // generated SQL (bottom-left) AND the "Show SQL" button (right side
    // bottom) in the same screenshot — making the cause/effect explicit.
    await ft
      .click('#chk-dim-Country')
      .click('#chk-meas-Revenue')
      .waitOnElementToBecomeEnabled('#btnViewSql')
      .click('#btnViewSql')
      .waitOnElementToBecomeVisible('#cubeSqlResult');

    // Reposition the SQL popup's .modal-box to the bottom-left and clear the
    // dimming behind it so the underlying cube modal stays bright. Pure DOM
    // manipulation — no post-processing needed.
    await firstPage.evaluate(() => {
      const box = document.getElementById('cubeSqlResult')!.closest('.modal-box') as HTMLElement;
      Object.assign(box.style, { position: 'fixed', left: '30px', bottom: '40px', width: '640px', maxWidth: '640px' });
      (box.closest('.modal') as HTMLElement).style.background = 'transparent';
    });
    await firstPage.waitForTimeout(400);
    await captureDocsScreenshot(firstPage, '200_20_cube-renderer-preview.png');

    // Tidy: close the SQL popup FIRST (its modal-backdrop intercepts clicks
    // on the underlying cube modal's Close button), then close the cube modal.
    // No draft is saved. Mirrors the teardown in cubes-definitions.spec.ts §4.3.
    await ft
      .click('#btnCloseCubeSqlModal')
      .waitOnElementToBecomeInvisible('#cubeSqlResult')
      .click('#btnCloseCubeModal');

    console.log('[DONE] All Cubes screenshots captured.');
    return ft;
  },
);
