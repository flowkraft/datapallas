// The tests a person can go through step by step, written down for the page (server.ts): `playwright test --list` with
// this file as its reporter. A test that never touches a screen (it calls the server or a command line), and one that is
// for the desktop app alone, is not among them: there is nothing to look at.
/* eslint-disable @typescript-eslint/no-explicit-any */
import * as fs from 'fs';
import * as path from 'path';
import * as ts from 'typescript';

import { E2E } from './code';

/**
 * `area`: where in the app's own menu. `folder`: the one its file is in. `path`: the file, named from the e2e folder.
 * `suite`: the groups the test is in.
 */
export interface ListedTest { title: string; app: string; area: string; folder: string; file: string; path: string; line: number; suite: string }

/** They work on DataPallas.exe itself; here a browser shows the screens. */
const DESKTOP_ONLY = ['auth-authorization-desktop.spec.ts', 'let-me-update-migrate-configuration.spec.ts'];

/**
 * The areas of both apps, named and ordered like their menus, and the spec files of each. A name that ends with "-"
 * takes every file that starts so: a new one finds its place by itself. The longest name that fits counts.
 */
const AREAS: Record<string, Record<string, string[]>> = {
  DataPallas: {
    'Processing › Burst Reports': ['quick-start', 'split-excel', 'variables', 'status-bar', 'pause-cancel-resume-jobs'],
    'Processing › Generate Reports': ['how-to', 'reporting', 'reporting-'],
    'Processing › Merge -> Burst': ['merge-split-pdf', 'tab-merge-burst-pdf-files'],
    'Processing › Quality Assurance': ['processing-qa'],
    'Processing › Logging, Tracing': ['log-files-viewer-', 'button-clear-logs'],
    'Processing › Samples': ['samples', 'dashboard-demos', 'cube-stories'],
    'Configuration › Report Settings': ['configuration', 'button-variables'],
    'Configuration › Email': ['split-send-emails', 'tab-attachments', 'button-well-known'],
    'Configuration › Upload': ['split-send-emails-upload'],
    'Configuration › SMS': ['split-send-emails-sms'],
    'Configuration › Reports': ['configuration-templates'],
    'Configuration › Connections': ['connections', 'security'],
    'Configuration › Cubes': ['cubes-definitions'],
    'Help & Support › Apps': ['apps-', 'apps-agora-first-start', 'analytics-olap'],
    'Help & Support › License, Help': ['license', 'processing-license', 'help'],
    'Users, Sign In, Sharing': ['auth-'],
    Other: [''],
  },
  'DataPallas Agora': {
    'Explore Data': ['canvas-', 'explore-data-', 'cube-modes-parity'],
    Chat2DB: ['apps-agora-chat2db'],
    'Data Greeks (AI Crew)': ['apps-agora-'],
    'Finding Mnemo': ['apps-agora-mnemo'],
    'Team & AI Settings': ['apps-agora-settings'],
    'All Pages': ['apps-agora'],
  },
};
const PLACES = Object.entries(AREAS).flatMap(([app, areas]) =>
  Object.entries(areas).flatMap(([area, names]) => names.map((name) => ({ app, area, name }))));

/** Where a spec file belongs; `at`: how far down the menus that is. */
function placeOf(file: string): { app: string; area: string; at: number } {
  const own = file.replace(/\.spec\.ts$/, '');
  const [best] = PLACES.filter(({ name }) => (/-$|^$/.test(name) ? own.startsWith(name) : own === name)).sort((a, b) => b.name.length - a.name.length);
  return { app: best.app, area: best.area, at: PLACES.indexOf(best) };
}

/** What a test holds when it has a screen in its hands. */
const SCREEN = /^(Page|Locator|FrameLocator|Frame|Keyboard|Mouse|FluentTester|FluentTesterAgora)$/;

/** The tests that never touch a screen, themselves or in any function they call, as "file:line". */
function withoutAScreen(files: string[]): Set<string> {
  const program = ts.createProgram(files, {
    target: ts.ScriptTarget.ESNext, module: ts.ModuleKind.CommonJS, moduleResolution: ts.ModuleResolutionKind.NodeJs,
    esModuleInterop: true, skipLibCheck: true, types: ['node'], baseUrl: E2E,
  });
  const types = program.getTypeChecker();
  const isAScreen = (node: ts.Node): boolean => {
    const type = types.getTypeAtLocation(node);
    return (type.isUnionOrIntersection() ? type.types : [type]).some((one) => SCREEN.test(one.symbol?.name ?? ''));
  };
  /** The code of a function of ours that is called here. */
  const calledCode = (call: ts.CallExpression | ts.NewExpression): ts.Node | undefined => {
    const called = call.expression;
    let symbol = types.getSymbolAtLocation(ts.isPropertyAccessExpression(called) ? called.name : called);
    if (symbol && symbol.flags & ts.SymbolFlags.Alias) symbol = types.getAliasedSymbol(symbol);
    const declared: any = symbol?.valueDeclaration;
    if (!declared || declared.getSourceFile().fileName.includes('node_modules')) return undefined;
    return declared.body ?? declared.initializer?.body;
  };
  const known = new Map<ts.Node, boolean>();
  const touchesAScreen = (code: ts.Node): boolean => {
    if (known.has(code)) return known.get(code)!;
    known.set(code, false); // a function that calls itself
    const look = (node: ts.Node): boolean => {
      if (ts.isTypeNode(node)) return false;
      if (ts.isPropertyAccessExpression(node) && node.name.text === 'request') return false; // `page.request` calls the server
      if ((ts.isIdentifier(node) || ts.isPropertyAccessExpression(node) || ts.isCallExpression(node)) && isAScreen(node)) return true;
      const called = ts.isCallExpression(node) || ts.isNewExpression(node) ? calledCode(node) : undefined;
      return (!!called && touchesAScreen(called)) || !!ts.forEachChild(node, look);
    };
    const does = look(code);
    known.set(code, does);
    return does;
  };

  const without = new Set<string>();
  for (const file of files) {
    const source = program.getSourceFile(file)!;
    const look = (node: ts.Node): void => {
      const test = ts.isCallExpression(node) && node.arguments.length > 1 && /^(test|\w*Test)$/.test(node.expression.getText(source))
        ? (node.arguments[node.arguments.length - 1] as any).body : undefined;
      if (!test) return ts.forEachChild(node, look);
      if (!touchesAScreen(test)) without.add(`${file}:${source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1}`);
    };
    look(source);
  }
  return without;
}

module.exports = class {
  onBegin(_config: unknown, all: any): void {
    const found = all.allTests();
    const without = withoutAScreen([...new Set<string>(found.map((test: any) => test.location.file))]);
    const tests = found
      .filter(({ location, expectedStatus }: any) =>
        expectedStatus !== 'skipped' && !DESKTOP_ONLY.includes(path.basename(location.file)) && !without.has(`${location.file}:${location.line}`))
      .map((test: any) => {
        const file = path.basename(test.location.file);
        const [, , , ...titles] = test.titlePath(); // nothing, the project, the file
        return {
          ...placeOf(file), folder: path.basename(path.dirname(test.location.file)), title: test.title, file,
          path: path.relative(E2E, test.location.file), line: test.location.line, suite: titles.slice(0, -1).join(' '),
        };
      })
      .sort((a: { at: number }, b: { at: number }) => a.at - b.at)
      .map(({ at, ...test }: { at: number } & ListedTest) => test);
    fs.writeFileSync(process.env.STEP_THROUGH_LIST!, JSON.stringify(tests));
  }
};
