import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";
test("dashboard loads and shows starter test library",async({page})=>{
 await page.goto("/");
 await expect(page.getByRole("heading",{name:"Test with confidence."})).toBeVisible();
 await expect(page.getByRole("button",{name:"Test cases"})).toBeVisible();
 await expect(page.getByText("Homepage smoke test")).toHaveCount(0);
 await page.getByRole("button",{name:"Test cases"}).click();
 await expect(page.getByText("Homepage smoke test")).toBeVisible();
 await expect(page.getByText("Execution engine not connected")).toHaveCount(0);
 await page.getByRole("button",{name:"Device lab"}).click();
 await expect(page.getByText("Execution engine not connected")).toBeVisible();
});
test("website URL creates a reviewable draft using API",async({page})=>{
 await page.goto("/");
 await page.getByLabel("Website URL").fill("https://example.com");
 await page.getByRole("button",{name:"Prepare plan"}).click();
 await expect(page.getByText(/Prepared 3 draft checks/)).toBeVisible();
 await expect(page.getByText(/Website review: example.com/)).toBeVisible();
});
test("API health endpoint reports configured default model",async({request})=>{
 const response=await request.get("http://127.0.0.1:8787/api/health");
 expect(response.ok()).toBeTruthy();
 const health=await response.json();
 expect(health.ok).toBe(true);
 expect(health.aiModel).toBeTruthy();
});
test("API returns a safe fallback plan without an API key",async({request})=>{
 const response=await request.post("http://127.0.0.1:8787/api/plan",{data:{url:"https://example.com"}});
 expect(response.ok()).toBeTruthy();
 const result=await response.json();
 expect(["built-in","gemini"]).toContain(result.source);
 expect(Array.isArray(result.plan)).toBeTruthy();
 expect(result.plan.length).toBeGreaterThan(0);
});

test("API rejects localhost targets for planning",async({request})=>{
 const response=await request.post("http://127.0.0.1:8787/api/plan",{data:{url:"http://localhost:3000"}});
 expect(response.status()).toBe(400);
});
test("remote website execution endpoint is not exposed",async({request})=>{
 const response=await request.post("http://127.0.0.1:8787/api/run-web-checks",{data:{url:"https://example.com",approved:true}});
 expect(response.status()).toBe(404);
});
test("API rejects non-HTTP protocols",async({request})=>{
 const response=await request.post("http://127.0.0.1:8787/api/plan",{data:{url:"ftp://example.com/file"}});
 expect(response.status()).toBe(400);
});

test("API rejects private IPv4 and IPv6 targets",async({request})=>{
 for(const url of ["http://127.0.0.1","http://192.168.1.1","http://10.0.0.1","http://[::1]","http://[fc00::1]","http://[fe80::1]","http://169.254.10.20","http://user:pass@example.com"]){
  const response=await request.post("http://127.0.0.1:8787/api/plan",{data:{url}});
  expect(response.status(),url).toBe(400);
 }
});
test("API health does not expose the Gemini API key",async({request})=>{
 const response=await request.get("http://127.0.0.1:8787/api/health");
 const body=await response.text();
 expect(response.headers()["x-content-type-options"]).toBe("nosniff");
 expect(response.headers()["x-frame-options"]).toBe("DENY");
 expect(body).not.toContain("AIza");
});

