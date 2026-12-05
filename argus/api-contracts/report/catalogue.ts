// What the report says about each API: what it is for, who calls it, its area, its sign-in, its contracts with the
// test and check level of each, the tool that shows it and a shipped example. The public APIs come first (the README's
// first section). The facts come from the README's sections Context and Conventions.

/** How a contract's test checks, strongest first (the README, "What makes a pass true"). */
export type Level = 'started-server' | 'executed' | 'metadata' | 'text';

export interface Contract {
  /** What the contract holds: a file or folder under contracts/, or what the test reads. */
  what: string;
  /** The test, written as known-departures.json keys it: `rest/EndpointsSpec`, `agora/routes.test.ts`. */
  test: string;
  level: Level;
}

/** A well-established tool that shows the API (report/tools.ts). */
export type View = 'swagger-rest' | 'swagger-agora' | 'swagger-agents' | 'asyncapi' | 'custom-elements' | 'cli-help';

export interface Api {
  id: string;
  title: string;
  isPublic: boolean;
  purpose: string;
  callers: string;
  area: string;
  signIn: string;
  /** The folders under contracts/ whose files are this API's contracts. */
  folders: string[];
  view?: View;
  contracts: Contract[];
  /** Shipped files that show the API in use, relative to the repo. */
  examples: string[];
}

const AI_HUB = 'asbl/src/main/external-resources/db-template/_apps/flowkraft/_ai-hub';
const SAMPLES = 'asbl/src/main/external-resources/db-template/config';

