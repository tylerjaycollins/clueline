import { expect, test, type Browser, type Locator, type Page, type TestInfo } from "@playwright/test";

/* ------------------------------------------------------------------ helpers */

const pageErrors: string[] = [];
test.beforeEach(() => void (pageErrors.length = 0));
test.afterEach(() => expect(pageErrors, "JavaScript errors in the page").toEqual([]));

type Kind = "sun" | "tide" | "blank" | "trap";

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
    // WebKit reports a request cut off by navigating away or reloading (a link prefetch or a
    // room poll) as a page error; the app already treats a failed poll as "try again".
    if (/(_rsc=|\/api\/rooms\/).*access control checks/.test(e.message)) return;
    pageErrors.push(`${page.url()}: ${e.message}`);
  });
  return page;
}

/** Tap on touch devices, click elsewhere. */
async function press(page: Page, target: Locator) {
  // WebKit on Windows pauses scripts in background tabs; act like a player looking at their own phone.
  await page.bringToFront();
  const touch = test.info().project.use.hasTouch;
  if (touch) await target.tap();
  else await target.click();
}

/** Type into the home page; on a cold first load the page may not be listening yet, so retype until the button wakes up. */
async function fillHome(page: Page, fields: Record<string, string>, button: RegExp) {
  await page.bringToFront();
  await expect(async () => {
    // Clear first: if the page woke up after the last try, retyping the same text would not count as a change.
    for (const [label, value] of Object.entries(fields)) {
      await page.getByLabel(label).fill("");
      await page.getByLabel(label).fill(value);
    }
    await expect(page.getByRole("button", { name: button })).toBeEnabled({ timeout: 1000 });
  }).toPass({ timeout: 30_000 });
}

async function createRoom(page: Page, name: string): Promise<string> {
  await page.goto("/");
  await fillHome(page, { "Your name": name }, /Start a new room/);
  await press(page, page.getByRole("button", { name: /Start a new room/ }));
  await page.waitForURL(/\/[A-Z]{4}$/);
  const code = (await page.locator(".roomcode .code, .tv-invite strong").first().textContent())!.trim();
  expect(code).toMatch(/^[A-Z]{4}$/);
  return code;
}

async function joinFromHome(page: Page, code: string, name: string) {
  await page.goto("/");
  // lowercase on purpose: should be uppercased
  await fillHome(page, { "Your name": name, "Room code": code.toLowerCase() }, /Join the game/);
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
    await fillHome(page, { "Your name": name }, /Join the game/);
    await press(page, page.getByRole("button", { name: /Join the game/ }));
  }
  // Regression: joining by link used to bounce straight back to the join form.
  await expect(page.getByText("Pick your team")).toBeVisible();
  await page.waitForTimeout(2500);
  await expect(page.getByText(/^Join room/)).toHaveCount(0);
}

