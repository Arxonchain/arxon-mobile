import assert from 'node:assert/strict';
import { activePhrase, EXAMPLE_PHRASE, phraseQuiz, phraseQuizReady, resolvePhraseWords } from '../../src/walletFigma/flow/phraseWords.ts';

for (const length of [12,24]) {
  const words = Array.from({ length }, (_, i) => 'fixture-' + i);
  const secret = words.join('  ');
  assert.deepEqual(activePhrase(secret,false),words);
  assert.equal(activePhrase(secret,true),null);
  assert.deepEqual(resolvePhraseWords({app:true,words}).words,words);
  for (let n=0;n<27;n++) {
    const positions = [n%3,Math.floor(n/3)%3,Math.floor(n/9)];
    const questions = phraseQuiz(words,positions);
    assert.equal(questions[2].label,'#'+length);
    const answers = questions.map((q,i) => {
      assert.equal(new Set(q.options).size,3);
      assert.equal(q.options[positions[i]],q.answer);
      return q.answer;
    });
    assert.equal(phraseQuizReady(words,answers),true);
    answers[2] = 'incorrect';
    assert.equal(phraseQuizReady(words,answers),false);
  }
}
for (const length of [0,1,11,13,23,25]) {
  assert.equal(activePhrase(Array(length).fill('fixture').join(' '),false),null);
}
assert.equal(activePhrase(null,false),null);
assert.equal(activePhrase(EXAMPLE_PHRASE.join(' '),false),null);
console.log('PASS active wallet, lock, preview isolation, full 12/24 words and 54 quiz arrangements');
