'use strict';
const fs=require('node:fs'),path=require('node:path');
const roots=new Set(['START_HERE.md','IDENTITY.md','ROUTING.md','APPROVALS.md','PROJECTS.md','TASKS.md','DECISIONS.md','MASTER_INDEX.md','HANDOVER.md']);
module.exports=function readVault(root){
  if(!root)return [];
  const dir=fs.realpathSync(root);
  const result=[];
  for(const part of ['','01_KNOWLEDGE','02_PROJECTS','03_OPERATIONS']){
    const base=path.join(dir,part);
    if(!fs.existsSync(base)||fs.lstatSync(base).isSymbolicLink())continue;
    for(const e of fs.readdirSync(base,{withFileTypes:true})){
      if(!e.isFile()||!e.name.endsWith('.md')||e.name.startsWith('.')||(!part&&!roots.has(e.name)))continue;
      const file=path.join(base,e.name);
      const stat=fs.lstatSync(file);
      if(!stat.isFile()||stat.size>128000||result.length>=120||fs.realpathSync(file)!==file)continue;
      result.push({title:e.name.slice(0,-3),folder:part,modified:stat.mtime.toISOString(),text:fs.readFileSync(file,'utf8')});
    }
  }
  return result;
};
module.exports.links=function(root){
  if(!root)return [];
  const file=path.join(root,'PKM_LINKS.json');
  if(!fs.existsSync(file))return [];
  const stat=fs.lstatSync(file);
  if(!stat.isFile()||stat.size>100000)throw Error('Invalid links');
  const hosts=['docs.google.com','calendar.google.com','drive.google.com','chatgpt.com','phuketkidsmodel-svg.github.io','github.com'];
  return JSON.parse(fs.readFileSync(file,'utf8')).filter(([title,link])=>{
    if(typeof title!=='string'||typeof link!=='string'||!URL.canParse(link))return false;
    const u=new URL(link);
    return u.protocol==='https:'&&hosts.includes(u.host)&&!u.username&&!u.password;
  });
};
