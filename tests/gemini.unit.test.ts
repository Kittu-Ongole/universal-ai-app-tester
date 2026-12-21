import test from "node:test";
import assert from "node:assert/strict";
import { extractGeminiText,parseGeminiPlan } from "../server/gemini.js";

const valid={tests:[{title:"Page title",steps:["Open the page","Check its title"],priority:"medium"}]};

test("extracts Interactions API output_text",()=>{
 assert.match(extractGeminiText({output_text:JSON.stringify(valid)}),/Page title/);
});
test("extracts model_output text steps when output_text is absent",()=>{
 const payload={steps:[{type:"user_input",content:[{type:"text",text:"ignore"}]},{type:"model_output",content:[{type:"text",text:JSON.stringify(valid)}]}]};
 assert.equal(parseGeminiPlan(payload)[0].title,"Page title");
});
test("accepts fenced JSON output",()=>{
 assert.equal(parseGeminiPlan({output_text:"```json\n"+JSON.stringify(valid)+"\n```"})[0].priority,"medium");
});
test("rejects empty and malformed model output",()=>{
 assert.throws(()=>parseGeminiPlan({output_text:""}),/did not contain model output/);
 assert.throws(()=>parseGeminiPlan({output_text:"not json"}),/not valid JSON/);
});
test("rejects unsafe schema values and oversized plans",()=>{
 assert.throws(()=>parseGeminiPlan({output_text:JSON.stringify({tests:[{title:"x",steps:["x"],priority:"critical"}]})}));
 assert.throws(()=>parseGeminiPlan({output_text:JSON.stringify({tests:Array.from({length:13},()=>valid.tests[0])})}));
});
test("rejects missing tests property",()=>{
 assert.throws(()=>parseGeminiPlan({output_text:JSON.stringify({items:[]})}),/tests array/);
});
