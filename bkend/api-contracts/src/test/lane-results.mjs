// A node:test reporter for the TypeScript lane (src/test/run-lane.mjs): each test's file, name and result, as one
// JSON array, which the contracts report (report/build.ts) reads to show each contract's state. Suites are left out:
// their tests are counted; a file that fails before its tests run is a failed test named after the file.
export default async function* laneResults(source) {
  const results = [];
  for await (const event of source) {
    const ended = event.type === 'test:pass' || event.type === 'test:fail';
    if (ended && event.data.details?.type !== 'suite') {
      results.push({ file: event.data.file, name: event.data.name, passed: event.type === 'test:pass' });
    }
  }
  yield `${JSON.stringify(results, null, 2)}\n`;
}
