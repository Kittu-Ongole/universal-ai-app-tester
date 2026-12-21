import test from "node:test";
import assert from "node:assert/strict";
import { isPublicAddress,resolvePublicTarget,validateTargetUrl } from "../server/web-checks.js";

test("allows public IPv4 and conservatively rejects IPv6 until CIDR support is complete",()=>{
 assert.equal(isPublicAddress("8.8.8.8"),true);
 assert.equal(isPublicAddress("2606:4700:4700::1111"),false);
});
test("blocks private, loopback, link-local and reserved IPv4",()=>{
 for(const ip of ["10.0.0.1","127.0.0.1","169.254.1.1","172.16.0.1","192.168.1.1","100.64.0.1","224.0.0.1","0.0.0.0"])assert.equal(isPublicAddress(ip),false,ip);
});
test("rejects all IPv6 targets conservatively",()=>{
 for(const ip of ["::","::1","fc00::1","fe80::1","ff02::1","::ffff:127.0.0.1","2001:db8::1","2002::1","2606:4700:4700::1111"])assert.equal(isPublicAddress(ip),false,ip);
});
test("rejects URL credentials, IP literals and local hostnames",()=>{
 for(const url of ["http://127.0.0.1","http://[::1]","http://localhost","http://user:pass@example.com","file:///etc/passwd"])assert.throws(()=>validateTargetUrl(url),undefined,url);
});
test("rejects a hostname if any DNS answer is non-public",async()=>{
 const resolver=async()=>[{address:"93.184.216.34",family:4},{address:"127.0.0.1",family:4}];
 await assert.rejects(()=>resolvePublicTarget("example.com",resolver as never),/private, reserved/);
});
test("pins resolution to the first validated public answer",async()=>{
 const resolver=async()=>[{address:"93.184.216.34",family:4}];
 const result=await resolvePublicTarget("example.com",resolver as never);
 assert.equal(result.address,"93.184.216.34");
 assert.equal(result.family,4);
});

test("allows only standard HTTP and HTTPS ports",()=>{
 assert.equal(validateTargetUrl("http://example.com:80").port,"");
 assert.equal(validateTargetUrl("https://example.com:443").port,"");
 for(const url of ["http://example.com:8080","https://example.com:8443","http://example.com:3000"]) {
  assert.throws(()=>validateTargetUrl(url),/standard HTTP\/HTTPS ports/);
 }
});
