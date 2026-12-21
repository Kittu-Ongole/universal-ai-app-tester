import express from "express";
import { GoogleGenerativeAI } from "@google/generative-ai";
import { z } from "zod";
import { runSafeWebChecks } from "./web-checks.js";

const app=express();
app.use(express.json({limit:"32kb"}));
app.use((req,res,next)=>{res.setHeader("X-Content-Type-Options","nosniff");res.setHeader("Referrer-Policy","no-referrer");next();});
const PlanInput=z.object({url:z.string().url().max(2048),goal:z.string().max(500).optional()});
const ApprovedRun=z.object({url:z.string().url().max(2048),approved:z.literal(true)});
function isPublicHttpUrl(value:string){try{const u=new URL(value);if(!["http:","https:"].includes(u.protocol))return false;const h=u.hostname.toLowerCase();if(h==="localhost"||h.endsWith(".localhost")||h==="::1"||h==="127.0.0.1"||h.startsWith("10.")||h.startsWith("192.168.")||h.startsWith("169.254.")||h.endsWith(".local")||h==="0.0.0.0")return false;const m=h.match(/^172\.(\d+)\./);if(m&&+m[1]>=16&&+m[1]<=31)return false;return true;}catch{return false;}}
app.get("/api/health",(_req,res)=>res.json({ok:true,service:"uaat-api",aiConfigured:Boolean(process.env.GOOGLE_AI_API_KEY)}));
app.post("/api/plan",async(req,res)=>{const parsed=PlanInput.safeParse(req.body);if(!parsed.success)return res.status(400).json({error:"Provide a valid URL and optional test goal."});if(!isPublicHttpUrl(parsed.data.url))return res.status(400).json({error:"Only public HTTP/HTTPS website URLs are allowed."});
const fallback=[{title:"Page availability",steps:["Open the supplied URL","Record the HTTP response and final URL"],priority:"high"},{title:"Page metadata",steps:["Check that the page has a non-empty title","Check that the page declares a viewport"],priority:"medium"},{title:"Navigation review",steps:["List same-origin links for manual review","Do not submit forms or change account data"],priority:"medium"}];
if(!process.env.GOOGLE_AI_API_KEY)return res.json({source:"built-in",plan:fallback,note:"Add GOOGLE_AI_API_KEY on the server to enable AI-generated plans."});
try{const genAI=new GoogleGenerativeAI(process.env.GOOGLE_AI_API_KEY);const model=genAI.getGenerativeModel({model:process.env.GOOGLE_AI_MODEL||"gemini-1.5-flash"});const prompt="Create a safe website test checklist. Never suggest login bypass, destructive actions, credential collection, payments, or load testing. Return JSON only: {tests:[{title:string,steps:string[],priority:'low'|'medium'|'high'}]}. URL: "+parsed.data.url+" Goal: "+(parsed.data.goal||"basic smoke testing");const result=await model.generateContent(prompt);const raw=result.response.text().replace(/```json|\`\`\`/g,"").trim();const obj=JSON.parse(raw);const tests=z.array(z.object({title:z.string().max(100),steps:z.array(z.string().max(240)).max(8),priority:z.enum(["low","medium","high"])})).max(12).parse(obj.tests);res.json({source:"gemini",plan:tests});}catch{res.json({source:"built-in",plan:fallback,note:"AI generation was unavailable; showing safe built-in checks."});}
});
app.post("/api/run-web-checks",async(req,res)=>{const parsed=ApprovedRun.safeParse(req.body);if(!parsed.success)return res.status(400).json({error:"Explicit approval is required."});if(!isPublicHttpUrl(parsed.data.url))return res.status(400).json({error:"Only public HTTP/HTTPS URLs are allowed."});try{const report=await runSafeWebChecks(parsed.data.url);res.json(report);}catch{res.status(502).json({error:"Website checks could not be completed."});}});
const port=Number(process.env.PORT||8787);app.listen(port,"0.0.0.0",()=>console.log("UAAT API listening on "+port));