import { expect, test, type Browser, type Locator, type Page, type TestInfo } from "@playwright/test";

/* ------------------------------------------------------------------ helpers */

const pageErrors: string[] = [];
test.beforeEach(() => void (pageErrors.length = 0));
test.afterEach(() => expect(pageErrors, "JavaScript errors in the page").toEqual([]));

type Kind = "sun" | "tide" | "blank" | "trap";
type Player = { name: string; page: Page };

/** A new player on the same kind of device this project is testing. */
async function device(browser: Browser, info: TestInfo): Promise<Page> {
  const u = info.project.use;
  const ctx = await browser.newContext({
    viewport: u.viewport,
    userAgent: u.userAgent,
    deviceScaleFactor: u.deviceScaleFactor,
    isMobile: u.isMobile,
    hasTouch: u.hasTouch,
    baseURL: u.baseURL ?? info.config.projects[0].use.baseURL,
  });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => {
    // WebKit reports a Next.js link prefetch that was cut off by navigating away; harmless.
    if (/_rsc=.*access control checks/.test(e.message)) return;
    pageErrors.push(`${page.url()}: ${e.message}`);
  });
  return page;
}

/** Tap on touch devices, click elsewhere. */
async function press(page: Page, target: Locator) {
  const touch = test.info().project.use.hasTouch;
  if (touch) await target.tap();
  else await target.click();
}

async function createRoom(page: Page, name: string): Promise<string> {
  await page.goto("/");
  await page.getByLabel("Your name").fill(name);
  await press(page, page.getByRole("button", { name: /Start a new room/ }));
  await page.waitForURL(/\/[A-Z]{4}$/);
  const code = (await page.locator(".roomcode .code, .tv-invite strong").first().textContent())!.trim();
  expect(code).toMatch(/^[A-Z]{4}$/);
  return code;
}

async function joinFromHome(page: Page, code: string, name: string) {
  await page.goto("/");
  await page.getByLabel("Your name").fill(name);
  await page.getByLabel("Room code").fill(code.toLowerCase()); // lowercase on purpose: should be uppercased
  await press(page, page.getByRole("button", { name: /Join the game/ }));
  await page.waitForURL(new RegExp(`/${code}$`));
  await expect(page.getByText("Pick your team")).toBeVisible();
}

async function joinFromLink(page: Page, code: string, name: string | null) {
  await page.goto(`/${code}`);
  if (name === null) {
    await press(page, page.getByText("This device is the TV screen"));
    await press(page, page.getByRole("button", { name: /Show the board here/ }));
  } else {
    await page.getByLabel("Your name").fill(name);
    await press(page, page.getByRole("button", { name: /Join the game/ }));
  }
  // Regression: joining by link used to bounce straight back to the join form.
  await expect(page.getByText("Pick your team")).toBeVisible();
  await page.waitForTimeout(2500);
  await expect(page.getByText(/^Join room/)).toHaveCount(0);
}

/** What each card is, read from a captain's screen (only captains see the colors). */
async function readKey(captain: Page): Promise<{ word: string; kind: Kind; up: boolean }[]> {
  return captain.locator(".board .card").evaluateAll((cards) =>
    cards.map((c) => {
      const cls = c.className;
      const m = cls.match(/(?:key|up)-(sun|tide|blank|trap)/);
      return { word: c.querySelector(".word")!.textContent!.trim(), kind: m![1] as Kind, up: / up /.test(` ${cls} `) };
    }),
  );
}

function card(page: Page, word: string) {
  return page.locator(".board .card").filter({ has: page.locator(".word", { hasText: new RegExp(`^${word}$`) }) });
}

async function currentTurn(page: Page): Promise<"sun" | "tide"> {
  const cls = (await page.locator(".turn-banner").getAttribute("class"))!;
  return cls.includes("sun") ? "sun" : "tide";
}

