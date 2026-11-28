// piperText (src/tts/piper.ts): the text as the local voice (Piper) and the cloud voice get it. A full stop followed by a small letter (after a
// closing bracket, a quote, a file name, a web address) was read "dot", the two sentences run together and rushed; a full stop inside a word
// (README.md) rushed the whole sentence. The voice settings' excludes come first. Text only (Piper itself is not run).
// Fast, no network:  node tests/piper-text.test.ts
import { piperText } from '../src/tts/piper.ts';
import { excludesOf } from '../src/tts/settings.ts';

let failed = 0, n = 0;
const check = (name: string, ok: boolean, d = '') => { n++; if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${d ? ': ' + d : ''}`); };
const said = 'Item 1. draw the chessboard (the current position, as the board you asked for). done, Athena.';

check('after ")." a small letter gets its capital', piperText(said) === 'Item 1. Draw the chessboard (the current position, as the board you asked for). Done, Athena.', piperText(said));
check('after "]." too', piperText('the board [as asked]. done.') === 'the board [as asked]. Done.');
check('after a closing quote and a full stop too', piperText('he said "yes". then he left.') === 'he said "yes". Then he left.' && piperText('it is “fine”. ok') === 'it is “fine”. Ok');
check('after a file name, a web address, code, any full stop', piperText('saved to notes.md. then') === 'saved to notes md. Then' && piperText('see example.com. then') === 'see example com. Then'
  && piperText('it is `done`. next') === 'it is `done`. Next' && piperText('he said so. then') === 'he said so. Then');
check('")." with no space gets its space', piperText('done (all of it).then we go') === 'done (all of it). Then we go');
check('a word with an accent too', piperText('(gata). ăsta') === '(gata). Ăsta');
check('a full stop inside a word is a space (not "dot")', piperText('go to example.com now.') === 'go to example com now.' && piperText('in price-tracker/README.md with') === 'in price-tracker/README md with'
  && piperText('stats.py and Next.js') === 'stats py and Next js' && piperText('v2.js') === 'v2 js', piperText('in price-tracker/README.md with'));
for (const t of ['version 2.5 is out.', 'v1.2 and 3.5x', 'a.m. or p.m.', 'see e.g. the board, i.e. the one.', 'și altele, ș.a. mai departe', 'asked (for).', 'asked (for). Done.', 'Item 1. Draw the board.'])
  check(`untouched: ${t}`, piperText(t) === t, piperText(t));
check('spaces and line breaks become one space', piperText('one\n\n two\tthree') === 'one two three');

// the excludes of the settings page (tts.piper.excludes): taken out, or said another way, capitals or not, before everything else
const ex = excludesOf({ tts: { piper: { excludes: ['.md', 'CI/CD => C I C D', '   ', '=> nothing before', 'a+b => x', 'cost => $1', 7] } } });
check('excludes: the lines as pairs, empty ones and ones with nothing before "=>" left out', JSON.stringify(ex) === JSON.stringify([['.md', ''], ['CI/CD', 'C I C D'], ['a+b', 'x'], ['cost', '$1']]), JSON.stringify(ex));
check('excludes: ".md" taken out, capitals or not, before the full stop rule', piperText('see README.md and NOTES.MD now', ex) === 'see README and NOTES now', piperText('see README.md and NOTES.MD now', ex));
check('excludes: "=>" says the right side; the text is taken as it is written ("+", "$")', piperText('our CI/CD runs a+b at no cost, ab', ex) === 'our C I C D runs x at no $1, ab', piperText('our CI/CD runs a+b at no cost, ab', ex));
check('excludes: none, or a document without them, change nothing', piperText('see README.md', []) === 'see README md' && excludesOf({}).length === 0 && excludesOf({ tts: { piper: { excludes: 'x' } } }).length === 0);

console.log(`${n - failed}/${n} passed`);
process.exit(failed ? 1 : 0);
