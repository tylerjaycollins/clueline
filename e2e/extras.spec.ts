import { expect, test, type Browser, type Locator, type Page, type TestInfo } from "@playwright/test";

/* Co-heads, undo, picking your own room code, and one device playing several roles. */

const pageErrors: string[] = [];
test.beforeEach(() => void (pageErrors.length = 0));
test.afterEach(() => expect(pageErrors, "JavaScript errors in the page").toEqual([]));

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
    if (/(_rsc=|\/api\/rooms\/).*access control checks/.test(e.message)) return;
    pageErrors.push(`${page.url()}: ${e.message}`);
  });
  return page;
}

async function press(page: Page, target: Locator) {
  await page.bringToFront();
  if (test.info().project.use.hasTouch) await target.tap();
  else await target.click();
}

/** Type until the page is listening (a cold first load can miss the first try). */
async function fill(page: Page, fields: Record<string, string>, button: RegExp) {
  await expect(async () => {
    for (const [label, value] of Object.entries(fields)) {
      await page.getByLabel(label).fill("");
      await page.getByLabel(label).fill(value);
    }
    await expect(page.getByRole("button", { name: button })).toBeEnabled({ timeout: 1000 });
  }).toPass({ timeout: 30_000 });
}

async function join(page: Page, code: string, name: string) {
  await page.goto(`/${code}`);
  await fill(page, { "Your name": name }, /Join the game/);
  await press(page, page.getByRole("button", { name: /Join the game/ }));
  await expect(page.getByText("Pick your team")).toBeVisible();
}

const freshCode = () =>
  Array.from({ length: 4 }, () => "ABCDEFGHJKLMNPQRSTUVWXYZ"[Math.floor(Math.random() * 24)]).join("");

function card(page: Page, word: string) {
  return page.locator(".board .card").filter({ has: page.locator(".word", { hasText: new RegExp(`^${word}$`) }) });
}

async function readKey(giver: Page) {
  return giver.locator(".board .card").evaluateAll((cards) =>
    cards.map((c) => ({ word: c.querySelector(".word")!.textContent!.trim(), kind: c.className.match(/key-(\w+)/)?.[1] })),
  );
}

test("own room code, co-heads, and undo of a guess and a 'done guessing'", async ({ browser }, info) => {
  const [ann, ben, cat, dan] = await Promise.all([1, 2, 3, 4].map(() => device(browser, info)));

  // Pick your own code on the home page.
  const code = freshCode();
  await ann.goto("/");
  await fill(ann, { "Your name": "Ann", "Room code": code }, new RegExp(`Start a new room called ${code}`));
  await press(ann, ann.getByRole("button", { name: new RegExp(`Start a new room called ${code}`) }));
  await ann.waitForURL(new RegExp(`/${code}$`));

  // The same code can't be started twice.
  await ben.goto("/");
  await fill(ben, { "Your name": "Ben", "Room code": code }, /Start a new room called/);
  await press(ben, ben.getByRole("button", { name: /Start a new room called/ }));
  await expect(ben.getByText(new RegExp(`Room ${code} is already open`))).toBeVisible();

  await join(ben, code, "Ben");
  await join(cat, code, "Cat");
  await join(dan, code, "Dan");

  // Ann makes Ben a co-head: he gets the gear.
  await expect(ben.getByRole("button", { name: "Room settings" })).toHaveCount(0);
  await press(ann, ann.getByRole("button", { name: "Make Ben a co-head" }));
  await expect(ben.getByRole("button", { name: "Room settings" })).toBeVisible();
  await expect(cat.locator(".person", { hasText: "Ben" }).locator(".tag.cohead")).toBeVisible();
  await info.attach("co-head lobby", { body: await ann.screenshot({ fullPage: true }), contentType: "image/png" });

  await press(ann, ann.getByRole("button", { name: "Be Red's Clue Giver" }));
  await press(ben, ben.getByRole("button", { name: "Join Red's crew" }));
  await press(cat, cat.getByRole("button", { name: "Be Blue's Clue Giver" }));
  await press(dan, dan.getByRole("button", { name: "Join Blue's crew" }));
  await press(ann, ann.getByRole("button", { name: /Start the game/ }));
  await expect(ben.locator(".board .card")).toHaveCount(25);

  const turn = (await ann.locator(".turn-banner").getAttribute("class"))!.includes("sun") ? "sun" : "tide";
  const giver = turn === "sun" ? ann : cat;
  const crew = turn === "sun" ? ben : dan;
  await expect(giver.locator('.board .card[class*="key-"]')).toHaveCount(25);
  const key = await readKey(giver);
  const blank = key.find((c) => c.kind === "blank")!.word;
  const ours = key.find((c) => c.kind === turn)!.word;

  // A wrong guess ends the turn...
  await giver.getByLabel("Your clue (one word)").fill("QUIRKY");
  await press(giver, giver.getByRole("button", { name: /Give clue/ }));
  await expect(crew.locator(".hint-bar .word")).toHaveText("QUIRKY");
  await press(crew, card(crew, blank));
  await press(crew, crew.getByRole("menuitem", { name: `Guess ${blank}` }));
  await expect(cat.locator(".turn-banner")).not.toHaveClass(new RegExp(turn));
  await expect(card(cat, blank)).toHaveClass(/ up/);

  // ...and the co-head takes it back: card face down, same team guessing, on every screen.
  await expect(cat.getByRole("button", { name: /Undo:/ })).toHaveCount(0); // not a head
  await press(ben, ben.getByRole("button", { name: new RegExp(`Undo: .*${blank}`) }));
  await info.attach("undo confirm", { body: await ben.screenshot({ fullPage: true }), contentType: "image/png" });
  await press(ben, ben.getByRole("button", { name: /Yes, undo it/ }));
  for (const p of [ann, ben, cat, dan]) {
    await expect(card(p, blank)).not.toHaveClass(/ up/);
    await expect(p.locator(".turn-banner")).toHaveClass(new RegExp(turn));
  }
  await expect(dan.locator(".log")).toContainText("Ben undid:");

  // "Done guessing" by mistake, undone by the room head.
  await press(crew, card(crew, ours));
  await press(crew, crew.getByRole("menuitem", { name: `Guess ${ours}` }));
  await expect(card(ann, ours)).toHaveClass(/ up/);
  await press(crew, crew.getByRole("button", { name: /done guessing/ }));
  await expect(ann.locator(".turn-banner")).not.toHaveClass(new RegExp(turn));
  await press(ann, ann.getByRole("button", { name: /Undo: .*ended/ }));
  await press(ann, ann.getByRole("button", { name: /Yes, undo it/ }));
  await expect(cat.locator(".turn-banner")).toHaveClass(new RegExp(turn));
  await expect(card(cat, ours)).toHaveClass(/ up/); // the guess before it stays
});

