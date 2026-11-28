// The speech to text's filter for the agent's own words come back through the microphone (src/stt/whisperHttp.ts saysAgain, judge): what passes
// the echo gate and is written as the agent's sentence is dropped (why: agent); the user's own words, even quoting a few of the agent's, stay.
// Fast, no network:  node tests/agent-words.test.ts
import { judge, saysAgain } from '../src/stt/whisperHttp.ts';

const results: boolean[] = [];
const check = (n: string, ok: boolean) => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'} ${n}`); };
const AGENT = 'The first thing to know is that every request starts in the browser, which looks up the address of the server. Apoi browserul trimite cererea și antetele, iar serverul găsește codul potrivit.';

check('the agent\'s sentence come back is its own', saysAgain('Every request starts in the browser, which looks up the address.', AGENT));
check('a piece of it with a word misheard is its own', saysAgain('the first thing to know is that every request stars in the browser', AGENT));
check('Romanian without its marks is its own', saysAgain('apoi browserul trimite cererea si antetele', AGENT));
check('the user quoting a few of its words stays', !saysAgain('wait, what do you mean every request starts in the browser? I thought the server did that', AGENT));
check('the user\'s own sentence stays', !saysAgain('Stop for a moment and tell me about caching instead', AGENT));
check('two words never count as its own', !saysAgain('the browser', AGENT));
check('nothing said lately: nothing is its own', !saysAgain('every request starts in the browser', ''));
const seg = (text: string) => ({ segments: [{ text, no_speech_prob: 0.05, avg_logprob: -0.2 }] });
check('judge drops it as the agent\'s', judge(seg('Every request starts in the browser.'), 2, undefined, AGENT).why === 'agent');
check('judge keeps the user\'s words', judge(seg('Tell me about caching instead.'), 2, undefined, AGENT).text === 'Tell me about caching instead.');
check('judge without the agents\' words keeps all', judge(seg('Every request starts in the browser.'), 2).text === 'Every request starts in the browser.');

const failed = results.filter((x) => !x).length;
console.log(failed ? `FAIL: ${failed} of ${results.length}` : `PASS: all ${results.length} checks`);
process.exit(failed ? 1 : 0);
