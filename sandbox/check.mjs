import {readFileSync,writeFileSync} from "node:fs";
import {spawnSync} from "node:child_process";
const files=JSON.parse(readFileSync(0,"utf8"));
for(const name of ["index.html","style.css","script.js"]) writeFileSync("/tmp/"+name,files[name],{flag:"wx"});
// Console errors only reach stderr with logging enabled.
const result=spawnSync("chromium",["--headless","--no-sandbox","--disable-gpu","--disable-dev-shm-usage","--enable-logging=stderr","--virtual-time-budget=2000","--dump-dom","file:///tmp/index.html"],{timeout:15000,encoding:"utf8",maxBuffer:4000000});
// A page that never settles (for example an endless loop) is a broken project, not an unavailable sandbox.
// Say why on stderr, so a failure can be diagnosed; the exit code is the verdict.
const fail=(why)=>{console.error("check: "+why);process.exit(1)};
if(result.error?.code==="ETIMEDOUT"){console.error(String(result.stderr).slice(-1500));fail("page did not settle in time")}
if(result.status!==0||result.error){console.error("check: chromium exited "+result.status+" "+(result.error?.message??"")+"\n"+String(result.stderr).slice(-1500));process.exit(2)}
if(!/<body[^>]*>[^]*<(main|h1|section)\b/i.test(result.stdout))fail("no main, h1 or section in the rendered page");
const uncaught=String(result.stderr).match(/.*Uncaught \w*(Error|Exception)\b.*/);
if(uncaught)fail("uncaught error: "+uncaught[0].slice(0,300));
