// The count of findings of the tools that write their own HTML page, read from the XML each writes beside it: PMD's
// pmd.xml, CPD's cpd.xml, SpotBugs' spotbugsXml.xml; and the Java unit tests' counts, from surefire's TEST-<class>.xml.

const count = (xml: string, element: string) => (xml.match(new RegExp(`<${element}\\b`, 'g')) ?? []).length;

export const pmdViolations = (pmdXml: string) => count(pmdXml, 'violation');

export const cpdDuplications = (cpdXml: string) => count(cpdXml, 'duplication');

export const spotbugsBugs = (spotbugsXml: string) => count(spotbugsXml, 'BugInstance');

/** A surefire result file's tests, and how many of them failed or ended in an error (its `<testsuite>` attributes). */
export function surefireCounts(surefireXml: string): { tests: number; failed: number } {
  const suite = /<testsuite\b[^>]*>/.exec(surefireXml)?.[0] ?? '';
  const attribute = (name: string) => Number(new RegExp(`\\s${name}="(\\d+)"`).exec(suite)?.[1] ?? 0);
  return { tests: attribute('tests'), failed: attribute('failures') + attribute('errors') };
}
