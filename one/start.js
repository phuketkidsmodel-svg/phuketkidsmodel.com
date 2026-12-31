'use strict';
// Store development state outside the checkout. Never read deployment .env files.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto');
const home=path.join(os.homedir(),'.pkm-one-dev');
fs.mkdirSync(home,{recursive:true,mode:0o700});
process.chdir(home);
const config=path.join(home,'settings.json');
if(!fs.existsSync(config)){
  const key=()=>crypto.randomBytes(48).toString('hex');
  fs.writeFileSync(config,JSON.stringify({session:key(),mfa:key(),sheetId:'',vault:''},null,2),{flag:'wx',mode:0o600});
}
const cfg=JSON.parse(fs.readFileSync(config,'utf8'));
const db=path.join(home,'one.sqlite');
Object.assign(process.env,{NODE_ENV:'development',PKM_ONE_DEV:'1',PORT:'8137',SITE_URL:'http://127.0.0.1:8137',
 DATABASE_PATH:db,UPLOAD_DIR:path.join(home,'uploads'),SESSION_SECRET:cfg.session,MFA_ENCRYPTION_KEY:cfg.mfa,
 PKM_ONE_VAULT:cfg.vault||path.join(home,'PKM_SECOND_BRAIN_2027'),PKM_ONE_SHEET_ID:cfg.sheetId||'',STRIPE_SECRET_KEY:'',STRIPE_WEBHOOK_SECRET:'',TRUST_PROXY:'0',PKM_TALENT_CARD_PROTOTYPE:'0'});
if(process.argv[2]==='setup'){
  const handle=require('../db').openDatabase(db);
  const existing=handle.prepare("SELECT id FROM users WHERE access_role='owner'").get();
  handle.close();
  if(existing)throw Error('Owner already exists. Run node one/start.js');
  require('../scripts/create-owner');
}else{
  if(!fs.existsSync(db))throw Error('Run node one/start.js setup first');
  if(!fs.existsSync(process.env.PKM_ONE_VAULT)&&!cfg.vault)fs.mkdirSync(process.env.PKM_ONE_VAULT,{mode:0o700});
  console.log('PKM ONE DEV: http://127.0.0.1:8137/one/');
  require('../server');
}
