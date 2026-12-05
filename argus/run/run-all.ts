// `npm run all`: every step of Argus (the JaCoCo pages, the prepare step, the API contracts, each quality tool), then
// Argus's page, target/argus-report/index.html (run/argus-run.ts). `npm run all -- <step> ...` runs only those steps,
// for example `npm run all -- prepare spotbugs`; the tools read what the prepare step left, so after a change of the
// code the prepare step goes first. A failed tool is recorded on the page and in the ARGUS_RESULT line, and the run
// goes on; it exits 1 only when the page could not be written, and 2 for an unknown step.
import { runArgus, unknownSteps } from './argus-run.ts';
import { ARGUS_STEPS } from './argus-steps.ts';

const only = process.argv.slice(2);
const unknown = unknownSteps(only);
if (unknown.length) {
  console.error(`Not Argus's steps: ${unknown.join(', ')}. Its steps, in their order: `
    + `${ARGUS_STEPS.map((step) => step.id).join(' ')}.`);
  process.exitCode = 2;
} else {
  process.exitCode = (await runArgus({ only })).exitCode;
}