test("UI rejects malformed URL without sending an API request",async({page})=>{
 let apiCalls=0;
 await page.route("**/api/plan",route=>{apiCalls++;return route.continue();});
 await page.goto("/");
 await page.getByLabel("Website URL").fill("not-a-url");
 await page.getByRole("button",{name:"Prepare plan"}).click();
 await expect(page.getByText(/valid public website URL/i)).toBeVisible();
 expect(apiCalls).toBe(0);
});
test("UI does not create a fake test when planning API is unavailable",async({page})=>{
 await page.route("**/api/plan",route=>route.abort());
 await page.goto("/");
 await page.getByLabel("Website URL").fill("https://example.com");
 await page.getByRole("button",{name:"Prepare plan"}).click();
 await expect(page.getByText(/No test was added/i)).toBeVisible();
 await expect(page.getByText("Website review: example.com")).toHaveCount(0);
});
test("API rejects oversized goal input",async({request})=>{
 const response=await request.post("http://127.0.0.1:8787/api/plan",{data:{url:"https://example.com",goal:"x".repeat(501)}});
 expect(response.status()).toBe(400);
});
test("API rate limits repeated planning requests",async({request})=>{
 let last;
 for(let i=0;i<21;i++) last=await request.post("http://127.0.0.1:8787/api/plan",{data:{url:"https://example.com"}});
 expect(last!.status()).toBe(429);
});

test("API returns a safe JSON error for malformed JSON",async({request})=>{
 const response=await request.post("http://127.0.0.1:8787/api/plan",{
  data:"{not-json",
  headers:{"Content-Type":"application/json"}
 });
 expect(response.status()).toBe(400);
 expect((await response.json()).error).toMatch(/valid JSON/i);
});
test("API returns 413 for oversized JSON requests",async({request})=>{
 const response=await request.post("http://127.0.0.1:8787/api/plan",{
  data:JSON.stringify({url:"https://example.com",goal:"x".repeat(40000)}),
  headers:{"Content-Type":"application/json"}
 });
 expect(response.status()).toBe(413);
 expect((await response.json()).error).toMatch(/too large/i);
});


test("draft report export downloads JSON and marks checks as not executed",async({page})=>{
 await page.goto("/");
 await page.getByRole("button",{name:"Test cases"}).click();
 const downloadPromise=page.waitForEvent("download");
 await page.getByRole("button",{name:/Export draft JSON/i}).click();
 const download=await downloadPromise;
 expect(download.suggestedFilename()).toBe("uaat-draft-test-plan.json");
 const path=await download.path();
 expect(path).toBeTruthy();
 const report=JSON.parse(await readFile(path!,"utf8"));
 expect(report.reportType).toBe("draft-test-plan");
 expect(report.executionStatus).toBe("not-executed");
 expect(report.summary).toMatchObject({total:4,web:2,android:1,ios:1});
 expect(report.testCases).toHaveLength(4);
 expect(report.testCases.every((item:any)=>item.executionStatus==="not-executed")).toBe(true);
});


test("generated draft checks persist after a page reload",async({page})=>{
 await page.route("**/api/plan",route=>route.fulfill({status:200,contentType:"application/json",body:JSON.stringify({source:"built-in",plan:[{title:"Persisted homepage check",steps:["Check the page title"],priority:"high"}]})}));
 await page.goto("/");
  await page.getByLabel("Website URL").fill("https://example.com");
 await page.getByRole("button",{name:"Prepare plan"}).click();
 await expect(page.getByText("Persisted homepage check")).toBeVisible();
 await page.reload();
 await page.getByRole("button",{name:"Test cases"}).click();
 await expect(page.getByText("Persisted homepage check")).toBeVisible();
});

test("invalid saved workspace data safely falls back to starter checks",async({page})=>{
 await page.addInitScript(()=>localStorage.setItem("uaat.tests.v1",JSON.stringify([{unexpected:true}])));
 await page.goto("/");
 await page.getByRole("button",{name:"Test cases"}).click();
 await expect(page.getByText("Homepage smoke test")).toBeVisible();
});


test("test details can be edited and remain after reload",async({page})=>{
 await page.goto("/");
 await page.getByRole("button",{name:"Test cases"}).click();
 await page.getByRole("button",{name:"Review test"}).first().click();
 const editor=page.getByLabel("Test details");
 await expect(editor).toBeVisible();
 await editor.fill("Updated check: verify heading and navigation remain available.");
 await page.getByRole("button",{name:"Save changes"}).click();
 await expect(page.getByText("Updated check: verify heading and navigation remain available.")).toBeVisible();
 await page.reload();
 await page.getByRole("button",{name:"Test cases"}).click();
 await expect(page.getByText("Updated check: verify heading and navigation remain available.")).toBeVisible();
});

