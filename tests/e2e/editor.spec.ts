import { type Browser, expect, type Page, test } from "@playwright/test";

/** Documents created during a test, deleted afterwards so a live site isn't left cluttered. */
let created: { page: Page; id: string }[] = [];

test.afterEach(async () => {
  for (const { page, id } of created) await page.request.delete(`/api/documents/${id}`);
  created = [];
});

async function signIn(browser: Browser, name: string): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  page.on("response", async (response) => {
    if (response.status() !== 201) return;
    const body = await response.json();
    created.push({ page, id: (body.document ?? body).id });
  });
  await page.goto("/");
  await page.getByRole("button", { name }).click();
  await expect(page.getByRole("heading", { name: "Documents" })).toBeVisible();
  return page;
}

const content = (page: Page) => page.getByLabel("Document content");
const saved = (page: Page) => expect(page.getByText("Saved", { exact: true })).toBeVisible();

/** Creates and titles a document, and returns its URL. */
async function newDocument(page: Page, title: string): Promise<string> {
  await page.getByRole("button", { name: "New document" }).click();
  await page.getByLabel("Document title").fill(title);
  await page.getByLabel("Document title").press("Enter");
  await expect(page).toHaveTitle(new RegExp(title));
  return page.url();
}

async function share(page: Page, person: string, access: "Can edit" | "Can view") {
  await page.getByRole("button", { name: "Share" }).click();
  const dialog = page.getByRole("dialog");
  const option = dialog.getByRole("option", { name: new RegExp(person) });
  await dialog.getByLabel("Person").selectOption((await option.getAttribute("value"))!);
  await dialog.getByLabel("Access", { exact: true }).selectOption(access);
  await dialog.getByRole("button", { name: "Share" }).click();
  await expect(dialog.getByLabel(`Access for ${person}`)).toBeVisible();
  await dialog.getByRole("button", { name: "Done" }).click();
}

test("formatting survives a reload", async ({ browser }) => {
  const page = await signIn(browser, "Maya Chen");
  await newDocument(page, "Formatting check");
  await content(page).click();
  await page.getByLabel("Text style").selectOption("Heading 1");
  await page.keyboard.type("Launch plan");
  await page.keyboard.press("Enter");
  await page.getByRole("button", { name: "Bold" }).click();
  await page.keyboard.type("Bold");
  await page.getByRole("button", { name: "Bold" }).click();
  await page.getByRole("button", { name: "Underline" }).click();
  await page.keyboard.type("Under");
  await page.getByRole("button", { name: "Underline" }).click();
  await page.keyboard.press("Enter");
  await page.getByRole("button", { name: "Bulleted list" }).click();
  await page.keyboard.type("First");
  await saved(page);

  await page.reload();
  await expect(page.getByLabel("Document title")).toHaveValue("Formatting check");
  await expect(content(page).locator("h1")).toHaveText("Launch plan");
  await expect(content(page).locator("strong")).toHaveText("Bold");
  await expect(content(page).locator("u")).toHaveText("Under");
  await expect(content(page).locator("ul li")).toHaveText("First");
});

test("text typed just before leaving is saved", async ({ browser }) => {
  const page = await signIn(browser, "Maya Chen");
  const url = await newDocument(page, "Quick exit");
  await content(page).click();
  await page.keyboard.type("Last words");
  await page.getByRole("button", { name: "Back to documents" }).click();
  await expect(page.getByRole("heading", { name: "Documents" })).toBeVisible();
  await page.goto(url);
  await expect(content(page)).toHaveText("Last words");
});

test("a file import opens as an editable document", async ({ browser }) => {
  const page = await signIn(browser, "Maya Chen");
  await page.getByLabel("File to import").setInputFiles({
    name: "Meeting notes.md",
    mimeType: "text/markdown",
    buffer: Buffer.from("## Decisions\n\n- **Ship** Friday\n\n![x](x.png)"),
  });
  await expect(page.getByLabel("Document title")).toHaveValue("Meeting notes");
  await expect(content(page).locator("h2")).toHaveText("Decisions");
  await expect(content(page).locator("li strong")).toHaveText("Ship");
  await expect(page.getByText("Images were left out.")).toBeVisible();
});

