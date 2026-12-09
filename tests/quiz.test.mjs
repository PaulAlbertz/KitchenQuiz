import test from "node:test";
import assert from "node:assert/strict";
import { readFile, access, readdir } from "node:fs/promises";
import { QuizClock, validateConfig, validateQuestions, shuffled, prepareQuestion, validateQRLinks } from "../quiz.js";

const root = new URL("../", import.meta.url);
const readJSON = async path => JSON.parse(await readFile(new URL(path, root), "utf8"));
const config = await readJSON("config.json");
const manifest = await readJSON("questions/index.json");
const questions = (await Promise.all(manifest.files.map(file => readJSON(`questions/${file}`)))).flat();

test("all bilingual topic files are indexed, valid and have real local images", async () => {
  assert.equal(validateQuestions(questions), questions);
  const files = (await readdir(new URL("questions/", root))).filter(file => file !== "index.json");
  assert.deepEqual([...manifest.files].sort(), files.sort());
  assert.equal(new Set(questions.map(q => q.source)).size, 56);
  const count = level => questions.filter(q => q.difficulty === level).length;
  assert.deepEqual([questions.length, count("medium"), count("hard"), count("easy")], [86, 56, 20, 10]);
  const asked = questions.map(q => q.de.question.toLowerCase());
  assert.equal(new Set(asked).size, asked.length);
  for (const question of questions) {
    assert.match(question.source, /^slides\/[\w-]+\.html$/);
    if (question.image) await access(new URL(question.image, root));
    assert.doesNotMatch(JSON.stringify(question), /\b(?:Quantum|QNTM|Qntm|Edison|EDSN|Edsn|Efy|Evie|EFY|EM360)\b/);
  }
});

test("question is shown for exactly 20 seconds, answer for exactly 10 seconds", () => {
  const clock = new QuizClock(config);
  clock.start(100);
  assert.equal(clock.tick(100).remaining, 20);
  assert.equal(clock.tick(20099).phase, "question");
  assert.deepEqual(clock.tick(20100), { phase: "answer", changed: true, remaining: 10, duration: 10 });
  assert.equal(clock.tick(30099).phase, "answer");
  assert.deepEqual(clock.tick(30100), { phase: "question", changed: true, remaining: 20, duration: 20 });
});

test("custom durations and delayed frames preserve the complete answer reveal", () => {
  const clock = new QuizClock({ questionSeconds: 2, answerSeconds: .5, shuffle: false });
  clock.start(0);
  assert.equal(clock.tick(1999).phase, "question");
  assert.equal(clock.tick(10000).remaining, .5);
  assert.equal(clock.tick(10499).phase, "answer");
  assert.equal(clock.tick(10500).phase, "question");
});

test("pausing is idempotent and preserves remaining time in both phases", () => {
  const clock = new QuizClock(config);
  clock.start(0);
  clock.pause(10000);
  clock.pause(15000);
  assert.equal(clock.tick(100000).remaining, 10);
  clock.resume(100000);
  clock.resume(110000);
  assert.equal(clock.tick(109999).phase, "question");
  assert.equal(clock.tick(110000).phase, "answer");
  clock.pause(111000);
  assert.equal(clock.tick(200000).remaining, 9);
  clock.resume(200000);
  assert.equal(clock.tick(208999).phase, "answer");
  assert.equal(clock.tick(209000).phase, "question");
});

test("original QR links are valid HTTPS URLs, associated by source, and optional", async () => {
  const links = validateQRLinks(await readJSON("qr-links.json"));
  for (const source of Object.keys(links)) assert.ok(questions.some(q => q.source === source), source);
  assert.equal(Object.keys(links).length, 55);
  assert.equal(links["slides/ugs.html"], undefined);
  assert.equal(links["slides/qntm.html"], "https://www.e3dc.com/wp-data/uploads/2026/05/E3DC_Technikbroschuere-qntm.pdf");
  assert.throws(() => validateQRLinks({ "slides/test.html": "javascript:alert(1)" }), /HTTPS/);
  assert.throws(() => validateQRLinks({ "slides/test.html": "not a URL" }), /invalid URL/);
  assert.throws(() => validateQRLinks({ "slides/test.html": "https://user:password@example.com/" }), /credentials/);
  assert.throws(() => validateQRLinks([]), /object/);
});

test("answer shuffling keeps both translations and the correct answer aligned", () => {
  for (const random of [() => 0, () => .5, () => .999]) {
    for (const question of questions) {
      const result = prepareQuestion(question, random);
      assert.equal(result.de.answers[result.correct], question.de.answers[question.correct]);
      assert.equal(result.en.answers[result.correct], question.en.answers[question.correct]);
      result.de.answers.forEach((answer, index) => {
        assert.equal(result.en.answers[index], question.en.answers[question.de.answers.indexOf(answer)]);
      });
      assert.notEqual(result.de.answers, question.de.answers);
    }
  }
  const items = [1, 2, 3, 4];
  assert.deepEqual(shuffled(items, () => 0), [2, 3, 4, 1]);
  assert.deepEqual(items, [1, 2, 3, 4]);
});

test("malformed timing and content produce explicit errors", () => {
  for (const value of [0, -1, "25", null, Infinity, 3601]) {
    assert.throws(() => validateConfig({ ...config, questionSeconds: value }), /questionSeconds/);
    assert.throws(() => validateConfig({ ...config, answerSeconds: value }), /answerSeconds/);
  }
  assert.throws(() => validateConfig({ ...config, shuffle: "yes" }), /shuffle/);
  assert.throws(() => validateQuestions([]), /No questions/);
  assert.throws(() => validateQuestions([questions[0], questions[0]]), /duplicate/);
  for (const correct of [-1, 4, .5, "0"]) {
    assert.throws(() => validateQuestions([{ ...questions[0], correct }]), /correct/);
  }
  assert.throws(() => validateQuestions([{ ...questions[0], en: undefined }]), /en requires/);
  assert.throws(() => validateQuestions([{ ...questions[0], image: "https://example.com/image.png" }]), /local asset/);
  assert.throws(() => validateQuestions([{ ...questions[0], de: { ...questions[0].de, answers: ["a", "a", "b", "c"] } }]), /four distinct/);
});
