export function validateConfig(config) {
  for (const key of ["questionSeconds", "answerSeconds"]) {
    if (!Number.isFinite(config[key]) || config[key] <= 0 || config[key] > 3600) {
      throw new Error(`config.json: ${key} must be a number greater than 0 and at most 3600.`);
    }

  }
  if (typeof config.shuffle !== "boolean") throw new Error("config.json: shuffle must be true or false.");
  return config;
}

export function validateQRLinks(links) {
  if (!links || typeof links !== "object" || Array.isArray(links)) throw new Error("qr-links.json: expected a source-to-URL object.");
  for (const [source, destination] of Object.entries(links)) {
    if (!/^slides\/[\w-]+\.html$/.test(source) || typeof destination !== "string") {
      throw new Error(`qr-links.json: invalid source or URL for ${source}.`);
    }
    let url;
    try { url = new URL(destination); }
    catch { throw new Error(`qr-links.json: invalid URL for ${source}.`); }
    if (url.protocol !== "https:" || url.username || url.password) {
      throw new Error(`qr-links.json: ${source} requires an HTTPS URL without credentials.`);
    }
  }
  return links;
}

export function validateQuestions(questions) {
  if (!Array.isArray(questions) || !questions.length) throw new Error("No questions found.");
  const ids = new Set();
  const nonempty = value => typeof value === "string" && value.trim().length > 0;
  for (const question of questions) {
    if (!nonempty(question.id) || ids.has(question.id)) throw new Error(`Missing or duplicate question ID: ${question.id}`);
    ids.add(question.id);
    if (!nonempty(question.source)) throw new Error(`${question.id}: source is required.`);
    for (const lang of ["de", "en"]) {
      const copy = question[lang];
      if (!copy || !nonempty(copy.topic) || !nonempty(copy.question) ||
          !Array.isArray(copy.answers) || copy.answers.length !== 4 || !copy.answers.every(nonempty) ||
          new Set(copy.answers).size !== 4) {
        throw new Error(`${question.id}: ${lang} requires a topic, question and four distinct answers.`);
      }
    }
    if (!Number.isInteger(question.correct) || question.correct < 0 || question.correct > 3) {
      throw new Error(`${question.id}: correct must be an answer index from 0 to 3.`);
    }
    if (question.difficulty !== undefined && !["easy", "medium", "hard"].includes(question.difficulty)) {
      throw new Error(`${question.id}: difficulty must be easy, medium or hard.`);
    }
    if (question.image && (!/^assets\/[\w.-]+\.(png|jpg|jpeg|webp)$/i.test(question.image) ||
        !nonempty(question.imageAlt?.de) || !nonempty(question.imageAlt?.en))) {
      throw new Error(`${question.id}: image must be a local asset with German and English alt text.`);
    }
  }
  return questions;
}

export function shuffled(items, random = Math.random) {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

export function prepareQuestion(question, random = Math.random) {
  const order = shuffled([0, 1, 2, 3], random);
  return {
    ...question,
    correct: order.indexOf(question.correct),
    de: { ...question.de, answers: order.map(i => question.de.answers[i]) },
    en: { ...question.en, answers: order.map(i => question.en.answers[i]) },
  };
}

export class QuizClock {
  constructor(config) {
    this.config = validateConfig(config);
    this.phase = "question";
    this.pausedAt = null;
  }
  start(now) {
    this.phase = "question";
    this.deadline = now + this.config.questionSeconds * 1000;
    this.pausedAt = null;
  }
  pause(now) {
    if (this.pausedAt === null) this.pausedAt = now;
  }
  resume(now) {
    if (this.pausedAt !== null) {
      this.deadline += now - this.pausedAt;
      this.pausedAt = null;
    }
  }
  tick(now) {
    const time = this.pausedAt ?? now;
    let changed = false;
    if (this.pausedAt === null && time >= this.deadline) {
      this.phase = this.phase === "question" ? "answer" : "question";
      // A delayed TV frame must not skip the answer reveal.
      this.deadline = time + (this.phase === "question" ? this.config.questionSeconds : this.config.answerSeconds) * 1000;
      changed = true;
    }
    const duration = this.phase === "question" ? this.config.questionSeconds : this.config.answerSeconds;
    const remaining = Math.max(0, (this.deadline - time) / 1000);
    return { phase: this.phase, changed, remaining, duration };
  }
}
