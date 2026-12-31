'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const html=fs.readFileSync(path.join(__dirname,'../studio/index.html'),'utf8');
test('Studio is explicitly marked demo-only and does not request live API',()=>{
 assert.match(html,/data-pkm-release="studio-demo-only"/);
 assert.match(html,/localStorage\.getItem\(KEY\)/);
 assert.match(html,/localStorage\.setItem\(KEY/);
 assert.doesNotMatch(html,/fetch\s*\(|XMLHttpRequest|WebSocket|stripe\.com|\/api\//i);
});
test('Studio supports mobile viewport and CRUD/search/status controls',()=>{
 for(const id of ['add','search','filter','items','editor','task-form','task-title','task-status','reset'])assert.match(html,new RegExp('id="'+id+'"'));
 assert.match(html,/name="viewport"/);
 assert.match(html,/addEventListener\('submit'/);
 assert.match(html,/addEventListener\('click'/);
 assert.match(html,/addEventListener\('input',render\)/);
});
test('Studio renders user-provided strings as text rather than HTML',()=>{
 assert.match(html,/n\.textContent=text/);
 assert.match(html,/root\.replaceChildren\(\)/);
 assert.doesNotMatch(html,/innerHTML\s*=/);
});
