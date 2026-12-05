import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { areasFile, homes } from './areas.ts';
import { startedServer } from './server.ts';

interface Operation { tags?: string[]; summary?: string }
interface OpenApi { tags?: { name: string; description?: string }[]; paths: Record<string, Record<string, Operation>> }

const verbs = ['get', 'put', 'post', 'delete', 'patch', 'head', 'options'];

/** springdoc's OpenAPI spec of the started server, the one its Swagger page shows. */
async function swaggerSpec(): Promise<OpenApi> {
  const { baseUrl, apiKey } = startedServer();
  const answer = await fetch(`${baseUrl}/v3/api-docs`, { headers: { 'X-API-Key': apiKey } });
  assert.equal(answer.status, 200, '/v3/api-docs answers');
  return (await answer.json()) as OpenApi;
}

describe("the REST API's Swagger page, as springdoc writes it", () => {
  it('lists the areas of common/areas.txt as its tags, in that order, each described by its use cases', async () => {
    // given
    const spec = await swaggerSpec();
    // the server's pages are no API calls (areas.txt), so Swagger leaves their area out
    const apiAreas = areasFile().areas.filter((area) => area.rest.some((pattern) => pattern.startsWith('/api')));

    // when
    const tags = (spec.tags ?? []).map(({ name, description }) => ({ name, description }));

    // then
    assert.deepEqual(tags, apiAreas.map((area) => ({ name: area.id, description: area.useCases })));
  });

  it('files every endpoint under the tag of its area, with a one-line summary', async () => {
    // given
    const spec = await swaggerSpec();
    const { areas } = areasFile();

    // when
    const departures: string[] = [];
    let endpoints = 0;
    for (const [path, operations] of Object.entries(spec.paths)) {
      const area = homes(areas, 'rest', path.split('/').filter(Boolean));
      for (const verb of verbs.filter((one) => operations[one])) {
        endpoints += 1;
        const { tags = [], summary = '' } = operations[verb];
        const endpoint = `${verb.toUpperCase()} ${path}`;
        if (tags.length !== 1 || area.length !== 1 || tags[0] !== area[0]) {
          departures.push(`${endpoint}: tags ${JSON.stringify(tags)}, area ${JSON.stringify(area)}`);
        }
        if (summary.trim() === '' || summary.includes('\n')) departures.push(`${endpoint}: summary "${summary}"`);
      }
    }

    // then
    assert.ok(endpoints > 0, 'the spec has endpoints');
    assert.deepEqual(departures, []);
  });
});
