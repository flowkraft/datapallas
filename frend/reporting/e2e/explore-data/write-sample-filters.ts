// Writes `sample-filters.generated.json`, the filters of the sample dashboards for the page of all states (`sample-filters.ts` says why).
//
// Run it the way the Jasmine suite runs, from `frend/reporting`:
//   docker run --rm -v <repo>:/x -w /x/frend/reporting node:20-slim \
//     npx ts-node -r tsconfig-paths/register --project e2e/tsconfig.e2e.json \
//     e2e/explore-data/write-sample-filters.ts

import * as fs from "fs";

import { asText, GENERATED_FILE, sampleFilters } from "./sample-filters";

const samples = sampleFilters();
fs.writeFileSync(GENERATED_FILE, asText(samples), "utf8");
console.log(`${GENERATED_FILE}: ${samples.length} dashboards`);