test("one device plays every role, with a hand-off screen between roles", async ({ browser }, info) => {
  const solo = await device(browser, info);
  await solo.goto("/");
  await fill(solo, { "Your name": "Solo" }, /Start a new room/);
  await press(solo, solo.getByRole("button", { name: /Start a new room/ }));
  await solo.waitForURL(/\/[A-Z]{4}$/);

  await press(solo, solo.getByRole("button", { name: "Be Red's Clue Giver" }));
  await press(solo, solo.getByText("This device plays more than one role"));
  for (const role of ["Blue Clue Giver", "Red guesser", "Blue guesser"]) {
    await press(solo, solo.locator(".roles label", { hasText: role }));
  }
  await expect(solo.locator(".team-card.tide")).toContainText("Solo · Blue Clue Giver");
  await expect(solo.locator(".team-card.sun")).toContainText("Solo · Red guesser");
  await info.attach("several roles", { body: await solo.screenshot({ fullPage: true }), contentType: "image/png" });
  await press(solo, solo.getByRole("button", { name: /Start the game/ }));

  /** Pass the device: confirm the hand-off when one shows, then return who has the screen. */
  async function takeOver(): Promise<string> {
    const handoff = solo.locator(".handoff");
    const board = solo.locator(".board .card").first();
    await solo.waitForTimeout(1500); // let the screen settle on whose turn it is
    await expect(handoff.or(board)).toBeVisible();
    if (await handoff.isVisible()) {
      const who = (await handoff.locator("h2").textContent())!.replace("It's time for the ", "");
      await press(solo, solo.getByRole("button", { name: /Ready, show the screen/ }));
      await expect(board).toBeVisible();
      return who;
    }
    return "";
  }

  // The first team's Clue Giver: sees the key, gives a clue.
  let who = await takeOver();
  const giving = solo.getByLabel("Your clue (one word)");
  await expect(giving).toBeVisible();
  await expect(solo.locator('.board .card[class*="key-"]')).toHaveCount(25);
  const key = await readKey(solo);
  const turn = (await solo.locator(".turn-banner").getAttribute("class"))!.includes("sun") ? "sun" : "tide";
  await giving.fill("QUIRKY");
  await press(solo, solo.getByRole("button", { name: /Give clue/ }));

  // Hand-off to that team's guessers: the key must disappear.
  await expect(solo.locator(".handoff h2")).toContainText(turn === "sun" ? "Red guessers" : "Blue guessers");
  await info.attach("hand-off", { body: await solo.screenshot(), contentType: "image/png" });
  who = await takeOver();
  expect(who).toMatch(/guessers/);
  // "We're done guessing" is there before any guess.
  await expect(solo.getByRole("button", { name: /done guessing/ })).toBeVisible();
  await expect(solo.locator('.board .card[class*="key-"]')).toHaveCount(0);

  // A blank ends the turn: hand-off to the other team's Clue Giver, who sees the key.
  const blank = key.find((c) => c.kind === "blank")!.word;
  await press(solo, card(solo, blank));
  await press(solo, solo.getByRole("menuitem", { name: `Guess ${blank}` }));
  await expect(solo.locator(".handoff h2")).toContainText(turn === "sun" ? "Blue Clue Giver" : "Red Clue Giver");
  await takeOver();
  await expect(solo.locator('.board .card[class*="key-"]')).toHaveCount(24); // plus the one guessed, face up
  await expect(solo.getByLabel("Your clue (one word)")).toBeVisible();
});