export const APIS: Api[] = [
  {
    id: 'web-components',
    title: 'Web components',
    isPublic: true,
    purpose: 'Dashboards, datatables with paging, pivot tables, charts, slicers and cubes, embedded in any web page: '
      + 'attributes, properties, events, methods and the embed and share URLs.',
    callers: "Web developers' pages and portals, DataPallas's own dashboards and the Agora's canvas.",
    area: 'Reads the REST area report-data (the viewer\'s side), and embedding for its tokens.',
    signIn: 'An embed token (`embed-token`) minted by the host application, a share link, or the DataPallas session.',
    folders: ['web-components'],
    view: 'custom-elements',
    contracts: [
      { what: 'web-components/custom-elements.json', test: 'web-components/declared-api.test.ts', level: 'metadata' },
      { what: 'the conventions (glossary)', test: 'web-components/conventions.test.ts', level: 'metadata' },
      { what: 'config/json-only-options.txt', test: 'web-components/json-only-options.test.ts', level: 'metadata' },
    ],
    examples: [`${SAMPLES}/samples/g-dashboard/g-dashboard-template.html`],
  },
  {
    id: 'rest',
    title: 'REST API',
    isPublic: true,
    purpose: 'Every DataPallas operation over HTTP: jobs, reports and their data, cubes, canvases, queries, '
      + 'connections, embedding, and the helpers.',
    callers: 'The DataPallas screens (Angular), the web components, the Agora and its agents, portals, and other '
      + 'systems.',
    area: 'Areas by use case: the page "Areas" (common/areas.txt).',
    signIn: 'The session (`/api/auth/login`), the installation\'s API key (`X-API-Key`) or an embed token; each '
      + 'endpoint\'s roles in contracts/rest/roles.txt.',
    folders: ['rest'],
    view: 'swagger-rest',
    contracts: [
      { what: 'rest/endpoints.txt', test: 'rest/EndpointsSpec', level: 'started-server' },
      { what: 'rest/roles.txt', test: 'rest/RolesSpec', level: 'metadata' },
      { what: 'rest/answers/', test: 'rest/AnswersSpec', level: 'started-server' },
      { what: "the callers' URLs", test: 'rest/CallerUrlsSpec', level: 'text' },
      { what: 'the glossary names', test: 'rest/GlossaryNamesSpec', level: 'text' },
      { what: 'common/areas.txt', test: 'common/areas.test.ts', level: 'text' },
    ],
    examples: ['argus/api-contracts/contracts/rest/answers/rep-employee-payslip.txt'],
  },
  {
    id: 'cli',
    title: 'CLI',
    isPublic: true,
    purpose: 'Bursting, generation, merging and QA runs, connection tests and SQL, licence and services, from a '
      + 'command line or a scheduler.',
    callers: 'Admins, schedulers and scripts; the DataPallas server, which runs jobs through it.',
    area: 'The groups job, connection and system: the page "Areas" (common/areas.txt).',
    signIn: 'None: the CLI runs as the user who starts it, with the installation\'s files (open question 7).',
    folders: ['cli'],
    view: 'cli-help',
    contracts: [
      { what: 'cli/commands.txt', test: 'cli/CommandsSpec', level: 'metadata' },
      { what: "the server's command lines", test: 'cli/ServerArgumentsSpec', level: 'executed' },
      { what: 'common/areas.txt', test: 'common/areas.test.ts', level: 'text' },
    ],
    examples: ['asbl/src/main/external-resources/db-template/datapallas.sh'],
  },
  {
    id: 'dsl',
    title: 'Groovy DSLs and data scripts',
    isPublic: true,
    purpose: 'How report authors describe charts, tabulators, pivot tables, slicers, report parameters and cubes, and '
      + 'the bindings a data script gets.',
    callers: 'Report authors, the Agora\'s editors and AI prompts, the shipped samples.',
    area: 'Configure a report (reports) and define cubes (cubes); parsed by the REST area dsl.',
    signIn: 'None of its own: the files are an installation\'s configuration.',
    folders: ['dsl'],
    contracts: [
      { what: 'dsl/keywords.txt', test: 'dsl/KeywordsSpec', level: 'metadata' },
      { what: 'the shipped DSL files', test: 'dsl/ShippedDslFilesSpec', level: 'executed' },
      { what: 'dsl/cube-sql.txt', test: 'dsl/CubeSqlSpec', level: 'executed' },
      { what: 'the keyword rules (glossary)', test: 'dsl/KeywordRulesSpec', level: 'text' },
    ],
    examples: [`${SAMPLES}/samples-cubes/crm-sales/sales-pipeline-cube-config.groovy`],
  },
  {
    id: 'scripts',
    title: 'Bursting scripts and lifecycle',
    isPublic: true,
    purpose: 'The Groovy scripts that run at each step of a burst, and what `ctx` gives them.',
    callers: 'Report authors and the shipped script samples.',
    area: 'Jobs (burst, generate, distribute).',
    signIn: 'None of its own: the scripts are an installation\'s configuration.',
    folders: ['scripts'],
    contracts: [{ what: 'scripts/ctx.txt, scripts/lifecycle.txt', test: 'scripts/ShippedScriptsSpec', level: 'executed' }],
    examples: ['bkend/reporting/src/main/external-resources/template/scripts/burst/samples/add_and_format_page_numbers.groovy'],
  },
  {
    id: 'variables',
    title: 'Variables and document markers',
    isPublic: true,
    purpose: 'The `${...}` variables in settings, templates and scripts, and the markers customers put in their '
      + 'documents (burst tokens, user variables, skip markers).',
    callers: 'Report authors and customers\' documents.',
    area: 'Jobs (burst, generate, distribute).',
    signIn: 'None of its own.',
    folders: ['variables'],
    contracts: [
      { what: 'variables/names.txt', test: 'variables/VariablesSpec', level: 'executed' },
      { what: 'variables/markers.txt', test: 'variables/DocumentMarkersSpec', level: 'executed' },
    ],
    examples: ['bkend/reporting/src/main/external-resources/template/config/burst/settings.xml'],
  },
  {
    id: 'config',
    title: 'Settings and configuration files',
    isPublic: true,
    purpose: 'The XML settings and the `*-config.json` files people edit, and the JSON-only widgets\' options.',
    callers: 'Admins and report authors, the DataPallas screens, the Agora.',
    area: 'Configure a report (reports) and connections.',
    signIn: 'None of its own: the files are an installation\'s configuration.',
    folders: ['config'],
    contracts: [
      { what: 'every shipped XML and *-config.json', test: 'config/ShippedConfigSpec', level: 'executed' },
      { what: 'config/json-only-options.txt', test: 'web-components/json-only-options.test.ts', level: 'metadata' },
    ],
    examples: ['bkend/reporting/src/main/external-resources/template/config/burst/settings.xml'],
  },
  {
    id: 'agora',
    title: "The Agora's routes",
    isPublic: false,
    purpose: "The AI Hub's own HTTP routes (Next.js) and its client of the DataPallas API.",
    callers: "The Agora's pages in the browser.",
    area: 'Its own routes; its calls to DataPallas use the REST areas.',
    signIn: "The Agora's session; its calls to DataPallas forward the signed-in person's session and XSRF token.",
    folders: ['agora'],
    view: 'swagger-agora',
    contracts: [
      { what: 'agora/routes.txt', test: 'agora/routes.test.ts', level: 'text' },
      { what: 'its DataPallas client and proxy', test: 'agora/client.test.ts', level: 'started-server' },
    ],
    examples: [],
  },
  {
    id: 'agents',
    title: "The agents' routes and skills",
    isPublic: false,
    purpose: "The agents' routes in the Agora, the skills' scripts and the key-proxy's doors.",
    callers: 'The agents (Letta), Kilo Code, the voice pages.',
    area: 'Its own routes; the skills call the REST areas.',
    signIn: "The Agora's session; the skills carry their own machine token (agent-skills), Kilo Code its own (kilo-code).",
    folders: ['agents'],
    view: 'swagger-agents',
    contracts: [
      { what: 'agents/routes.txt', test: 'agents/routes.test.ts', level: 'text' },
      { what: "the skills' calls", test: 'agents/test_skills.py', level: 'started-server' },
    ],
    examples: [`${AI_HUB}/helpers/key-proxy/server.js`],
  },
  {
    id: 'chat2db',
    title: "Chat2DB's API",
    isPublic: false,
    purpose: 'Questions in plain words answered with SQL and rows, streamed (FastAPI).',
    callers: 'The Agora (its Chat2DB routes) and the skill db_query.py.',
    area: 'Its own; it asks DataPallas for connections, their schemas and their rows (run-sql).',
    signIn: '`X-Chat2DB-Key`, and the signed-in user\'s name from the Agora; to DataPallas, its own machine token (chat2db).',
    folders: ['chat2db'],
    contracts: [
      { what: 'chat2db/routes.txt', test: 'chat2db/test_routes.py', level: 'metadata' },
      { what: 'chat2db/samples/', test: 'chat2db/test_stream.py', level: 'executed' },
      { what: "the Agora's side", test: 'chat2db/agora-side.test.ts', level: 'executed' },
    ],
    examples: ['argus/api-contracts/contracts/chat2db/samples/ask-stream.txt'],
  },
  {
    id: 'websocket',
    title: 'WebSocket topics',
    isPublic: false,
    purpose: 'Live job statistics and log tailing, pushed by the server.',
    callers: 'The DataPallas screens.',
    area: 'Jobs (logs, statistics).',
    signIn: 'The DataPallas session.',
    folders: ['websocket'],
    view: 'asyncapi',
    contracts: [{ what: 'websocket/topics.txt', test: 'websocket/topics.test.ts', level: 'text' }],
    examples: [],
  },
  {
    id: 'desktop-ipc',
    title: "The desktop app's IPC channels",
    isPublic: false,
    purpose: "Messages between Electron's main process and the desktop app's screens.",
    callers: "The desktop app's own two sides.",
    area: 'The desktop shell.',
    signIn: 'None: both sides run in one process tree.',
    folders: ['desktop-ipc'],
    contracts: [{ what: 'desktop-ipc/channels.txt', test: 'desktop-ipc/channels.test.ts', level: 'text' }],
    examples: [],
  },
  {
    id: 'security',
    title: 'Sign-in and machine callers',
    isPublic: false,
    purpose: 'How each kind of caller proves who it is on each surface, what is open without a credential, and every machine caller with its own token and the roles it needs.',
    callers: 'Every caller: people in a browser, the desktop shell, the portals, the AI Hub (the Agora, Chat2DB, the agents, Kilo Code), scripts.',
    area: 'Sign-in (`/api/auth`, `/api/me`); machine tokens are issued under users and groups (`/api/iam/tokens`, `system token`).',
    signIn: 'A person: a session with its XSRF token; a machine: its own named token as `X-API-Key`; a visitor of an embedded page: an embed token.',
    folders: ['security'],
    contracts: [
      { what: 'security/sign-in.txt, the server', test: 'security/SignInSpec', level: 'started-server' },
      { what: 'security/sign-in.txt, the Agora and the web components', test: 'security/sign-in.test.ts', level: 'started-server' },
      { what: 'security/sign-in.txt, Chat2DB', test: 'chat2db/test_sign_in.py', level: 'executed' },
      { what: 'security/callers.txt', test: 'security/callers.test.ts', level: 'text' },
    ],
    examples: [],
  },
  {
    id: 'other',
    title: 'Copied constants, Docker install, key-proxy',
    isPublic: false,
    purpose: 'The constants three components each keep a copy of, the Docker install, and the key-proxy\'s doors.',
    callers: 'The web components, the Agora and the server; the people who install DataPallas with Docker.',
    area: 'None: they hold the components together.',
    signIn: 'Not an API that signs in.',
    folders: ['other'],
    contracts: [
      { what: 'other/copied-constants.txt', test: 'other/copied-constants.test.ts', level: 'text' },
      { what: 'other/install.txt', test: 'other/install.test.ts', level: 'text' },
      { what: 'other/key-proxy.txt', test: 'agents/test_skills.py', level: 'text' },
    ],
    examples: ['asbl/docker/docker-compose.yml'],
  },
];

/** The checks every API relies on: the started server and the glossary. */
export const COMMON_CONTRACTS: Contract[] = [
  { what: 'the started server', test: 'common/StartedServerSpec', level: 'started-server' },
  { what: 'the started server, from TypeScript', test: 'common/server.test.ts', level: 'started-server' },
  { what: 'the started server, from Python', test: 'common/test_server.py', level: 'started-server' },
  { what: 'common/glossary.json', test: 'common/glossary.test.ts', level: 'text' },
  { what: 'common/areas.txt', test: 'common/areas.test.ts', level: 'text' },
];
