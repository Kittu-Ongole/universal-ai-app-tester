import { test, expect } from "@playwright/test";
test("dashboard loads and shows starter test library",async({page})=>{
 await page.goto("/");
 await expect(page.getByRole("heading",{name:"Test with confidence."})).toBeVisible();
 await expect(page.getByText("Homepage smoke test")).toBeVisible();
 await expect(page.getByText("Execution engine not connected")).toBeVisible();
});
test("website URL creates a reviewable draft using API",async({page})=>{
 await page.goto("/");
 await page.getByLabel("Website URL").fill("https://example.com");
 await page.getByRole("button",{name:"Prepare plan"}).click();
 await expect(page.getByText(/Draft plan prepared/)).toBeVisible();
 await expect(page.getByText(/Website review: example.com/)).toBeVisible();
});