test("test case name can be edited and persists after reload",async({page})=>{
 await page.goto("/");
 await page.getByRole("button",{name:"Test cases"}).click();
 await page.getByRole("button",{name:"Review test"}).first().click();
 await page.getByLabel("Test case name").fill("Homepage accessibility review");
 await page.getByRole("button",{name:"Save changes"}).click();
 await expect(page.getByText("Homepage accessibility review")).toBeVisible();
 await page.reload();
 await page.getByRole("button",{name:"Test cases"}).click();
 await expect(page.getByText("Homepage accessibility review")).toBeVisible();
});
test("test case can be duplicated as an unexecuted draft",async({page})=>{
 await page.goto("/");
 await page.getByRole("button",{name:"Test cases"}).click();
 await page.locator(".test-row").first().locator("details.row-more summary").click();
 await page.getByRole("button",{name:"Duplicate",exact:true}).click();
 await expect(page.getByText("Homepage smoke test (copy)")).toBeVisible();
 await expect(page.getByText("Duplicate created as a draft. No test was executed.")).toBeVisible();
});
test("test case deletion requires explicit confirmation",async({page})=>{
 await page.goto("/");
 await page.getByRole("button",{name:"Test cases"}).click();
 await page.locator(".test-row").first().locator("details.row-more summary").click();
 await page.getByRole("button",{name:"Delete",exact:true}).click();
 await expect(page.getByRole("alert")).toContainText("Delete this test case");
 await page.getByRole("button",{name:"Cancel"}).click();
 await expect(page.getByText("Homepage smoke test")).toBeVisible();
 await page.locator(".test-row").first().locator("details.row-more summary").click();

 await page.getByRole("button",{name:"Delete",exact:true}).click();

 await page.locator(".delete-confirm-button").click();
 await expect(page.getByText("Homepage smoke test")).toHaveCount(0);
 await page.reload();
 await expect(page.getByText("Homepage smoke test")).toHaveCount(0);
});

test("HTML draft report downloads with execution disclaimer and escaped user content",async({page})=>{
 await page.goto("/");
 await page.getByRole("button",{name:"Test cases"}).click();
 await page.getByRole("button",{name:"Review test"}).first().click();
 await page.getByLabel("Test details").fill("<script>alert('x')</script> & safe text");
 await page.getByRole("button",{name:"Save changes"}).click();
 const downloadPromise=page.waitForEvent("download");
 await page.getByRole("button",{name:"Export HTML"}).click();
 const download=await downloadPromise;
 expect(download.suggestedFilename()).toBe("uaat-draft-test-plan.html");
 const path=await download.path();
 expect(path).toBeTruthy();
 const html=await readFile(path!,"utf8");
 expect(html).toContain("NOT EXECUTED");
 expect(html).toContain("This document lists planned checks only");
 expect(html).toContain("&lt;script&gt;alert(&#39;x&#39;)&lt;/script&gt; &amp; safe text");
 expect(html).not.toContain("<script>alert('x')</script>");
});

test("search matches test details and platform, not only test names",async({page})=>{
 await page.goto("/");
 await page.getByRole("button",{name:"Test cases"}).click();
 const search=page.getByPlaceholder("Search test cases…");
 await search.fill("primary navigation");
 await expect(page.getByText("Homepage smoke test")).toBeVisible();
 await expect(page.getByText("Sign-in validation")).toHaveCount(0);
 await search.fill("android");
 await expect(page.getByText("Android launch & navigation")).toBeVisible();
 await expect(page.getByText("Homepage smoke test")).toHaveCount(0);
});


