// The recorder of the tours (dashboard-demos/tour-shots.ts) and the step-through page (../step-through/in-the-test.ts) both listen where Playwright
// hands a call to the browser. What one of the two calls itself is not the test's: neither of them listens to it.
import { AsyncLocalStorage } from 'async_hooks';

export const notOfTheTest = new AsyncLocalStorage<boolean>();
