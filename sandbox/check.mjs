import {readFileSync,writeFileSync} from "node:fs";
import {spawnSync} from "node:child_process";
const files=JSON.parse(readFileSync(0,"utf8"));
for(const name of ["index.html","style.css","script.js"]) writeFileSync("/tmp/"+name,files[name],{flag:"wx"});
// Console errors only reach stderr with logging enabled.
const result=spawnSync("chromium",["--headless","--no-sandbox","--disable-gpu","--disable-dev-shm-usage","--enable-logging=stderr","--v=1","--virtual-time-budget=2000","--dump-dom","file:///tmp/index.html"],{timeout:15000,encoding:"utf8",maxBuffer:4000000});
// A page that never settles (for example an endless loop) is a broken project, not an unavailable sandbox.
if(result.error?.code==="ETIMEDOUT"||result.signal)process.exit(1);
if(result.status!==0)process.exit(2);
if(!/<body[^>]*>[^]*<(main|h1|section)\b/i.test(result.stdout)||/Uncaught \w*(Error|Exception)\b/.test(result.stderr))process.exit(1);