async function giveHint(captain: Page, word: string, count: string) {
  await captain.getByLabel("Your hint (one word)").fill(word);
  await captain.getByLabel("For how many words?").selectOption(count);
  await press(captain, captain.getByRole("button", { name: /Give hint/ }));
}

async function guess(crew: Page, word: string) {
  // Wait until this screen has caught up and the card is tappable.
  await expect(crew.locator("button.card").filter({ has: crew.locator(".word", { hasText: new RegExp(`^${word}$`) }) })).toBeVisible();
  await press(crew, card(crew, word));
  await expect(crew.getByText(`Guess ${word}?`)).toBeVisible();
  await press(crew, crew.getByRole("button", { name: `Yes, guess ${word}` }));
}

/** Layout checks that matter on small screens. */
async function checkLayout(page: Page, label: string) {
  const r = await page.evaluate(() => {
    const vw = window.innerWidth;
    const cards = [...document.querySelectorAll<HTMLElement>(".board .card")].map((c) => c.getBoundingClientRect());
    const buttons = [...document.querySelectorAll<HTMLElement>("button.btn")]
      .filter((b) => b.offsetParent !== null)
      .map((b) => ({ text: b.textContent?.trim(), h: b.getBoundingClientRect().height, w: b.getBoundingClientRect().width }));
    // A word that overflows its card would be cut off or spill over neighbours.
    const clipped = [...document.querySelectorAll<HTMLElement>(".board .card .word")]
      .filter((w) => w.getBoundingClientRect().width > (w.parentElement as HTMLElement).clientWidth + 1)
      .map((w) => w.textContent);
    return {
      sideScroll: document.documentElement.scrollWidth > vw + 1,
      cardsOffScreen: cards.filter((c) => c.left < -1 || c.right > vw + 1).length,
      smallestCard: cards.length ? Math.min(...cards.map((c) => Math.min(c.width, c.height))) : null,
      tinyButtons: buttons.filter((b) => b.h < 30 || b.w < 30),
      clipped,
    };
  });
  expect(r.sideScroll, `${label}: page scrolls sideways`).toBe(false);
  expect(r.cardsOffScreen, `${label}: cards off screen`).toBe(0);
  if (r.smallestCard !== null) expect(r.smallestCard, `${label}: cards too small to tap`).toBeGreaterThanOrEqual(36);
  expect(r.tinyButtons, `${label}: buttons too small to tap`).toEqual([]);
  expect(r.clipped, `${label}: words cut off`).toEqual([]);
}

async function shot(page: Page, info: TestInfo, name: string) {
  await info.attach(name, { body: await page.screenshot({ fullPage: true }), contentType: "image/png" });
}

/* ------------------------------------------------------------------ tests */

