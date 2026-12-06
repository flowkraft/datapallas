// `npm run all`: every step of Argus (the JaCoCo pages, the prepare step, the Java unit tests, the API contracts, each
// quality tool), then Argus's page, target/argus-report/index.html (run/argus-run.ts). `npm run all-without-junit`
// leaves the unit tests out (`--without junit`; JaCoCo then shows the last pages there are). `npm run all -- <step>
// ...` runs only those steps, for example `npm run all -- prepare spotbugs`; the tools read what the prepare step left,
// so after a change of the code the prepare step goes first. A failed tool is recorded on the page and in the
// ARGUS_RESULT line, and the run goes on; it exits 1 only when the page could not be written, and 2 for an unknown
// step.
import { runArgus, unknownSteps } from './argus-run.ts';
import { ARGUS_STEPS } from './argus-steps.ts';

const only: string[] = [];
const without: string[] = [];
const args = process.argv.slice(2);
for (let at = 0; at < args.length; at += 1) {
  if (args[at] === '--without') {
    at += 1;
    without.push(args[at] ?? '(no step after --without)');
  } else {
    only.push(args[at]);
  }
}
const unknown = unknownSteps([...only, ...without]);
if (unknown.length) {
  console.error(`Not Argus's steps: ${unknown.join(', ')}. Its steps, in their order: `
    + `${ARGUS_STEPS.map((step) => step.id).join(' ')}. Usage: npm run all [-- [--without <step>] ... [<step> ...]]`);
  process.exitCode = 2;
} else {
  process.exitCode = (await runArgus({ only, without })).exitCode;
}