test("public Supabase config endpoint never exposes a server secret",async({request})=>{
 const response=await request.get("http://127.0.0.1:8787/api/config");
 expect(response.ok()).toBeTruthy();
 const config=await response.json();
 expect(typeof config.configured).toBe("boolean");
 expect(JSON.stringify(config)).not.toMatch(/service_role|sb_secret|SUPABASE_SECRET_KEY/i);
 if(!config.configured){
  expect(Object.keys(config).sort()).toEqual(["configured","diagnostics"]);
  expect(config.diagnostics).toMatchObject({
   urlPresent: expect.any(Boolean),
   urlValid: expect.any(Boolean),
   publishableKeyPresent: expect.any(Boolean)
  });
 } else {
  expect(config.url).toMatch(/^https:\/\//);
  expect(typeof config.publishableKey).toBe("string");
 }
});


test("user can create a manual test case as a draft",async({page})=>{
 await page.goto("/");
 await page.getByRole("button",{name:"Test cases"}).click();
 await page.getByRole("button",{name:/New test/i}).click();
 await page.getByLabel("Test name").fill("Checkout flow review");
 await page.getByLabel("Platform").selectOption("Web");
 await page.getByLabel("Test details").fill("Review cart summary and checkout navigation.");
 await page.getByRole("button",{name:"Create draft"}).click();
 await expect(page.getByText("Checkout flow review")).toBeVisible();
 await expect(page.getByText("New test case saved as a draft. No test was executed.")).toBeVisible();
 await page.reload();
 await page.getByRole("button",{name:"Test cases"}).click();
 await expect(page.getByText("Checkout flow review")).toBeVisible();
});


test("manual test creation supports Android and iOS platform drafts",async({page})=>{
 await page.goto("/");
 await page.getByRole("button",{name:"Test cases"}).click();
 await page.getByRole("button",{name:/New test/i}).click();
 await page.getByLabel("Test name").fill("Android settings navigation review");
 await page.getByLabel("Platform").selectOption("Android");
 await page.getByLabel("Test details").fill("Review settings navigation and return path.");
 await page.getByRole("button",{name:"Create draft"}).click();
 await expect(page.getByText("Android settings navigation review")).toBeVisible();
 const row=page.locator(".test-row").filter({hasText:"Android settings navigation review"});
 await expect(row.locator(".platform")).toHaveText("Android");
 await page.reload();
 await page.getByRole("button",{name:"Test cases"}).click();
 await expect(page.getByText("Android settings navigation review")).toBeVisible();
});

test("manual test creation prevents saving incomplete drafts",async({page})=>{
 await page.goto("/");
 await page.getByRole("button",{name:"Test cases"}).click();
 await page.getByRole("button",{name:/New test/i}).click();
 const create=page.getByRole("button",{name:"Create draft"});
 await expect(create).toBeDisabled();
 await page.getByLabel("Test name").fill("Incomplete test");
 await expect(create).toBeDisabled();
 await page.getByLabel("Test details").fill("A test with enough detail to save.");
 await expect(create).toBeEnabled();
});

 
test("test suites group test cases and filter the library",async({page})=>{
 await page.goto("/");
 await page.getByRole("button",{name:"Test suites"}).click();
 await expect(page.locator("h1").filter({hasText:"Test suites"})).toBeVisible();
 await page.locator("#studio-suites > summary").click();
 await expect(page.locator("button.suite-chip").filter({hasText:"Core web"})).toBeVisible();
 await page.locator("button.suite-chip").filter({hasText:"Mobile"}).click();
 await expect(page.getByText("Android launch & navigation")).toBeVisible();
 await expect(page.getByText("Homepage smoke test")).toHaveCount(0);
});
 
test("new test can be assigned to a suite and persists after reload",async({page})=>{
 await page.goto("/");
 await page.getByRole("button",{name:"Test cases"}).click();
 await page.getByRole("button",{name:/New test/i}).click();
 await page.getByLabel("Test name").fill("Payment confirmation review");
 await page.getByLabel("Platform").selectOption("Web");
 await page.getByLabel("Test suite").selectOption("Core web");
 await page.getByLabel("Test details").fill("Review the payment confirmation screen without submitting a transaction.");
 await page.getByRole("button",{name:"Create draft"}).click();
 const row=page.locator(".test-row").filter({hasText:"Payment confirmation review"});
 await expect(row.getByText("Suite: Core web")).toBeVisible();
 await page.reload();
 await page.getByRole("button",{name:"Test cases"}).click();
 await expect(page.getByText("Payment confirmation review")).toBeVisible();
});
 
test("suite rename updates membership and delete moves cases to Unassigned",async({page})=>{
 await page.goto("/");
 await page.getByRole("button",{name:"Test suites"}).click();
  await page.locator("#studio-suites > summary").click();
 page.once("dialog",dialog=>dialog.accept("Core experience"));
 await page.getByRole("button",{name:"Rename suite Core web"}).click();
 await expect(page.locator("button.suite-chip").filter({hasText:"Core experience"})).toBeVisible();
 page.once("dialog",dialog=>dialog.accept());
 await page.getByRole("button",{name:"Delete suite Core experience"}).click();
 await page.getByRole("button",{name:"Test cases"}).click();
 await expect(page.getByText("Suite: Unassigned").first()).toBeVisible();
 await expect(page.getByRole("button",{name:"Delete suite Core experience"})).toHaveCount(0);
});


test("manual result form is clearly labelled and does not imply execution",async({page})=>{await page.goto("/");
 await page.getByRole("button",{name:"Test cases"}).click();await page.getByRole("button",{name:"Record result for Homepage smoke test"}).click();await expect(page.getByText("This records your observation; it does not run the test.")).toBeVisible();await expect(page.getByLabel("Observed outcome")).toBeVisible();await expect(page.getByRole("button",{name:"Save manual result"})).toBeDisabled();});

test("execution history has a dedicated searchable and filterable workspace",async({page})=>{
 await page.goto("/");
 await page.getByRole("button",{name:"Reports"}).click();
 await expect(page.getByRole("heading",{name:"Execution history"})).toBeVisible();
 await expect(page.getByRole("heading",{name:"Test with confidence."})).toBeHidden();
 await expect(page.getByText("No manual results recorded yet.")).toBeVisible();
 await expect(page.getByRole("button",{name:"Export CSV"})).toBeDisabled();
 await expect(page.getByRole("button",{name:"All",exact:true})).toBeVisible();
 await expect(page.getByRole("button",{name:"Passed",exact:true})).toBeVisible();
 await expect(page.getByRole("button",{name:"Failed",exact:true})).toBeVisible();
 await expect(page.getByRole("button",{name:"Skipped",exact:true})).toBeVisible();
 await expect(page.getByLabel("Search history")).toBeVisible();
 await page.getByRole("button",{name:"Overview"}).click();
 await expect(page.getByRole("heading",{name:"Test with confidence."})).toBeVisible();
});
test("testing studio navigation keeps secondary actions grouped", async ({ page }) => {
 await page.goto("/");
 await expect(page.getByRole("button",{name:"Overview"})).toBeVisible();
 await expect(page.getByRole("button",{name:"Test cases"})).toBeVisible();
 await expect(page.locator("#studio-suites")).toHaveCount(0);
 await page.getByRole("button",{name:"Test suites"}).click();
 await expect(page.locator("#studio-suites")).toBeInViewport();
 await expect(page.locator("#studio-suites")).not.toHaveAttribute("open", "");
 await expect(page.getByRole("heading",{name:"Test with confidence."})).toBeHidden();
 await page.getByRole("button",{name:"Reports"}).click();
 await expect(page.getByRole("heading",{name:"Execution history"})).toBeVisible();
});

test("cloud project controls stay hidden in local preview",async({page})=>{
 await page.goto("/");
 await expect(page.locator("#active-project")).toHaveCount(0);
 await expect(page.getByRole("button",{name:/New project/i})).toHaveCount(0);
 await page.getByRole("button",{name:"Reports"}).click();
 await expect(page.locator("#active-project")).toHaveCount(0);
 await page.getByRole("button",{name:"Profile & settings"}).click();
 await expect(page.locator("#active-project")).toHaveCount(0);
});
