import fs from 'node:fs';
import path from 'node:path';
const mode=process.argv[2], token=process.env.LIFE_OS_WORKER_TOKEN;
const control=process.env.LIFE_OS_CONTROL_DIR;
if(!['app','ai'].includes(mode)||!token||!control)throw new Error('Use Start-LifeOS.cmd to start this worker.');
const stopFile=path.join(control,mode+'.stop'),stateFile=path.join(control,mode+'.json');
const timer=setInterval(()=>{
  if(!fs.existsSync(stopFile))return;
  let request;try{request=JSON.parse(fs.readFileSync(stopFile,'utf8'));}catch{return;}
  if(request.token!==token)return;
  clearInterval(timer);fs.rmSync(stopFile,{force:true});process.emit('SIGTERM');
},250);
process.once('exit',()=>{try{if(JSON.parse(fs.readFileSync(stateFile,'utf8')).token===token)fs.rmSync(stateFile,{force:true});}catch{}});
try {await import(mode==='app'?'../../server/index.js':'../llm/server.mjs');}
catch(error){clearInterval(timer);console.error(error);process.exitCode=1;}
