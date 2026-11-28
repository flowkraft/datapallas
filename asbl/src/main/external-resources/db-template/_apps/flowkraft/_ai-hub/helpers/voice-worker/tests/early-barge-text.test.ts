// The user's words stop the agent before the utterance ends, its own echo never does (src/stt/whisperHttp.ts echoesLinesPlaying, judge), on
// text: an echo written with other spellings and missing words is the agent's (agent-echo); the user's own sentence over the agent, sharing a
// word or two with it, is not.
// Fast, no network:  node tests/early-barge-text.test.ts
import { echoesLinesPlaying, sameWordNearly, judge, ECHO_SHARE_TO_SKIP_EARLY_STOP } from '../src/stt/whisperHttp.ts';

const results: boolean[] = [];
const check = (n: string, ok: boolean, d = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'} ${n}${d ? ': ' + d : ''}`); };
const seg = (text: string) => ({ segments: [{ text, no_speech_prob: 0.05, avg_logprob: -0.2 }] });

const AGENT_RO = 'Am verificat raportul de vânzări pentru luna aceasta și totul pare în regulă, cu o creștere de cinci procente față de luna trecută.';
const AGENT_EN = 'The first thing to know is that every request starts in the browser, which looks up the address of the server and opens a connection to it.';

{
  console.log('--- the echo of the lines playing, on text');
  check('A1 another ending is the same word', sameWordNearly('raport', 'raportul'));
  check('A1 one letter changed is the same word (î for â, marks gone)', sameWordNearly('vinzari', 'vanzari'));
  check('A1 two letters changed in a long word is the same word', sameWordNearly('connection', 'conection') && sameWordNearly('verificat', 'verificam'));
  check('A1 short words must be equal', !sameWordNearly('nu', 'ne') && !sameWordNearly('two', 'too') && !sameWordNearly('care', 'pare'));
  check('A1 different words are different', !sameWordNearly('facturile', 'procente') && !sameWordNearly('stop', 'starts'));
  check('A2 the Romanian echo with î for â and "asta" for "aceasta" is the agent\'s', echoesLinesPlaying('Am verificat raportul de vînzări pentru luna asta, totul pare în regulă.', AGENT_RO));
  check('A2 the echo cut at its start ("...ificat") is the agent\'s, for a look at a sound still being made', echoesLinesPlaying('ificat raportul de vânzări pe luna', AGENT_RO, ECHO_SHARE_TO_SKIP_EARLY_STOP));
  check('A2 ... but not enough to throw a whole utterance away (75% of its words)', !echoesLinesPlaying('ificat raportul de vânzări pe luna', AGENT_RO));
  check('A2 the English echo with words changed is the agent\'s', echoesLinesPlaying('The first thing you know is every request starts in a browser.', AGENT_EN));
  check('A3 the user over the agent, one word shared, is the user', !echoesLinesPlaying('Stai, nu despre raport, vreau să știu despre facturile restante.', AGENT_RO));
  check('A3 the user asking something else is the user', !echoesLinesPlaying('Stop. What is two plus two?', AGENT_EN));
  check('A3 the user on the same subject, in other words, is the user', !echoesLinesPlaying('Bine, dar care a fost creșterea la clienții noi?', AGENT_RO));
  check('A3 one word tells nothing', !echoesLinesPlaying('Raportul.', AGENT_RO));
  check('A3 nothing playing: nothing is an echo', !echoesLinesPlaying('Am verificat raportul de vânzări.', ''));
  check('A4 judge drops the echo of the lines playing (agent-echo)', judge(seg('Am verificat raportul de vînzări pentru luna asta, totul pare în regulă.'), 3, undefined, undefined, undefined, AGENT_RO).why === 'agent-echo');
  check('A4 judge keeps the user\'s words over the agent', judge(seg('Stai, nu despre raport, vreau să știu despre facturile restante.'), 3, undefined, undefined, undefined, AGENT_RO).text === 'Stai, nu despre raport, vreau să știu despre facturile restante.');
  const AGENT_EN_TWO = AGENT_EN + ' Then the browser sends the request line and the headers, and the server reads them, finds the right handler and prepares an answer.';
  const MIXED = 'The first thing to know is that every request starts in the browser, which looks up the address of the server. I want to ask you something else entirely. What is 2 plus 2? And the headers, and the server reads them.';
  check('A5 the user\'s words in one utterance with the agent\'s echo are never lost', judge(seg(MIXED), 15, undefined, AGENT_EN_TWO, undefined, AGENT_EN_TWO).text === MIXED);
  check('A4 judge without the lines playing keeps all (as before)', judge(seg('Am verificat raportul de vînzări pentru luna asta.'), 3).text === 'Am verificat raportul de vînzări pentru luna asta.');
}

const failed = results.filter((x) => !x).length;
console.log(failed ? `FAIL: ${failed} of ${results.length}` : `PASS: all ${results.length} checks`);
process.exit(failed ? 1 : 0);
