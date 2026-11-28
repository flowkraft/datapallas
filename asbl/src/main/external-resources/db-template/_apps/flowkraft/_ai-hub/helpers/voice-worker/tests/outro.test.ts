// The closing lines of videos that speech to text models make up on noise (src/stt/whisperHttp.ts isOutro): dropped when the whole text is such
// lines on a short clip, the user's own sentences never.
// Fast, no network:  node tests/outro.test.ts
import { isOutro, judge } from '../src/stt/whisperHttp.ts';

const results: boolean[] = [];
const check = (n: string, ok: boolean) => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'} ${n}`); };
const seg = (text: string) => ({ segments: [{ text, no_speech_prob: 0.05, avg_logprob: -0.2 }] });

check('"Să vă mulțumim pentru vizionare." is an outro', isOutro('Să vă mulțumim pentru vizionare.', 1.4));
check('the 13-word outro that reached the agents is an outro', isOutro('Nu uitați să vă abonați la canal, să vă mulțumim și la revedere!', 1.7));
check('judge drops the 13-word outro', judge(seg('Nu uitați să vă abonați la canal, să vă mulțumim și la revedere!'), 1.7).why === 'outro');
check('the user\'s sentence about subscribing is not an outro', !isOutro('Athena, verifică dacă m-am abonat la canalul acela de știri.', 3));
check('a long clip is never an outro', !isOutro('Să vă mulțumim pentru vizionare.', 5));
check('a long text is never an outro', !isOutro('Să vă mulțumim pentru vizionare și nu uitați să vă abonați la canal pentru că în fiecare săptămână avem episoade noi.', 3));

const failed = results.filter((x) => !x).length;
console.log(failed ? `FAIL: ${failed} of ${results.length}` : `PASS: all ${results.length} checks`);
process.exit(failed ? 1 : 0);
