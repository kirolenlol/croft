import {readFileSync,writeFileSync} from "node:fs";
import {spawnSync} from "node:child_process";
const files=JSON.parse(readFileSync(0,"utf8"));
for(const name of ["index.html","style.css","script.js"]) writeFileSync("/tmp/"+name,files[name],{flag:"wx"});
const result=spawnSync("chromium",["--headless","--no-sandbox","--disable-gpu","--disable-dev-shm-usage","--virtual-time-budget=2000","--dump-dom","file:///tmp/index.html"],{timeout:15000,encoding:"utf8",maxBuffer:1000000});
if(result.status!==0)process.exit(2);
if(!/<body[^>]*>[^]*<(main|h1|section)\b/i.test(result.stdout)||/Uncaught (Type|Syntax|Reference)?Error/.test(result.stderr))process.exit(1);