/** What each card is, read from a Clue Giver's screen (only Clue Givers see the colors). */
async function readKey(giver: Page): Promise<{ word: string; kind: Kind }[]> {
  return giver.locator(".board .card").evaluateAll((cards) =>
    cards.map((c) => {
      const m = c.className.match(/(?:key|up)-(sun|tide|blank|trap)/);
      return { word: c.querySelector(".word")!.textContent!.trim(), kind: m![1] as Kind };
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

async function giveHint(giver: Page, word: string, count: string) {
  await giver.getByLabel("Your clue (one word)").fill(word);
  await giver.getByLabel("For how many words?").selectOption(count);
  await press(giver, giver.getByRole("button", { name: /Give clue/ }));
}

/** Tap a card to open its menu (waits until this screen has caught up and the card is tappable). */
async function openCard(crew: Page, word: string) {
  const btn = crew.locator("button.card").filter({ has: crew.locator(".word", { hasText: new RegExp(`^${word}$`) }) });
  await expect(btn).toBeVisible();
  await press(crew, btn);
  await expect(crew.locator(".pick-menu")).toBeVisible();
}

async function guess(crew: Page, word: string) {
  await openCard(crew, word);
  await press(crew, crew.getByRole("menuitem", { name: `Guess ${word}` }));
}

async function vote(crew: Page, word: string) {
  await openCard(crew, word);
  await press(crew, crew.getByRole("menuitem", { name: /Vote|Take back my vote/ }));
}

async function openSettings(host: Page) {
  await press(host, host.getByRole("button", { name: "Room settings" }));
  await expect(host.getByRole("dialog")).toBeVisible();
}

async function closeSettings(host: Page) {
  await press(host, host.getByRole("button", { name: "Close settings" }));
  await expect(host.locator("dialog.sheet")).toHaveCount(0);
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

const NAME: Record<"sun" | "tide", string> = { sun: "Red", tide: "Blue" };

/* ------------------------------------------------------------------ tests */

test("a full game: room head, teams, clues, votes, guesses, win, new Clue Givers, lobby", async ({ browser }, info) => {
  const ann = await device(browser, info);
  const ben = await device(browser, info);
  const cat = await device(browser, info);
  const dan = await device(browser, info);
  const tv = await device(browser, info);
  const eve = await device(browser, info);

  // --- Join: Ann creates (and becomes room head); two join from the home page, one by link, plus a TV.
  const code = await createRoom(ann, "Ann");
  await joinFromHome(ben, code, "Ben");
  await joinFromHome(cat, code, "Cat");
  await joinFromLink(dan, code, "Dan");
  await joinFromLink(tv, code, null);
  await joinFromLink(eve, code, "Eve");

  // --- Someone typing a name that's already playing is asked for a different one.
  const copycat = await device(browser, info);
  await copycat.goto(`/${code}`);
  await fillHome(copycat, { "Your name": "ben" }, /Join the game/);
  await press(copycat, copycat.getByRole("button", { name: /Join the game/ }));
  await expect(copycat.getByText(/Someone named Ben is already playing/)).toBeVisible();
  await copycat.context().close();

  // --- Room head: crown beside Ann, settings gear only on her screen.
  await expect(ben.locator(".person", { hasText: "Ann" }).locator(".tag.gold")).toBeVisible();
  await expect(ann.getByRole("button", { name: "Room settings" })).toBeVisible();
  await expect(ben.getByRole("button", { name: "Room settings" })).toHaveCount(0);
  await expect(ben.getByText(/Ann can change these/)).toBeVisible();

  // --- The room head removes a player, with an inline confirm.
  await press(ann, ann.getByRole("button", { name: "Remove Eve" }));
  await press(ann, ann.getByRole("button", { name: /^Remove$/ }));
  await expect(eve.getByText(/no longer in this room/)).toBeVisible();
  await expect(ann.locator(".person", { hasText: "Eve" })).toHaveCount(0);
  await checkLayout(ann, "lobby");
  await shot(ann, info, "lobby (room head)");

  // --- Teams, chosen with the real buttons. Red and Blue by default.
  await expect(ann.getByText("Red needs a Clue Giver.")).toBeVisible();
  await press(ann, ann.getByRole("button", { name: "Be Red's Clue Giver" }));
  await press(ben, ben.getByRole("button", { name: "Join Red's crew" }));
  await press(cat, cat.getByRole("button", { name: "Be Blue's Clue Giver" }));
  await press(dan, dan.getByRole("button", { name: "Join Blue's crew" }));

  // --- Settings live behind the gear; the change shows on everyone's screen.
  await openSettings(ann);
  await shot(ann, info, "settings");
  await press(ann, ann.getByRole("dialog").getByText("Kids", { exact: true }));
  await expect(ann.getByRole("radio", { name: /Kids/ })).toBeChecked();
  await closeSettings(ann);
  await expect(ben.locator(".summary")).toContainText("Kids");

  const start = ann.getByRole("button", { name: /Start the game/ });
  await expect(start).toBeEnabled();
  await press(ann, start);

  const everyone = [ann, ben, cat, dan, tv];
  for (const p of everyone) await expect(p.locator(".board .card")).toHaveCount(25);

  // --- Secrecy: only Clue Givers see colors on face-down cards.
  for (const p of [ben, dan, tv]) await expect(p.locator('.board .card[class*="key-"]')).toHaveCount(0);
  for (const p of [ann, cat]) await expect(p.locator('.board .card[class*="key-"]')).toHaveCount(25);

  for (const [p, label] of [
    [ann, "Clue Giver board"],
    [ben, "crew board"],
    [tv, "tv board"],
  ] as const) {
    await checkLayout(p, label);
  }
  await shot(ann, info, "Clue Giver board");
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

  // --- A clue that's a board word is refused, with the reason beside the form.
  await giveHint(P[team].cap, ofKind(team)[0], "1");
  await expect(P[team].cap.getByText(/is too close to/)).toBeVisible();

  // --- Real clue; everyone sees it.
  await giveHint(P[team].cap, "QUIRKY", "2");
  for (const p of everyone) await expect(p.locator(".hint-bar .word")).toHaveText("QUIRKY");

  // --- Voting: tap a word, Vote. Everyone sees the voter's initials; taking it back clears them.
  const maybe = ofKind("blank")[1];
  await vote(P[team].crew, maybe);
  for (const p of everyone) await expect(card(p, maybe).locator(".av")).toHaveCount(1);
  await expect(card(tv, maybe)).not.toHaveClass(/ up/);
  await checkLayout(P[team].crew, "crew voting");
  await openCard(P[team].crew, maybe);
  await shot(P[team].crew, info, "vote or guess menu");
  await press(P[team].crew, P[team].crew.getByRole("menuitem", { name: "Take back my vote" }));
  await expect(card(tv, maybe).locator(".av")).toHaveCount(0);

  // --- Right guess: card flips on every screen, turn stays.
  const right = ofKind(team)[0];
  await guess(P[team].crew, right);
  for (const p of everyone) await expect(card(p, right)).toHaveClass(new RegExp(`up-${team}`));
  await expect(ann.locator(".turn-banner")).toHaveClass(new RegExp(team));

  // --- A blank ends the turn.
  await guess(P[team].crew, ofKind("blank")[0]);
  for (const p of everyone) await expect(p.locator(".turn-banner")).toHaveClass(new RegExp(other));

  // --- The room head switches to packed rows mid-game; every screen follows and still fits.
  await openSettings(ann);
  await press(ann, ann.getByRole("button", { name: "Packed rows" }));
  await closeSettings(ann);
  for (const p of everyone) await expect(p.locator(".board.flow")).toHaveCount(1);
  await checkLayout(ben, "packed rows");
  await checkLayout(tv, "packed rows tv");
  await shot(ben, info, "packed rows");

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
  for (const p of everyone) await expect(p.locator(".winner h2")).toContainText(`${NAME[other]} wins!`);
  // Once it's over, everyone sees the full key.
  await expect(ben.locator('.board .card[class*="key-"]')).not.toHaveCount(0);
  await checkLayout(ben, "game over");
  await shot(ben, info, "game over");

  // --- New Clue Givers: both seats empty, everyone back in the lobby, teams kept.
  await press(ben, ben.getByRole("button", { name: /Play again with new Clue Givers/ }));
  for (const p of everyone) await expect(p.getByText("Pick your team")).toBeVisible();
  await expect(ann.getByText("Red needs a Clue Giver.")).toBeVisible();
  await expect(ann.getByText("Blue needs a Clue Giver.")).toBeVisible();
  await expect(ann.locator(".team-card.sun")).toContainText("Ben");
  await press(ben, ben.getByRole("button", { name: "Be Red's Clue Giver" }));
  await press(dan, dan.getByRole("button", { name: "Be Blue's Clue Giver" }));
  await press(ann, ann.getByRole("button", { name: /Start the game/ }));
  await expect(ben.locator('.board .card[class*="key-"]')).toHaveCount(25);
  await expect(dan.locator('.board .card[class*="key-"]')).toHaveCount(25);
  await expect(ann.locator('.board .card[class*="key-"]')).toHaveCount(0);

  // --- Sun & Tide colors are still available.
  await openSettings(ann);
  await press(ann, ann.getByRole("button", { name: /Sun & Tide/ }));
  await closeSettings(ann);
  await expect(tv.locator(".chip.sun")).toContainText("Sun");

  // --- End the game for everyone (inline confirm), back to the lobby.
  if (!(await cat.locator(".side").isVisible())) await press(cat, cat.getByRole("button", { name: /Players and game log/ }));
  await press(cat, cat.getByRole("button", { name: /End this game for everyone/ }));
  await press(cat, cat.getByRole("button", { name: /Yes, end the game/ }));
  for (const p of everyone) await expect(p.getByText("Pick your team")).toBeVisible();
  await expect(ann.getByText(/Games won this session/)).toBeVisible();
});

test("custom words, private notes and helpful errors", async ({ browser }, info) => {
  const page = await device(browser, info);

  // Wrong code on the home page.
  await page.goto("/");
  await fillHome(page, { "Your name": "Zed", "Room code": "QQQQ" }, /Join the game/);
  await press(page, page.getByRole("button", { name: /Join the game/ }));
  await expect(page.getByText(/closed/)).toBeVisible();

  // A room link that doesn't exist.
  await page.goto("/QQQQ");
  await expect(page.getByText(/isn.t open/)).toBeVisible();
  await checkLayout(page, "missing room");

  // Custom words: too few blocks the start; 25+ is accepted and saved.
  await createRoom(page, "Zed");
  await openSettings(page);
  await press(page, page.getByText("Our own words"));
  const box = page.getByPlaceholder(/One word per line/);
  await box.fill("PANCAKE, CAMP, PASTOR");
  await expect(page.getByText(/22 more needed/)).toBeVisible();
  await press(page, page.getByRole("button", { name: /Save these words/ }));
  await closeSettings(page);
  await expect(page.getByText(/needs at least 25 words \(it has 3\)/)).toBeVisible();
  await openSettings(page);
  const words = Array.from({ length: 26 }, (_, i) => `WORD${String.fromCharCode(65 + i)}`);
  await page.getByPlaceholder(/One word per line/).fill(words.join("\n"));
  await press(page, page.getByRole("button", { name: /Save these words/ }));
  await closeSettings(page);
  await expect(page.getByText(/needs at least 25 words/)).toHaveCount(0);
  await checkLayout(page, "custom words");

  // Private notes stay on this device after a reload.
  await press(page, page.getByRole("button", { name: "Open my notes" }));
  await page.getByPlaceholder(/Only you can see these/).fill("Zed's clues are sneaky");
  await shot(page, info, "notes");
  await page.reload();
  await press(page, page.getByRole("button", { name: "Open my notes" }));
  await expect(page.getByPlaceholder(/Only you can see these/)).toHaveValue("Zed's clues are sneaky");
});

test("timer only alerts, and a dropped player gets their seat back by name", async ({ browser }, info) => {
  test.slow(); // waits out a real 60-second timer
  const [a, b, c, d] = await Promise.all([1, 2, 3, 4].map(() => device(browser, info)));
  const code = await createRoom(a, "Ann");
  await joinFromHome(b, code, "Ben");
  await joinFromHome(c, code, "Cat");
  await joinFromHome(d, code, "Dan");
  await press(a, a.getByRole("button", { name: /Shuffle teams/ }));
  await press(a, a.getByRole("button", { name: /Start the game/ }));
  await expect(d.locator(".board .card")).toHaveCount(25);
  const danKeyCards = await d.locator('.board .card[class*="key-"]').count();

  // Turned on mid-game from the gear.
  await openSettings(a);
  await a.locator("#set-timer").selectOption("60");
  await closeSettings(a);
  await expect(b.locator(".timer")).toBeVisible();
  const first = await currentTurn(a);

  // Dan's phone dies.
  await d.context().close();

  // Time runs out: an alert, but the turn does not pass.
  await expect(b.locator(".timer.up")).toContainText("Time's up", { timeout: 75_000 });
  await shot(b, info, "time's up");
  await expect(a.locator(".turn-banner")).toHaveClass(new RegExp(first));
  await expect(c.locator(".log")).not.toContainText("ran out of time");

  // Dan shows as offline, then rejoins by typing the same name and gets the same seat.
  await expect(a.locator(".person", { hasText: "Dan" }).locator(".offline")).toHaveCount(1, { timeout: 20_000 });
  const d2 = await device(browser, info);
  await d2.goto(`/${code}`);
  await fillHome(d2, { "Your name": "dan" }, /Join the game/);
  await press(d2, d2.getByRole("button", { name: /Join the game/ }));
  await expect(d2.locator(".board .card")).toHaveCount(25);
  await expect(d2.locator('.board .card[class*="key-"]')).toHaveCount(danKeyCards);
  await expect(a.locator(".person", { hasText: "Dan" })).toHaveCount(1);
  await expect(a.locator(".person", { hasText: "Dan" }).locator(".offline")).toHaveCount(0, { timeout: 20_000 });
});
