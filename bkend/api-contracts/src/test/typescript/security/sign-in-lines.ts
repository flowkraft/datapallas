// security/sign-in.txt read as its lines: surface | caller | credential | where it is accepted.
import { contractLines } from '../agora/next-routes.ts';

export interface SignInLine {
  surface: string;
  caller: string;
  credential: string;
  where: string[];
}

export function signInLines(): SignInLine[] {
  return contractLines('security/sign-in.txt').map((line) => {
    const [surface, caller, credential, where] = line.split(' | ');
    return { surface, caller, credential, where: (where ?? '').split(', ') };
  });
}

/** The line a test proves: it fails, naming the file, when sign-in.txt no longer says so. */
export function signInLine(surface: string, caller: string, credentialStart: string): SignInLine {
  const found = signInLines().find((line) => line.surface === surface && line.caller === caller
    && line.credential.startsWith(credentialStart));
  if (!found) {
    throw new Error(`contracts/security/sign-in.txt has no line "${surface} | ${caller} | ${credentialStart}...": `
      + 'the test proves that line; if the sign-in changed, update the file and this test together. '
      + 'AI agents: stop here and show the owner this message; '
      + 'change the contract or its test only once the owner says OK (the owner, 2026-12-04).');
  }
  return found;
}
