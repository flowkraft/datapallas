// The server's WebSocket (STOMP) endpoint and topics, read from both sides' sources as text: the server's endpoint and
// broker topics (WebSocketConfiguration.java), every topic it sends to (each `convertAndSend`, through Constants.java),
// and the endpoint and topics the Angular app subscribes to (websocket.service.ts, through its constants.ts). A topic
// or endpoint one side has and the other lacks is listed in common/known-departures.json, with its reason.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const moduleDir = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');
const repoDir = join(moduleDir, '..', '..');
const serverSources = join(repoDir, 'bkend', 'server', 'src', 'main', 'java');
const serverPackage = join(serverSources, 'com', 'flowkraft');
const frendApp = join(repoDir, 'frend', 'reporting', 'src', 'app');
const TEST = 'websocket/topics.test.ts';

const read = (file: string) => readFileSync(file, 'utf8');

/** The `String` constants of a Java class or the `static` ones of a TypeScript class, by name. */
function constantsOf(source: string, declared: RegExp): Map<string, string> {
  return new Map([...source.matchAll(declared)].map((found) => [found[1], found[2]]));
}

const javaConstants = constantsOf(read(join(serverPackage, 'common', 'Constants.java')),
  /static final String (\w+)\s*=\s*"([^"]*)"/g);
const frendConstants = constantsOf(read(join(frendApp, 'helpers', 'constants.ts')), /static (\w+)\s*=\s*'([^']*)'/g);

/** A Java argument as the topic it names: `Constants.X` or a string literal. */
function javaValue(argument: string): string {
  const literal = /^"([^"]*)"$/.exec(argument.trim());
  if (literal) return literal[1];
  const constant = /^Constants\.(\w+)$/.exec(argument.trim());
  const value = constant && javaConstants.get(constant[1]);
  if (!value) throw new Error(`Cannot read the topic ${argument}: not a literal or a constant of Constants.java`);
  return value;
}

const javaFiles = (dir: string): string[] => readdirSync(dir, { recursive: true, encoding: 'utf8' })
  .filter((file) => file.endsWith('.java')).map((file) => join(dir, file));

/** What each side has: the endpoint, the broker's topics, the topics sent to, the topics subscribed to. */
function sides() {
  const configuration = read(join(serverPackage, 'websocket', 'WebSocketConfiguration.java'));
  const broker = [...configuration.matchAll(/enableSimpleBroker\(([^)]*)\)/g)]
    .flatMap((found) => found[1].split(',').map(javaValue));
  const serverEndpoints = [...configuration.matchAll(/addEndpoint\(([^)]*)\)/g)].map((found) => javaValue(found[1]));
  const sent = new Set(javaFiles(serverSources)
    .flatMap((file) => [...read(file).matchAll(/convertAndSend\(\s*([^,]+?)\s*,/g)].map((found) => javaValue(found[1]))));

  const service = read(join(frendApp, 'providers', 'websocket.service.ts'));
  const frendValue = (name: string) => {
    const value = frendConstants.get(name);
    if (value === undefined) throw new Error(`constants.ts has no ${name}`);
    return value;
  };
  const subscribed = [...service.matchAll(/new TopicOptions\(\s*Constants\.(\w+)/g)].map((found) => frendValue(found[1]));
  const backendUrl = /BACKEND_URL = '([^']*)'/.exec(read(join(frendApp, 'helpers', 'websocket-endpoint.ts')))?.[1] ?? '';
  const frendEndpoints = [...service.matchAll(/socketUrl = Constants\.(\w+)/g)]
    .map((found) => backendUrl + frendValue(found[1]));
  return { serverEndpoints, frendEndpoints, broker: new Set(broker), sent, subscribed: new Set(subscribed) };
}

/** A line per endpoint and topic, with the sides that have it. */
function topicLines(): string[] {
  const { serverEndpoints, frendEndpoints, broker, sent, subscribed } = sides();
  const endpoints = [...new Set([...serverEndpoints, ...frendEndpoints])].sort().map((endpoint) => {
    const has = [serverEndpoints.includes(endpoint) && 'server', frendEndpoints.includes(endpoint) && 'frend'];
    return `endpoint ${endpoint} | ${has.filter(Boolean).join(', ')}`;
  });
  const topics = [...new Set([...broker, ...sent, ...subscribed])].sort().map((topic) => {
    const has = [sent.has(topic) && 'server sends', broker.has(topic) && 'broker', subscribed.has(topic) && 'frend subscribes'];
    return `topic ${topic} | ${has.filter(Boolean).join(', ')}`;
  });
  return [...endpoints, ...topics];
}

/** What one side has and the other lacks. */
function gaps(): string[] {
  const { serverEndpoints, frendEndpoints, broker, sent, subscribed } = sides();
  return [
    ...serverEndpoints.filter((endpoint) => !frendEndpoints.includes(endpoint)).map((one) => `${one}: the frend does not connect to it`),
    ...frendEndpoints.filter((endpoint) => !serverEndpoints.includes(endpoint)).map((one) => `${one}: the server has no such endpoint`),
    ...[...sent].filter((topic) => !broker.has(topic)).map((topic) => `${topic}: sent, not a broker topic`),
    ...[...sent].filter((topic) => !subscribed.has(topic)).map((topic) => `${topic}: sent, nobody subscribes`),
    ...[...subscribed].filter((topic) => !sent.has(topic)).map((topic) => `${topic}: subscribed, the server never sends to it`),
  ].sort();
}

const contractLines = () => read(join(moduleDir, 'contracts', 'websocket', 'topics.txt')).split('\n')
  .map((line) => line.trimEnd()).filter((line) => line !== '' && !line.startsWith('#'));

function listedGaps(): string[] {
  const all: Record<string, Record<string, string>> =
    JSON.parse(read(join(moduleDir, 'contracts', 'common', 'known-departures.json')));
  return Object.keys(all[TEST] ?? {}).sort();
}

describe("the server's WebSocket endpoint and topics, and the frend's subscriptions", () => {
  it('are as contracts/websocket/topics.txt writes them', () => {
    // given
    const written = contractLines();

    // when
    const lines = topicLines();

    // then
    assert.deepEqual(lines, written, 'A WebSocket endpoint or topic changed (+ in the code, - in '
      + 'contracts/websocket/topics.txt). Change the server and the frend together, and the file in the same commit. '
      + 'AI agents: stop here and show the owner this message; '
      + 'change the contract or its test only once the owner says OK (the owner, 2026-12-04).');
  });

  it('match on both sides, but for the departures listed', () => {
    // when
    const found = gaps();

    // then
    assert.deepEqual(found, listedGaps(), 'One side has a WebSocket endpoint or topic the other lacks (+ found, - listed '
      + 'in contracts/common/known-departures.json).');
  });
});
