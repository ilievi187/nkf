import {spawn} from "node:child_process";
import {mkdtemp,readFile,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import assert from "node:assert/strict";
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const profile=await mkdtemp(join(tmpdir(),"nkf-ui-"));
const vite=spawn("node",["node_modules/vite/bin/vite.js","preview","--host","127.0.0.1","--port","4189","--strictPort"],{stdio:"ignore"});
const chrome=spawn("chromium",["--headless","--disable-gpu","--no-first-run","--no-default-browser-check","--remote-debugging-port=0","--user-data-dir="+profile,"about:blank"],{stdio:"ignore"});
let ws;
try {
 let port;
 for(let i=0;i<80;i++){try{port=(await readFile(join(profile,"DevToolsActivePort"),"utf8")).split("\n")[0];break;}catch{await sleep(100);}}
 assert(port,"Chromium started");
 const pages=await (await fetch("http://127.0.0.1:"+port+"/json/list")).json();
 ws=new WebSocket(pages.find(x=>x.type==="page").webSocketDebuggerUrl);
 await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j;});
 let id=0;const pending=new Map();
 ws.onmessage=e=>{const msg=JSON.parse(e.data);if(msg.id&&pending.has(msg.id)){const [r,j]=pending.get(msg.id);pending.delete(msg.id);msg.error?j(Error(JSON.stringify(msg.error))):r(msg.result);}};
 const cdp=(method,params={})=>new Promise((r,j)=>{const n=++id;pending.set(n,[r,j]);ws.send(JSON.stringify({id:n,method,params}));});
 await cdp("Page.enable");
 await cdp("Page.addScriptToEvaluateOnNewDocument",{source:`
  const items=[["file10.txt",30,200,"txt"],["file2.txt",10,100,"txt"],["photo.png",20,300,"png"]].map(([name,size,modified_ms,extension])=>({name,size,modified_ms,extension,path:"/fixture/"+name,is_dir:false,is_hidden:false,is_symlink:false}));
  window.__TAURI_INTERNALS__={invoke:async(cmd)=>({get_initial_dir:"/fixture",get_platform:"linux",get_username:"tester",get_default_file_manager_status:false,get_system_places:[],get_network_shares:[],list_directory:items,"plugin:event|listen":1}[cmd]??null),transformCallback:()=>1,unregisterCallback:()=>{}};
  window.__TAURI_EVENT_PLUGIN_INTERNALS__={unregisterListener:()=>{}};
 `});
 for(let i=0;i<40;i++){try{if((await fetch("http://127.0.0.1:4189")).ok)break;}catch{}await sleep(100);}
 await cdp("Page.navigate",{url:"http://127.0.0.1:4189"});
 const evalJS=async(expression)=>{const r=await cdp("Runtime.evaluate",{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(JSON.stringify(r.exceptionDetails));return r.result.value;};
 const wait=async(expression)=>{for(let i=0;i<80;i++){if(await evalJS(expression))return;await sleep(100);}throw Error("Timeout: "+expression+" body="+await evalJS("document.body.innerText.slice(0,500)"));};
 const rows=side=>evalJS(`Array.from(document.querySelector('[aria-label="${side} pane sort by"]').closest('section').querySelectorAll('[data-entry-path]')).map(e=>e.dataset.entryPath.split('/').pop())`);
 const change=(side,key)=>evalJS(`(()=>{const s=document.querySelector('[aria-label="${side} pane sort by"]');s.value='${key}';s.dispatchEvent(new Event('change',{bubbles:true}));})()`);
 const split=()=>evalJS("window.dispatchEvent(new KeyboardEvent('keydown',{key:'F3',bubbles:true}))");
 await wait("document.querySelectorAll('[data-entry-path]').length===3");
 await change("left","modified");
 await wait("document.querySelector('[data-entry-path]').dataset.entryPath.endsWith('photo.png')");
 await split();
 await wait("document.querySelectorAll('[data-entry-path]').length===6");
 await change("right","size");
 await sleep(150);
 assert.deepEqual(await rows("left"),["photo.png","file10.txt","file2.txt"]);
 assert.deepEqual(await rows("right"),["file2.txt","photo.png","file10.txt"]);
 await evalJS("document.querySelector('[aria-label=\"right pane sort by\"]').closest('section').querySelector('[title=\"Switch to Grid View\"]').click()");
 await sleep(150);
 assert.deepEqual(await rows("right"),["file2.txt","photo.png","file10.txt"]);
 await split();await wait("!document.querySelector('[aria-label=\"right pane sort by\"]')");
 await split();await wait("document.querySelectorAll('[data-entry-path]').length===6");
 assert.equal(await evalJS("document.querySelector('[aria-label=\"right pane sort by\"]').value"),"size");
 await cdp("Page.reload");
 await wait("document.querySelectorAll('[data-entry-path]').length===3");
 assert.deepEqual(await rows("left"),["photo.png","file10.txt","file2.txt"]);
 await split();await wait("document.querySelectorAll('[data-entry-path]').length===6");
 assert.deepEqual(await rows("right"),["file2.txt","photo.png","file10.txt"]);
 console.log("Browser UI: independent list/grid sorting, split toggle and reload persistence PASS");
} finally {ws?.close(); chrome.kill(); vite.kill();await sleep(300);await rm(profile,{recursive:true,force:true,maxRetries:4});}
