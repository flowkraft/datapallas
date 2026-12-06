// The quality tools Argus shows, in its menu's order, and the parts each runs on (a Java module or an app). Argus's
// command runs each tool (the API contracts are the module argus/api-contracts, shown first and apart from these).
// Where each part's page and each tool's log are, relative to target/argus-report/: toolPage and toolLog.

/** A Java module or an app a tool runs on. */
export interface Part {
  id: string;
  label: string;
}

export interface QualityTool {
  id: string;
  /** Its name in the menu: the tool, and in brackets one or two words saying what it is for (the owner, 2026-12-06). */
  title: string;
  /** What it checks, in a few words. */
  checks: string;
  parts: Part[];
}

const javaModule = (name: string): Part => ({ id: name, label: `bkend/${name}` });
const JAVA_MODULES = ['common', 'update', 'reporting', 'server'].map(javaModule);
const ANGULAR: Part = { id: 'angular', label: 'Angular app (frend/reporting)' };
const AGORA: Part = { id: 'agora', label: 'The Agora (ui-startpage)' };

export const QUALITY_TOOLS: QualityTool[] = [
  { id: 'jacoco', title: 'JaCoCo (Code Coverage)', checks: "what the Java unit tests cover (Argus's junit step)",
    parts: JAVA_MODULES },
  { id: 'spotbugs', title: 'SpotBugs (Bug Finder)', checks: 'bug patterns, and find-sec-bugs', parts: JAVA_MODULES },
  { id: 'pmd', title: 'PMD (Java Complexity)', checks: 'complexity rules (pmd-complexity.xml)', parts: JAVA_MODULES },
  { id: 'cpd', title: 'CPD (Duplicate Code)', checks: 'copied and pasted code', parts: JAVA_MODULES },
  { id: 'error-prone', title: 'Error Prone + NullAway (Compiler Checks)',
    checks: "javac's [DefaultCharset] and [NullAway] warnings", parts: JAVA_MODULES },
  { id: 'spotless', title: 'Spotless (Java Formatting)', checks: 'Java formatting (checked, never applied)',
    parts: JAVA_MODULES },
  { id: 'eslint', title: 'ESLint (Frontend Lint)', checks: "the apps' own lint rules", parts: [ANGULAR, AGORA] },
  { id: 'complexity', title: 'ESLint (Frontend Complexity)',
    checks: 'complexity, depth, length, parameters, cognitive complexity', parts: [ANGULAR, AGORA] },
  { id: 'prettier', title: 'Prettier (Frontend Formatting)', checks: 'formatting (checked, never written)', parts: [
    { id: 'angular-rule', label: `${ANGULAR.label}, as ESLint warnings` },
    { id: 'angular-check', label: `${ANGULAR.label}, prettier --check` },
    { id: 'agora-rule', label: `${AGORA.label}, as ESLint warnings` },
    { id: 'agora-check', label: `${AGORA.label}, prettier --check` },
  ] },
  { id: 'javadoc', title: 'Javadoc (API Docs)', checks: "the library modules' API documentation",
    parts: ['common', 'reporting'].map(javaModule) },
  { id: 'compodoc', title: 'Compodoc (Angular Docs)', checks: "the Angular app's documentation and its coverage",
    parts: [ANGULAR] },
];

/** A part's page, as the tool's step of Argus's command writes it. */
export const toolPage = (tool: string, part: string) => `tools/${tool}/${part}/index.html`;

/** A tool's log of its last run, all parts in one. */
export const toolLog = (tool: string) => `logs/${tool}.log`;
