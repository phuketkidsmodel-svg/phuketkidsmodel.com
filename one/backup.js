'use strict';
const fs=require('node:fs'),path=require('node:path'),Database=require('better-sqlite3');
function verify(file){
  const db=new Database(file,{readonly:true,fileMustExist:true});
  try{
    if(db.pragma('integrity_check',{simple:true})!=='ok'||db.pragma('foreign_key_check').length)
      throw Error('Database verification failed');
    for(const t of ['users','one_work','one_history','audit_logs'])db.prepare('SELECT count(*) FROM '+t).get();
  }finally{db.close()}
}
async function backup(file){
  const folder=path.join(path.dirname(file),'backups');
  fs.mkdirSync(folder,{recursive:true,mode:0o700});
  const dest=path.join(folder,'one-'+Date.now()+'.sqlite');
  const db=new Database(file,{readonly:true,fileMustExist:true});
  try{await db.backup(dest);verify(dest);return dest}finally{db.close()}
}
function restoreCopy(file,dir){
  verify(file);
  fs.mkdirSync(dir,{mode:0o700});
  const dest=path.join(dir,'one.sqlite');
  fs.copyFileSync(file,dest,fs.constants.COPYFILE_EXCL);
  verify(dest);return dest;
}
module.exports={verify,backup,restoreCopy};
if(require.main===module){
  const home=path.join(require('node:os').homedir(),'.pkm-one-dev');
  if(process.argv[2]==='restore-copy'&&process.argv[3]&&process.argv[4])
    console.log(restoreCopy(process.argv[3],process.argv[4]));
  else if(process.argv.length===2)backup(path.join(home,'one.sqlite')).then(console.log);
  else throw Error('Use backup.js or backup.js restore-copy <backup> <new-directory>');
}