test("an unsupported file gets a clear error", async ({ browser }) => {
  const page = await signIn(browser, "Maya Chen");
  await page
    .getByLabel("File to import")
    .setInputFiles({ name: "photo.png", mimeType: "image/png", buffer: Buffer.from("x") });
  await expect(page.getByRole("alert")).toContainText("Only .txt, .md and .docx");
});

test("sharing gives access, limits viewers, and can be taken back", async ({ browser }) => {
  const maya = await signIn(browser, "Maya Chen");
  const url = await newDocument(maya, "Team brief");
  const sam = await signIn(browser, "Sam Okafor");

  await sam.goto(url);
  await expect(sam.getByText("hasn't been shared with you")).toBeVisible();

  await share(maya, "Sam Okafor", "Can view");
  await sam.goto("/");
  await expect(
    sam.getByRole("region", { name: "Shared with me" }).getByRole("link", { name: /Team brief/ }),
  ).toContainText("View only");
  await sam.goto(url);
  await expect(content(sam)).toHaveAttribute("contenteditable", "false");
  await expect(sam.getByRole("toolbar")).toHaveCount(0);

  await maya.getByRole("button", { name: "Share" }).click();
  await maya.getByRole("button", { name: "Remove Sam Okafor" }).click();
  await expect(maya.getByLabel("Access for Sam Okafor")).toHaveCount(0);
  await sam.reload();
  await expect(sam.getByText("hasn't been shared with you")).toBeVisible();
});

test("two people saving at once never lose either version", async ({ browser }) => {
  const maya = await signIn(browser, "Maya Chen");
  const url = await newDocument(maya, "Shared draft");
  await share(maya, "Jonas Weber", "Can edit");
  const jonas = await signIn(browser, "Jonas Weber");
  await jonas.goto(url);
  await expect(content(jonas)).toBeVisible();

  // Hold back Jonas's save until Maya's has landed.
  let release = () => {};
  const mayaSaved = new Promise<void>((resolve) => (release = resolve));
  await jonas.route("**/api/documents/*", async (route) => {
    if (route.request().method() === "PATCH") await mayaSaved;
    await route.continue();
  });
  await content(jonas).click();
  await jonas.keyboard.type("Jonas's paragraph");
  await content(maya).click();
  await maya.keyboard.type("Maya's paragraph");
  await saved(maya);
  release();

  await expect(jonas.getByRole("alert")).toContainText("Maya Chen saved a newer version");
  await jonas.getByRole("button", { name: "Keep mine as a copy" }).click();
  await expect(jonas.getByLabel("Document title")).toHaveValue("Shared draft (my copy)");
  await expect(content(jonas)).toHaveText("Jonas's paragraph");
  await jonas.goto(url);
  await expect(content(jonas)).toHaveText("Maya's paragraph");
});

test("a dropped connection is reported and the text is saved once it returns", async ({ browser }) => {
  const page = await signIn(browser, "Maya Chen");
  await newDocument(page, "Offline check");
  await page.context().setOffline(true);
  await content(page).click();
  await page.keyboard.type("Written offline");
  await expect(page.getByText("Not saved. Can't reach the server.")).toBeVisible();

  await page.getByRole("button", { name: "Back to documents" }).click();
  await expect(page.getByRole("dialog")).toContainText("Leave without saving?");
  await page.getByRole("button", { name: "Stay here" }).click();

  await page.context().setOffline(false);
  await page.getByRole("button", { name: "Retry now" }).click();
  await saved(page);
  await page.reload();
  await expect(content(page)).toHaveText("Written offline");
});
