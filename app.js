import { QuizClock, validateConfig, validateQuestions, shuffled, prepareQuestion, validateQRLinks } from "./quiz.js";

const $ = id => document.getElementById(id);
const quiz = $("quiz");
let clock;
let questions;
let queue;
let cursor = 0;
let current;
let manuallyPaused = false;
let frame;
let displayedSeconds;
let qrLinks;

async function readJSON(path) {
  const response = await fetch(path, { cache: "no-cache" });
  if (!response.ok) throw new Error(`${path}: HTTP ${response.status}`);
  return response.json();
}

function fail(error) {
  cancelAnimationFrame(frame);
  console.error("KitchenQuiz:", error);
  $("loading").hidden = true;
  quiz.hidden = true;
  $("error").hidden = false;
  $("error-detail").textContent = error.message;
  $("stage").setAttribute("aria-busy", "false");
}

function preloadImage(path) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error(`Bild / Image could not be loaded: ${path}`));
    image.src = path;
  });
}

function showQuestion() {
  current = clock.config.shuffle ? prepareQuestion(queue[cursor]) : queue[cursor];
  quiz.classList.remove("revealed", "entering");
  $("qr-panel").hidden = true;
  $("qr-code").replaceChildren();
  $("qr-link").removeAttribute("href");
  $("question-de").textContent = current.de.question;
  $("question-en").textContent = current.en.question;
  $("topic").textContent = `${current.de.topic} / ${current.en.topic}`;
  $("picture").hidden = !current.image;
  if (current.image) {
    $("question-image").src = current.image;
    $("question-image").alt = `${current.imageAlt.de} / ${current.imageAlt.en}`;
    $("image-caption").textContent = current.imageAlt.de;
  } else {
    $("question-image").removeAttribute("src");
  }
  $("answers").replaceChildren(...current.de.answers.map((answer, index) => {
    const item = document.createElement("li");
    item.className = "answer";
    item.style.setProperty("--order", index);
    const inner = document.createElement("div");
    inner.className = "answer-inner";
    const letter = document.createElement("span");
    letter.className = "letter";
    letter.textContent = "ABCD"[index] + ":";
    const copy = document.createElement("div");
    const de = document.createElement("span");
    de.className = "answer-de";
    de.textContent = answer;
    const en = document.createElement("span");
    en.className = "answer-en";
    en.lang = "en";
    en.textContent = current.en.answers[index];
    copy.append(de, en);
    inner.append(letter, copy);
    item.append(inner);
    return item;
  }));
  $("phase-label").textContent = "Welche Antwort ist richtig?";
  $("phase-en").textContent = "Which answer is correct?";
  $("announcement").textContent = "";
  void quiz.offsetWidth;
  quiz.classList.add("entering");
}

function reveal() {
  quiz.classList.add("revealed");
  $("answers").children[current.correct].classList.add("correct");
  const letter = "ABCD"[current.correct];
  $("phase-label").textContent = `Richtig ist ${letter} — ${current.de.answers[current.correct]}`;
  $("phase-en").textContent = `Correct: ${letter} — ${current.en.answers[current.correct]}`;
  $("announcement").textContent = `${$("phase-label").textContent}. ${$("phase-en").textContent}`;
  const destination = qrLinks[current.source];
  if (destination) {
    $("qr-link").href = destination;
    new window.QRCode($("qr-code"), {
      text: destination, width: 512, height: 512,
      colorDark: "#000000", colorLight: "#ffffff",
      correctLevel: window.QRCode.CorrectLevel.M,
    });
    $("picture").hidden = true;
    $("qr-panel").hidden = false;
  }
}

function animate(now) {
  const state = clock.tick(now);
  if (state.changed) {
    if (state.phase === "answer") reveal();
    else {
      cursor++;
      if (cursor === queue.length) {
        cursor = 0;
        queue = clock.config.shuffle ? shuffled(questions) : [...questions];
      }
      showQuestion();
    }
  }
  const seconds = Math.ceil(state.remaining);
  if (displayedSeconds !== seconds || state.changed) {
    $("seconds").textContent = seconds;
    const track = document.querySelector(".timer-track");
    track.setAttribute("aria-valuemax", state.duration);
    track.setAttribute("aria-valuenow", Math.min(state.duration, state.remaining).toFixed(2));
    displayedSeconds = seconds;
  }
  $("timer-fill").style.transform = `scaleX(${state.remaining / state.duration})`;
  frame = requestAnimationFrame(animate);
}

function updatePause() {
  if (!clock) return;
  if (manuallyPaused || document.hidden) clock.pause(performance.now());
  else clock.resume(performance.now());
  $("announcement").textContent = manuallyPaused ? "Pausiert / Paused" : "";
}

document.addEventListener("visibilitychange", updatePause);
async function toggleFullscreen() {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else if (document.documentElement.requestFullscreen) await document.documentElement.requestFullscreen();
    else throw new Error("Vollbild nicht unterstützt / Fullscreen is not supported by this browser.");
  } catch (error) {
    console.error("Fullscreen:", error);
    $("announcement").textContent = error.message;
  }
}
document.addEventListener("keydown", event => {
  if (event.target instanceof HTMLButtonElement || event.repeat) return;
  if (event.code === "Space" && clock) {
    event.preventDefault();
    manuallyPaused = !manuallyPaused;
    updatePause();
  }
  if (event.key.toLowerCase() === "f") toggleFullscreen();
});

async function start() {
  const [config, manifest, links] = await Promise.all([readJSON("config.json"), readJSON("questions/index.json"), readJSON("qr-links.json")]);
  validateConfig(config);
  qrLinks = validateQRLinks(links);
  if (typeof window.QRCode !== "function") throw new Error("QR encoder could not be loaded: assets/qrcode.min.js");
  if (!Array.isArray(manifest.files) || !manifest.files.length ||
      !manifest.files.every(file => /^[\w-]+\.json$/.test(file)) ||
      new Set(manifest.files).size !== manifest.files.length) throw new Error("questions/index.json: invalid or duplicate file list.");
  const topics = await Promise.all(manifest.files.map(file => readJSON(`questions/${file}`)));
  if (!topics.every(Array.isArray)) throw new Error("Each topic file must contain an array of questions.");
  questions = validateQuestions(topics.flat());
  await Promise.all([...new Set(questions.filter(q => q.image).map(q => q.image))].map(preloadImage));
  clock = new QuizClock(config);
  queue = config.shuffle ? shuffled(questions) : [...questions];
  showQuestion();
  $("seconds").textContent = config.questionSeconds;
  $("loading").hidden = true;
  quiz.hidden = false;
  $("stage").setAttribute("aria-busy", "false");
  clock.start(performance.now());
  updatePause();
  frame = requestAnimationFrame(animate);
}
start().catch(fail);
