import express from "express";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { z } from "zod";
import { runSafeWebChecks } from "./web-checks.js";

const app=express();
app.disable("x-powered-by");
app.use(express.json({limit:"32kb"}));
app.use((req,res,next)=>{res.setHeader("X-Content-Type-Options","nosniff");res.setHeader("Referrer-Policy","no-referrer");next();});
const PlanInput=z.object({url:z.string().url().max(2048),goal:z.string().max(500).optional()});
const ApprovedRun=z.object({url:z.string().url().max(2048),approved:z.literal(true)});
const rateBuckets=new Map<string,{count:number;reset:number}>();
function rateLimit(max:number,windowMs:number){return (req:express.Request,res:express.Response,next:express.NextFunction)=>{const key=req.ip||req.socket.remoteAddress||"unknown";const now=Date.now();let bucket=rateBuckets.get(key);if(!bucket||now>bucket.reset){bucket={count:0,reset:now+windowMs};rateBuckets.set(key,bucket);}if(bucket.count>=max){res.setHeader("Retry-After",Math.ceil((bucket.reset-now)/1000));return res.status(429).json({error:"Too many requests. Please try again later."});}bucket.count++;if(rateBuckets.size>10000){for(const [k,v] of rateBuckets)if(now>v.reset)rateBuckets.delete(k);}next();};}
function isPublicHttpUrl(value:string){try{const u=new URL(value);if(!["http:","https:"].includes(u.protocol))return false;const h=u.hostname.toLowerCase();if(h==="localhost"||h.endsWith(".localhost")||h==="::1"||h==="127.0.0.1"||h.startsWith("10.")||h.startsWith("192.168.")||h.startsWith("169.254.")||h.endsWith(".local")||h==="0.0.0.0")return false;const m=h.match(/^172\.(\d+)\./);if(m&&+m[1]>=16&&+m[1]<=31)return false;return true;}catch{return false;}}
const fallback=[{title:"Page availability",steps:["Open the supplied URL","Record the HTTP response and final URL"],priority:"high"},{title:"Page metadata",steps:["Check that the page has a non-empty title","Check that the page declares a viewport"],priority:"medium"},{title:"Navigation review",steps:["List same-origin links for manual review","Do not submit forms or change account data"],priority:"medium"}];
const modelName=()=>process.env.GOOGLE_AI_MODEL||"gemini-helium";
app.get("/api/health",(_req,res)=>res.json({ok:true,service:"uaat-api",aiConfigured:Boolean(process.env.GOOGLE_AI_API_KEY),aiModel:modelName(),api:"Gemini Interactions API",webChecksEnabled:process.env.UAAT_ENABLE_WEB_CHECKS==="true"}));
app.post("/api/plan",rateLimit(20,10*60*1000),async(req,res)=>{const parsed=PlanInput.safeParse(req.body);if(!parsed.success)return res.status(400).json({error:"Provide a valid URL and optional test goal."});if(!isPublicHttpUrl(parsed.data.url))return res.status(400).json({error:"Only public HTTP/HTTPS website URLs are allowed."});
if(!process.env.GOOGLE_AI_API_KEY)return res.json({source:"built-in",model:null,plan:fallback,note:"Add GOOGLE_AI_API_KEY on the server to enable Gemini AI plans."});
try{
 const prompt = JSON.stringify({task:"Generate a safe website test checklist. Never suggest login bypass, destructive actions, credential collection, payments, or load testing.",url:parsed.data.url,goal:parsed.data.goal||"basic smoke testing",requiredOutput:{tests:[{title:"short title",steps:["safe step"],priority:"low|medium|high"}]}});
 const response=await fetch("https://generativelanguage.googleapis.com/v1beta/interactions",{method:"POST",headers:{"Content-Type":"application/json","x-goog-api-key":process.env.GOOGLE_AI_API_KEY},body:JSON.stringify({model:modelName(),input:prompt,store:false,generation_config:{thinking_level:"medium"}}),signal:AbortSignal.timeout(30000)});
 if(!response.ok)throw new Error("Gemini API request failed with status "+response.status);
 const payload:any=await response.json();
 const output=typeof payload.output_text==="string"?payload.output_text:(Array.isArray(payload.steps)?payload.steps.filter((step:any)=>step.type==="model_output").flatMap((step:any)=>Array.isArray(step.content)?step.content:[]).filter((part:any)=>part.type==="text").map((part:any)=>part.text).join("\\n"):"");
 const raw=output.replace(/^```(?:json)?\s*/i,"").replace(/\s*```$/,"").trim();
 const obj=JSON.parse(raw);
 const tests=z.array(z.object({title:z.string().max(100),steps:z.array(z.string().max(240)).max(8),priority:z.enum(["low","medium","high"])})).max(12).parse(obj.tests);
 res.json({source:"gemini",model:payload.model||modelName(),plan:tests});
}catch{
 res.json({source:"built-in",model:null,plan:fallback,note:"Gemini was unavailable or returned an invalid plan; safe built-in checks are shown."});
}
});
app.post("/api/run-web-checks",rateLimit(10,10*60*1000),async(req,res)=>{if(process.env.UAAT_ENABLE_WEB_CHECKS!=="true")return res.status(403).json({error:"Read-only web checks are disabled by default. Enable them only after deployment security review."});const parsed=ApprovedRun.safeParse(req.body);if(!parsed.success)return res.status(400).json({error:"Explicit approval is required."});if(!isPublicHttpUrl(parsed.data.url))return res.status(400).json({error:"Only public HTTP/HTTPS URLs are allowed."});const host=new URL(parsed.data.url).hostname.toLowerCase();const allowed=(process.env.UAAT_ALLOWED_HOSTS||"").split(",").map(x=>x.trim().toLowerCase()).filter(Boolean);if(!allowed.includes(host))return res.status(403).json({error:"This hostname is not in the server allowlist. Configure UAAT_ALLOWED_HOSTS for domains you own or are authorized to test."});try{const report=await runSafeWebChecks(parsed.data.url);res.json(report);}catch{res.status(502).json({error:"Website checks could not be completed."});}});
const distPath=resolve(process.cwd(),"dist");
if(existsSync(distPath)){
 app.use(express.static(distPath,{index:false,fallthrough:true}));
 app.get("*",(req,res,next)=>{if(req.path.startsWith("/api/"))return next();res.sendFile(resolve(distPath,"index.html"),error=>{if(error)next(error);});});
}
const port=Number(process.env.PORT||8787);app.listen(port,"0.0.0.0",()=>console.log("UAAT server listening on "+port));
