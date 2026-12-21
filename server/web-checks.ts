import { lookup } from "node:dns/promises";
import { BlockList, isIP } from "node:net";
import { request as httpRequest } from "node:http";
import { request as httpsRequest } from "node:https";

const blockedV4: Array<[number,number]> = [
 [0x00000000,8],[0x0a000000,8],[0x64400000,10],[0x7f000000,8],
 [0xa9fe0000,16],[0xac100000,12],[0xc0000000,24],[0xc0000200,24],
 [0xc0a80000,16],[0xc6120000,15],[0xc6336400,24],[0xcb007100,24],
 [0xe0000000,4],[0xf0000000,4]
];
function ipv4Number(address:string):number {
 const parts=address.split(".");
 if(parts.length!==4||parts.some(part=>!/^\\d+$/.test(part)||Number(part)>255))return -1;
 return parts.reduce((value,part)=>(value*256+Number(part))>>>0,0);
}
export function isPublicAddress(address:string):boolean {
 if(isIP(address)!==4)return false; // IPv6 is conservatively unsupported until a full CIDR parser is added.
 const value=ipv4Number(address);
 return value>=0&&!blockedV4.some(([network,prefix])=>{
  const mask=prefix===0?0:(0xffffffff << (32-prefix))>>>0;
  return (value&mask)===(network&mask);
 });
}

export function validateTargetUrl(value:string):URL {
 const url=new URL(value);
 if(!["http:","https:"].includes(url.protocol)||url.username||url.password)throw new Error("Only public HTTP/HTTPS URLs without credentials are allowed.");
 if(!url.hostname||url.hostname.includes(":")||url.hostname==="localhost"||url.hostname.endsWith(".localhost")||url.hostname.endsWith(".local")||isIP(url.hostname)!==0)throw new Error("IP literals and local hostnames are not allowed.");
 if(url.port && (!/^\d+$/.test(url.port)||Number(url.port)<1||Number(url.port)>65535))throw new Error("Invalid port.");
 return url;
}

export async function resolvePublicTarget(hostname:string,resolver:typeof lookup=lookup) {
 const answers=await resolver(hostname,{all:true,verbatim:true});
 if(!answers.length||answers.some(answer=>!isPublicAddress(answer.address)))throw new Error("The hostname resolves to a private, reserved or unsupported address.");
 return answers[0];
}

function requestPinned(url:URL,address:string,family:number):Promise<{status:number;headers:Record<string,string|string[]|undefined>;body:string}> {
 return new Promise((resolve,reject)=>{
  const transport=url.protocol==="https:"?httpsRequest:httpRequest;
  const req=transport({
   protocol:url.protocol,hostname:url.hostname,port:url.port||undefined,path:url.pathname+url.search,method:"GET",
   headers:{Host:url.host,"User-Agent":"UAAT-SafeSmokeCheck/0.3","Accept":"text/html"},
   servername:url.protocol==="https:"?url.hostname:undefined,
   lookup:((_hostname:string,_options:unknown,callback:(error:Error|null,address:string,family:number)=>void)=>callback(null,address,family)) as never
  },response=>{
   const chunks:Buffer[]=[];let size=0;
   response.on("data",(chunk:Buffer)=>{size+=chunk.length;if(size>256*1024){req.destroy(new Error("Website response exceeded the 256 KB safety limit."));return;}chunks.push(chunk);});
   response.on("end",()=>resolve({status:response.statusCode||0,headers:response.headers,body:Buffer.concat(chunks).toString("utf8")}));
   response.on("error",reject);
  });
  req.setTimeout(8000,()=>req.destroy(new Error("Website request timed out.")));
  req.on("error",reject);
  req.end();
 });
}

export async function runSafeWebChecks(input:string) {
 const target=validateTargetUrl(input);
 const pinned=await resolvePublicTarget(target.hostname);
 const started=Date.now();
 const response=await requestPinned(target,pinned.address,pinned.family);
 const type=String(response.headers["content-type"]||"");
 const html=type.toLowerCase().includes("text/html")?response.body:"";
 const title=/<title[^>]*>\s*([^<]+)\s*<\/title>/i.exec(html)?.[1]?.trim()||"No title found";
 return {
  url:target.href,checkedAt:new Date().toISOString(),durationMs:Date.now()-started,
  resolvedAddressFamily:pinned.family,
  checks:[
   {name:"HTTP response",status:response.status>=200&&response.status<400?"passed":"warning",detail:"HTTP "+response.status},
   {name:"HTML content type",status:type.toLowerCase().includes("text/html")?"passed":"warning",detail:type||"No content-type header"},
   {name:"Document title",status:title==="No title found"?"warning":"passed",detail:title},
   {name:"Viewport metadata",status:/<meta[^>]+name=["']viewport["']/i.test(html)?"passed":"warning",detail:"Viewport declaration checked"}
  ],
  note:"One read-only GET request to a DNS-validated, pinned public IP. Redirects are not followed. No forms, authentication, crawling or destructive actions."
 };
}
