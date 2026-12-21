import { z } from "zod";

const planSchema=z.array(z.object({
 title:z.string().min(1).max(100),
 steps:z.array(z.string().min(1).max(240)).max(8),
 priority:z.enum(["low","medium","high"])
})).max(12);

export type SafePlan=z.infer<typeof planSchema>;

export function extractGeminiText(payload:unknown):string {
 if(!payload||typeof payload!=="object")return "";
 const p=payload as {output_text?:unknown;steps?:unknown};
 if(typeof p.output_text==="string"&&p.output_text.trim())return p.output_text.trim();
 if(!Array.isArray(p.steps))return "";
 return p.steps.filter((step:any)=>step?.type==="model_output")
  .flatMap((step:any)=>Array.isArray(step.content)?step.content:[])
  .filter((part:any)=>part?.type==="text"&&typeof part.text==="string")
  .map((part:any)=>part.text).join("\n").trim();
}

export function parseGeminiPlan(payload:unknown):SafePlan {
 const text=extractGeminiText(payload);
 if(!text)throw new Error("Gemini response did not contain model output text.");
 const normalized=text.replace(/^\x60{3}(?:json)?\s*/i,"").replace(/\s*\x60{3}$/,"").trim();
 let decoded:unknown;
 try{decoded=JSON.parse(normalized);}catch{throw new Error("Gemini response was not valid JSON.");}
 if(!decoded||typeof decoded!=="object"||!("tests" in decoded))throw new Error("Gemini response did not contain a tests array.");
 return planSchema.parse((decoded as {tests:unknown}).tests);
}
