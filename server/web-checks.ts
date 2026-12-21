import { lookup } from "node:dns/promises";
import { BlockList, isIP } from "node:net";
import { request as httpRequest } from "node:http";
import { request as httpsRequest } from "node:https";

const blocked = new BlockList();
for (const [subnet, prefix] of [
  ["0.0.0.0",8],["10.0.0.0",8],["100.64.0.0",10],["127.0.0.0",8],
  ["169.254.0.0",16],["172.16.0.0",12],["192.0.0.0",24],["192.0.2.0",24],
  ["192.168.0.0",16],["198.18.0.0",15],["198.51.100.0",24],
  ["203.0.113.0",24],["224.0.0.0",4],["240.0.0.0",4]
] as const) blocked.addSubnet(subnet,prefix,"ipv4");
for (const [subnet,prefix] of [
  ["::",128],["::1",128],["fc00::",7],["fe80::",10],["ff00::",8],
  ["::ffff:0:0",96],["2001:db8::",32],["2001::",23],["2002::",16]
] as const) blocked.addSubnet(subnet,prefix,"ipv6");

export function isPublicAddress(address:string):boolean {
 const family=isIP(address);
 if(family===4)return !blocked.check(address,"ipv4");
 // Conservative IPv6 policy: only global-unicast 2000::/3 is eligible,
 // excluding special-use, transition and mapped ranges above.
 if(family!==6)return false;
 const firstHextet=Number.parseInt(address.split(":")[0]||"0",16);
 if(!Number.isInteger(firstHextet)||firstHextet<0x2000||firstHextet>0x3fff)return false;
 return !blocked.check(address,"ipv6");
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
