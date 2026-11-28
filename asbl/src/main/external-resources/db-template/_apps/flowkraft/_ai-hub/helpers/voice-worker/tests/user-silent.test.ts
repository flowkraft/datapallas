// A thanks or a goodbye on its own after the user's silence is what the speech to text made up on an echo or a noise
// (src/stt/whisperHttp.ts isOnlyThanksOrGoodbye, judge): dropped (why: user-silent) when the user said nothing for more than 20 s, kept when the
// user spoke just before; the user's other words are never touched, however long the silence.
// Fast, no network:  node tests/user-silent.test.ts
import { judge, isOnlyThanksOrGoodbye } from '../src/stt/whisperHttp.ts';

const results: boolean[] = [];
const check = (n: string, ok: boolean) => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'} ${n}`); };
const seg = (text: string) => ({ segments: [{ text, no_speech_prob: 0.05, avg_logprob: -0.2 }] });

check('"La revedere!" is a goodbye', isOnlyThanksOrGoodbye('La revedere!'));
check('"Vă mulțumesc frumos!" with the cedilla ţ is a thanks', isOnlyThanksOrGoodbye('Vă mulţumesc frumos!'));
check('"Mulțumesc! La revedere!" is thanks and goodbye only', isOnlyThanksOrGoodbye('Mulțumesc! La revedere!'));
check('"Thank you." is a thanks', isOnlyThanksOrGoodbye('Thank you.'));
check('"Mulțumesc, Athena" is more than a thanks', !isOnlyThanksOrGoodbye('Mulțumesc, Athena'));
check('"La revedere, ne auzim mâine" is more than a goodbye', !isOnlyThanksOrGoodbye('La revedere, ne auzim mâine.'));
check('nothing is not a thanks', !isOnlyThanksOrGoodbye(''));
check('a goodbye after 25 s of silence is dropped', judge(seg('La revedere!'), 1.5, undefined, undefined, 25).why === 'user-silent');
check('a goodbye before the user ever spoke is dropped', judge(seg('La revedere!'), 1.5, undefined, undefined, Infinity).why === 'user-silent');
check('a goodbye 5 s after the user spoke goes on', judge(seg('La revedere!'), 1.5, undefined, undefined, 5).text === 'La revedere!');
check('the user\'s question after 10 minutes of silence goes on', judge(seg('Ce știri mai ai?'), 1.5, undefined, undefined, 600).text === 'Ce știri mai ai?');
check('without the silence known, a goodbye goes on', judge(seg('La revedere!'), 1.5).text === 'La revedere!');

const failed = results.filter((x) => !x).length;
console.log(failed ? `FAIL: ${failed} of ${results.length}` : `PASS: all ${results.length} checks`);
process.exit(failed ? 1 : 0);
