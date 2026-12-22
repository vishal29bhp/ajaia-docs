import { readFile } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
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
  await expect(page.getByRole("heading", { name: "Overview" })).toBeVisible();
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
  await expect(page.getByRole("heading", { name: "Overview" })).toBeVisible();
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
  await sam.getByRole("navigation").getByRole("button", { name: "Shared with me" }).click();
  await expect(sam.getByRole("row", { name: /Team brief/ })).toContainText("Maya Chen");
  await expect(sam.getByRole("row", { name: /Team brief/ })).toContainText("View only");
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

test("a dropped connection is reported and the text is saved once it returns", async ({
  browser,
}) => {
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

test("reading a shared document doesn't mark it as edited", async ({ browser }) => {
  const maya = await signIn(browser, "Maya Chen");
  const url = await newDocument(maya, "Read me");
  await content(maya).click();
  await maya.getByRole("button", { name: "Bulleted list" }).click();
  await maya.keyboard.type("Ends with a list");
  await saved(maya);
  await share(maya, "Jonas Weber", "Can edit");

  const jonas = await signIn(browser, "Jonas Weber");
  let saves = 0;
  jonas.on("request", (request) => {
    if (request.method() === "PATCH") saves++;
  });
  await jonas.goto(url);
  await content(jonas).getByText("Ends with a list").click();
  await jonas.waitForTimeout(1500); // Longer than the autosave delay.
  expect(saves).toBe(0);
});

test("an open document becomes editable when access is upgraded", async ({ browser }) => {
  const maya = await signIn(browser, "Maya Chen");
  const url = await newDocument(maya, "Upgrade");
  await share(maya, "Priya Nair", "Can view");
  const priya = await signIn(browser, "Priya Nair");
  await priya.goto(url);
  await expect(content(priya)).toHaveAttribute("contenteditable", "false");

  await maya.getByRole("button", { name: "Share" }).click();
  await maya.getByLabel("Access for Priya Nair").selectOption("Can edit");
  await expect(content(priya)).toHaveAttribute("contenteditable", "true", { timeout: 15_000 });
  await expect(priya.getByRole("toolbar")).toBeVisible();
});

test("search and views narrow the list, and delete asks first", async ({ browser }) => {
  const page = await signIn(browser, "Maya Chen");
  await newDocument(page, "Zebra budget");
  await page.getByRole("button", { name: "Back to documents" }).click();

  await page.getByLabel("Search documents").fill("zebra");
  await expect(page.getByRole("row")).toHaveCount(2); // The heading row and one match.
  await page.getByLabel("Search documents").fill("no such document");
  await expect(page.getByText("Nothing matches")).toBeVisible();

  await page.getByLabel("Search documents").fill("");
  await page.getByRole("navigation").getByRole("button", { name: "Shared with me" }).click();
  await expect(page.getByRole("row", { name: /Zebra budget/ })).toHaveCount(0);
  await page.getByRole("navigation").getByRole("button", { name: "My documents" }).click();
  await page.getByRole("button", { name: "Delete Zebra budget" }).click();
  await page.getByRole("button", { name: "Keep it" }).click();
  await expect(page.getByRole("row", { name: /Zebra budget/ })).toBeVisible();
  await page.getByRole("button", { name: "Delete Zebra budget" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Delete" }).click();
  await expect(page.getByRole("row", { name: /Zebra budget/ })).toHaveCount(0);
});

test("a dropped file is imported", async ({ browser }) => {
  const page = await signIn(browser, "Maya Chen");
  const transfer = await page.evaluateHandle(() => {
    const data = new DataTransfer();
    data.items.add(new File(["Dropped text"], "Dropped.txt", { type: "text/plain" }));
    return data;
  });
  await page
    .getByRole("button", { name: "Import or drop a file" })
    .dispatchEvent("drop", { dataTransfer: transfer });
  await expect(page.getByLabel("Document title")).toHaveValue("Dropped");
  await expect(content(page)).toHaveText("Dropped text");
});

test("an earlier version can be viewed and restored", async ({ browser }) => {
  const maya = await signIn(browser, "Maya Chen");
  const url = await newDocument(maya, "Release notes");
  await content(maya).click();
  await maya.keyboard.type("Maya's careful text");
  await saved(maya);
  await share(maya, "Jonas Weber", "Can edit");

  const jonas = await signIn(browser, "Jonas Weber");
  await jonas.goto(url);
  await content(jonas).click();
  await jonas.keyboard.press("ControlOrMeta+a");
  await jonas.keyboard.type("Oops");
  await saved(jonas);

  await maya.reload();
  await expect(content(maya)).toHaveText("Oops");
  await maya.getByRole("button", { name: "Version history" }).click();
  const dialog = maya.getByRole("dialog");
  const shown = dialog.getByLabel("Version content");
  const versions = dialog.getByRole("list", { name: "Versions" }).getByRole("button");
  await expect(versions).toHaveCount(2);
  await expect(versions.first()).toContainText("Jonas Weber");
  await expect(shown).toHaveText("Oops");
  await expect(dialog.getByRole("button", { name: "Restore this version" })).toBeDisabled();

  await versions.last().click();
  await expect(shown).toHaveText("Maya's careful text");
  await dialog.getByRole("button", { name: "Restore this version" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(content(maya)).toHaveText("Maya's careful text");
  // The other person's open page follows without a reload.
  await expect(content(jonas)).toHaveText("Maya's careful text", { timeout: 15_000 });

  // Typing carries on from the restored text.
  await content(maya).click();
  await maya.keyboard.press("ControlOrMeta+End");
  await maya.keyboard.type(", continued");
  await saved(maya);
  await maya.reload();
  await expect(content(maya)).toHaveText("Maya's careful text, continued");
});

test("a document downloads with what was just typed, also for a viewer", async ({ browser }) => {
  const maya = await signIn(browser, "Maya Chen");
  const url = await newDocument(maya, "Handover");
  await content(maya).click();
  await maya.getByRole("button", { name: "Bold" }).click();
  await maya.keyboard.type("Ship it");

  const download = async (page: Page, name: RegExp) => {
    await page.getByRole("button", { name: "Download" }).click();
    const [file] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("dialog").getByRole("button", { name }).click(),
    ]);
    return { name: file.suggestedFilename(), data: await readFile(await file.path()) };
  };
  const markdown = await download(maya, /Markdown/);
  expect(markdown.name).toBe("Handover.md");
  expect(markdown.data.toString()).toBe("**Ship it**\n");

  await share(maya, "Priya Nair", "Can view");
  const priya = await signIn(browser, "Priya Nair");
  await priya.goto(url);
  await expect(content(priya)).toBeVisible();
  await expect(priya.getByRole("button", { name: "Version history" })).toHaveCount(0);
  const word = await download(priya, /Word/);
  expect(word.name).toBe("Handover.docx");
  expect(word.data.subarray(0, 2).toString()).toBe("PK");
});

test("every screen passes an automated accessibility check", async ({ browser }) => {
  const check = async (page: Page) => {
    const { violations } = await new AxeBuilder({ page }).analyze();
    expect(violations.map((v) => `${v.id}: ${v.nodes[0]?.html}`)).toEqual([]);
  };
  const signedOut = await (await browser.newContext()).newPage();
  await signedOut.goto("/");
  await expect(signedOut.getByRole("button", { name: "Maya Chen" })).toBeVisible();
  await check(signedOut);

  const page = await signIn(browser, "Maya Chen");
  await expect(page.getByRole("table")).toBeVisible();
  await check(page);
  await newDocument(page, "Accessible");
  await check(page);
  await page.getByRole("button", { name: "Share" }).click();
  await expect(page.getByText("People with access")).toBeVisible();
  await check(page);
  await page.getByRole("button", { name: "Done" }).click();
  await page.getByRole("button", { name: "Version history" }).click();
  await expect(page.getByLabel("Version content")).toBeVisible();
  await check(page);
  await page.getByRole("button", { name: "Close" }).click();
  await page.getByRole("button", { name: "Download" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await check(page);
});
