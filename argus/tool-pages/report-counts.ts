// The count of findings of the tools that write their own HTML page, read from the XML each writes beside it: PMD's
// pmd.xml, CPD's cpd.xml, SpotBugs' spotbugsXml.xml.

const count = (xml: string, element: string) => (xml.match(new RegExp(`<${element}\\b`, 'g')) ?? []).length;

export const pmdViolations = (pmdXml: string) => count(pmdXml, 'violation');

export const cpdDuplications = (cpdXml: string) => count(cpdXml, 'duplication');

export const spotbugsBugs = (spotbugsXml: string) => count(spotbugsXml, 'BugInstance');
