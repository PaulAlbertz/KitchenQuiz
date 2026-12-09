// Run through npm exec so browser tooling stays outside the static site.
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const bin = process.env.PATH.split(path.delimiter).find(p => p.includes("_npx") && p.endsWith(".bin"));
if (!bin) throw new Error("Run with: npm exec --yes --package=playwright --package=jsqr --package=pngjs -- node tests/browser.cjs");
const { chromium } = require(path.join(bin, "..", "playwright"));
const jsQR = require(path.join(bin, "..", "jsqr"));
const { PNG } = require(path.join(bin, "..", "pngjs"));
const base = process.env.QUIZ_URL || "http://127.0.0.1:8765";
const screenshotDir = process.env.QUIZ_SCREENSHOTS;

async function decode(locator, expected) {
  const png = PNG.sync.read(await locator.screenshot());
  const result = jsQR(new Uint8ClampedArray(png.data), png.width, png.height);
  assert.equal(result?.data, expected, `QR must decode at ${png.width}x${png.height}`);
}

async function main() {
  const config = JSON.parse(await fs.readFile(path.join(__dirname, "..", "config.json"), "utf8"));
  const manifest = JSON.parse(await fs.readFile(path.join(__dirname, "..", "questions", "index.json"), "utf8"));
  const questions = (await Promise.all(manifest.files.map(file => fs.readFile(path.join(__dirname, "..", "questions", file), "utf8").then(JSON.parse)))).flat();
  const links = JSON.parse(await fs.readFile(path.join(__dirname, "..", "qr-links.json"), "utf8"));
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.route("**/config.json", route => route.fulfill({ json: { ...config, shuffle: false } }));
    await page.clock.install();
    await page.clock.pauseAt(new Date());
    await page.goto(base);
    await page.locator("#quiz").waitFor({ state: "visible" });
    assert.equal(await page.locator(".answer").count(), 4);
    assert.equal(await page.locator("#seconds").textContent(), "20");
    assert.equal(await page.locator("#qr-panel").isVisible(), false);
    assert.equal(await page.locator("#position").count(), 0);
    if (screenshotDir) {
      await fs.mkdir(screenshotDir, { recursive: true });
      await page.screenshot({ path: path.join(screenshotDir, "quiz-question.png"), animations: "disabled" });
    }
    await page.clock.runFor(19900);
    assert.equal(await page.locator("#quiz").evaluate(el => el.classList.contains("revealed")), false);
    assert.equal(await page.locator("#qr-panel").isVisible(), false);
    await page.clock.runFor(150);
    assert.equal(await page.locator(".correct").count(), 1);
    assert.equal(await page.locator("#seconds").textContent(), "10");
    assert.equal(await page.locator("#qr-panel").isVisible(), true);
    assert.equal(await page.locator("#qr-link").getAttribute("href"), links[questions[0].source]);
    await decode(page.locator("#qr-code"), links[questions[0].source]);
    if (screenshotDir) await page.screenshot({ path: path.join(screenshotDir, "quiz-reveal.png"), animations: "disabled" });
    await page.clock.runFor(9850);
    assert.equal(await page.locator("#qr-panel").isVisible(), true);
    await page.clock.runFor(150);
    assert.equal(await page.locator("#qr-panel").isVisible(), false);
    assert.equal(await page.locator("#question-de").textContent(), questions[1].de.question);
    assert.equal(await page.locator("#qr-link").getAttribute("href"), null);
    assert.equal(await page.locator("#position").count(), 0);
    assert.equal(await page.locator(".header button").count(), 0);
    assert.equal((await page.locator(".header").textContent()).trim(), "");
    assert.equal(await page.locator(".logo").getAttribute("src"), "assets/e3dc-logo.svg");
    await page.keyboard.press("Space");
    const pausedSeconds = await page.locator("#seconds").textContent();
    await page.clock.runFor(60000);
    assert.equal(await page.locator("#seconds").textContent(), pausedSeconds);
    await page.keyboard.press("Space");
    await page.clock.runFor(20050);
    assert.equal(await page.locator("#qr-panel").isVisible(), true);

    for (const viewport of [{ width: 1920, height: 1080 }, { width: 1280, height: 720 }, { width: 3840, height: 2160 }, { width: 390, height: 844 }]) {
      await page.setViewportSize(viewport);
      await page.addStyleTag({ content: "* { animation: none !important; transition: none !important; }" });
      const layoutErrors = await page.evaluate(all => {
        const failures = [];
        for (const q of all) {
          document.getElementById("question-de").textContent = q.de.question;
          document.getElementById("question-en").textContent = q.en.question;
          document.getElementById("topic").textContent = `${q.de.topic} / ${q.en.topic}`;
          document.querySelectorAll(".answer").forEach((item, i) => {
            item.querySelector(".answer-de").textContent = q.de.answers[i];
            item.querySelector(".answer-en").textContent = q.en.answers[i];
          });
          const picture = document.getElementById("picture");
          const qr = document.getElementById("qr-panel");
          qr.hidden = true;
          picture.hidden = !q.image;
          for (const selector of ["#question-de", "#question-en", ".answer-inner"]) {
            document.querySelectorAll(selector).forEach(el => {
              const rect = el.getBoundingClientRect();
              if (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1 ||
                  rect.right > innerWidth + 1) failures.push(`${q.id}: ${selector} overflows`);
              if (innerWidth > 700 && selector.startsWith("#") && rect.bottom > document.querySelector(".answers").getBoundingClientRect().top) {
                failures.push(`${q.id}: ${selector} overlaps answers`);
              }
            });
          }
          if (document.documentElement.scrollWidth > innerWidth + 1 ||
              (innerWidth > 700 && document.documentElement.scrollHeight > innerHeight + 1)) failures.push(`${q.id}: page overflows`);
        }
        return failures;
      }, questions);
      assert.deepEqual(layoutErrors, [], `${viewport.width}x${viewport.height}`);

      // Decode the real rendered TV-sized QR, including its quiet zone.
      await page.evaluate(() => {
        document.getElementById("picture").hidden = true;
        document.getElementById("qr-panel").hidden = false;
      });
      for (const url of Object.values(links)) {
        await page.evaluate(destination => {
          const el = document.getElementById("qr-code");
          el.replaceChildren();
          new window.QRCode(el, { text: destination, width: 512, height: 512, correctLevel: window.QRCode.CorrectLevel.M });
        }, url);
        await decode(page.locator("#qr-code"), url);
      }
      if (screenshotDir && viewport.width === 390) await page.screenshot({ path: path.join(screenshotDir, "quiz-mobile.png"), fullPage: true });
      console.log(`All ${questions.length} questions fit; all 55 QR destinations decode at ${viewport.width}x${viewport.height}.`);
    }
    assert.deepEqual(errors, []);
    await page.close();

    const noQR = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
    await noQR.route("**/config.json", route => route.fulfill({ json: { ...config, shuffle: false } }));
    await noQR.route("**/questions/index.json", route => route.fulfill({ json: { files: ["test.json"] } }));
    await noQR.route("**/questions/test.json", route => route.fulfill({ json: questions.filter(q => q.source === "slides/ugs.html") }));
    await noQR.clock.install();
    await noQR.clock.pauseAt(new Date());
    await noQR.goto(base);
    await noQR.locator("#quiz").waitFor({ state: "visible" });
    await noQR.clock.runFor(20050);
    assert.equal(await noQR.locator(".correct").count(), 1);
    assert.equal(await noQR.locator("#qr-panel").isVisible(), false);
    await noQR.close();

    const invalid = await browser.newPage();
    await invalid.route("**/config.json", route => route.fulfill({ json: { ...config, questionSeconds: 0 } }));
    await invalid.goto(base);
    await invalid.locator("#error").waitFor({ state: "visible" });
    assert.match(await invalid.locator("#error-detail").textContent(), /questionSeconds/);
    assert.equal(await invalid.locator("#quiz").isVisible(), false);
    await invalid.close();
    console.log("20/10 timing, reveal-only QR lifecycle, pause, absent QR, no question counter and explicit startup errors verified.");
  } finally {
    await browser.close();
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