test("a full game: join, teams, hints, guesses, win, rematch, back to lobby", async ({ browser }, info) => {
  const ann = await device(browser, info);
  const ben = await device(browser, info);
  const cat = await device(browser, info);
  const dan = await device(browser, info);
  const tv = await device(browser, info);

  // --- Join: host creates; two join from the home page, one by link, plus a TV by link.
  const code = await createRoom(ann, "Ann");
  await joinFromHome(ben, code, "Ben");
  await joinFromHome(cat, code, "Cat");
  await joinFromLink(dan, code, "Dan");
  await joinFromLink(tv, code, null);
  await checkLayout(ann, "lobby");
  await shot(ann, info, "lobby");

  // --- Teams, chosen with the real buttons.
  await expect(ann.getByText("Sun needs a captain.")).toBeVisible();
  await press(ann, ann.getByRole("button", { name: "Be Sun's captain" }));
  await press(ben, ben.getByRole("button", { name: "Join Sun's crew" }));
  await press(cat, cat.getByRole("button", { name: "Be Tide's captain" }));
  await press(dan, dan.getByRole("button", { name: "Join Tide's crew" }));

  // --- Settings sync between screens: Cat picks Kids words; Ann sees it.
  await press(cat, cat.getByText("Kids", { exact: true }));
  await expect(ann.getByRole("radio", { name: /Kids/ })).toBeChecked();

  const start = ann.getByRole("button", { name: /Start the game/ });
  await expect(start).toBeEnabled();
  await press(ann, start);

  const everyone = [ann, ben, cat, dan, tv];
  for (const p of everyone) await expect(p.locator(".board .card")).toHaveCount(25);

  // --- Secrecy: only captains see colors on face-down cards.
  for (const p of [ben, dan, tv]) await expect(p.locator('.board .card[class*="key-"]')).toHaveCount(0);
  for (const p of [ann, cat]) await expect(p.locator('.board .card[class*="key-"]')).toHaveCount(25);

  for (const [p, label] of [
    [ann, "captain board"],
    [ben, "crew board"],
    [tv, "tv board"],
  ] as const) {
    await checkLayout(p, label);
  }
  await shot(ann, info, "captain board");
  await shot(ben, info, "crew board");
  await shot(tv, info, "tv board");

  const team = await currentTurn(ann);
  const other = team === "sun" ? "tide" : "sun";
  const P: Record<"sun" | "tide", { cap: Page; crew: Page }> = {
    sun: { cap: ann, crew: ben },
    tide: { cap: cat, crew: dan },
  };
  const key = await readKey(ann);
  const ofKind = (k: Kind) => key.filter((c) => c.kind === k).map((c) => c.word);

  // --- A hint that's a board word is refused, with the reason beside the form.
  const boardWord = ofKind(team)[0];
  await giveHint(P[team].cap, boardWord, "1");
  await expect(P[team].cap.getByText(/is too close to/)).toBeVisible();

  // --- Real hint; everyone sees it.
  await giveHint(P[team].cap, "QUIRKY", "2");
  for (const p of everyone) await expect(p.locator(".hint-bar .word")).toHaveText("QUIRKY");
  await checkLayout(P[team].crew, "crew guessing");
  await shot(P[team].crew, info, "crew guessing");

  // --- Right guess: card flips on every screen, turn stays.
  const right = ofKind(team)[0];
  await guess(P[team].crew, right);
  for (const p of everyone) await expect(card(p, right)).toHaveClass(new RegExp(`up-${team}`));
  await expect(ann.locator(".turn-banner")).toHaveClass(new RegExp(team));

  // --- Changing your mind before confirming doesn't guess anything.
  const maybe = ofKind("blank")[1];
  await press(P[team].crew, card(P[team].crew, maybe));
  await press(P[team].crew, P[team].crew.getByRole("button", { name: /Pick a different word/ }));
  await expect(card(ann, maybe)).not.toHaveClass(/ up/);

  // --- A blank ends the turn.
  await guess(P[team].crew, ofKind("blank")[0]);
  for (const p of everyone) await expect(p.locator(".turn-banner")).toHaveClass(new RegExp(other));

  // --- Other team: guess one, then end the turn on purpose.
  await giveHint(P[other].cap, "ZEPHYR", "3");
  await guess(P[other].crew, ofKind(other)[0]);
  await expect(card(tv, ofKind(other)[0])).toHaveClass(new RegExp(`up-${other}`));
  await press(P[other].crew, P[other].crew.getByRole("button", { name: /done guessing/ }));
  for (const p of everyone) await expect(p.locator(".turn-banner")).toHaveClass(new RegExp(team));

  // --- The log recorded it all.
  await expect(tv.locator(".log")).toContainText("QUIRKY");
  await expect(tv.locator(".log")).toContainText(`picked ${right}`);

  // --- Refresh keeps your seat.
  await dan.reload();
  await expect(dan.locator(".board .card")).toHaveCount(25);
  await expect(dan.locator(".you")).toHaveCount(1);

  // --- The trap loses the game for the team that picks it.
  await giveHint(P[team].cap, "WHIMSY", "unlimited");
  await guess(P[team].crew, ofKind("trap")[0]);
  for (const p of everyone) await expect(p.locator(".winner h2")).toContainText(`${other === "sun" ? "Sun" : "Tide"} wins!`);
  // Once it's over, everyone sees the full key.
  await expect(ben.locator('.board .card[class*="key-"]')).not.toHaveCount(0);
  await checkLayout(ben, "game over");
  await shot(ben, info, "game over");

  // --- Rematch with new captains: Ben and Dan become captains.
  await press(ben, ben.getByRole("button", { name: /Play again with new captains/ }));
  for (const p of everyone) await expect(p.locator(".winner")).toHaveCount(0);
  await expect(ben.locator('.board .card[class*="key-"]')).toHaveCount(25);
  await expect(dan.locator('.board .card[class*="key-"]')).toHaveCount(25);
  await expect(ann.locator('.board .card[class*="key-"]')).toHaveCount(0);
  await expect(cat.locator('.board .card[class*="key-"]')).toHaveCount(0);

  // --- End the game for everyone (inline confirm), back to the lobby.
  await press(cat, cat.getByRole("button", { name: /End this game for everyone/ }));
  await press(cat, cat.getByRole("button", { name: /Yes, end the game/ }));
  for (const p of everyone) await expect(p.getByText("Pick your team")).toBeVisible();
  await expect(ann.getByText(/Games won this session/)).toBeVisible();
});

test("custom words and helpful errors", async ({ browser }, info) => {
  const page = await device(browser, info);

  // Wrong code on the home page.
  await page.goto("/");
  await page.getByLabel("Your name").fill("Zed");
  await page.getByLabel("Room code").fill("QQQQ");
  await press(page, page.getByRole("button", { name: /Join the game/ }));
  await expect(page.getByText(/closed/)).toBeVisible();

  // A room link that doesn't exist.
  await page.goto("/QQQQ");
  await expect(page.getByText(/isn.t open/)).toBeVisible();
  await checkLayout(page, "missing room");

  // Custom words: too few blocks the start; 25+ is accepted and saved.
  await createRoom(page, "Zed");
  await press(page, page.getByText("Our own words"));
  const box = page.getByPlaceholder(/One word per line/);
  await box.fill("PANCAKE, CAMP, PASTOR");
  await expect(page.getByText(/22 more needed/)).toBeVisible();
  await press(page, page.getByRole("button", { name: /Save these words/ }));
  await expect(page.getByText(/needs at least 25 words \(it has 3\)/)).toBeVisible();
  const words = Array.from({ length: 26 }, (_, i) => `WORD${String.fromCharCode(65 + i)}`);
  await box.fill(words.join("\n"));
  await press(page, page.getByRole("button", { name: /Save these words/ }));
  await expect(page.getByText(/needs at least 25 words/)).toHaveCount(0);
  await checkLayout(page, "custom words");
});

test("turn timer passes the turn when time runs out", async ({ browser }, info) => {
  test.slow(); // waits out a real 60-second timer
  const [a, b, c, d] = await Promise.all([1, 2, 3, 4].map(() => device(browser, info)));
  const code = await createRoom(a, "Ann");
  await joinFromHome(b, code, "Ben");
  await joinFromHome(c, code, "Cat");
  await joinFromHome(d, code, "Dan");
  await press(a, a.getByRole("button", { name: /Shuffle teams/ }));
  await a.getByRole("combobox").last().selectOption("60");
  await expect(d.getByRole("combobox").last()).toHaveValue("60");
  await press(a, a.getByRole("button", { name: /Start the game/ }));
  await expect(a.locator(".timer")).toBeVisible();
  const first = await currentTurn(a);
  await expect(b.locator(".turn-banner")).toHaveClass(new RegExp(first === "sun" ? "tide" : "sun"), { timeout: 75_000 });
  await expect(c.locator(".log")).toContainText("ran out of time");
});
