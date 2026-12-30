import {readdirSync, openSync, readSync, closeSync, existsSync, statSync, realpathSync} from 'node:fs';
import {homedir} from 'node:os';
import {join, resolve, delimiter, isAbsolute, relative, sep} from 'node:path';

export function discover(agent, project, home=homedir(), limit=20) {
  const root=agent==='codex' ? join(process.env.CODEX_HOME||join(home,'.codex'),'sessions')
    : join(process.env.CLAUDE_CONFIG_DIR||join(home,'.claude'),'projects');
  const matches=[];
  const files=[];
  function walk(dir,depth) {
    if (depth>4 || files.length>=20000) return;
    let entries;
    try {entries=readdirSync(dir,{withFileTypes:true});} catch {return;}
    for(const entry of entries.sort((a,b)=>b.name.localeCompare(a.name))){
      const path=join(dir,entry.name);
      if(entry.isDirectory() && entry.name!=='subagents') walk(path,depth+1);
      else if(entry.isFile() && entry.name.endsWith('.jsonl')) files.push(path);
      if (files.length>=20000) break;
    }
  }
  walk(root,0);
  const recent=[];
  for(const file of files) {
    try {recent.push({file,mtime:statSync(file).mtimeMs});} catch {}
  }
  const header=Buffer.alloc(131072);
  for (const {file,mtime} of recent.sort((a,b)=>b.mtime-a.mtime).slice(0,500)) {
    if(matches.length>=limit) break;
    let fd;
    try {
      fd=openSync(file,'r');
      const count=readSync(fd,header,0,header.length,0);
      for (const line of header.toString('utf8',0,count).split('\n')) {
        let row;
        try {row=JSON.parse(line);} catch {continue;}
        const cwd=agent==='codex' ? (row?.type==='session_meta' && row.payload?.cwd) : row?.cwd;
        if(typeof cwd!=='string'|| !isAbsolute(cwd)) continue;
        if(!project){
          if(row.isSidechain||row.payload?.source?.subagent) break;
          matches.push({file,folder:cwd,title:row.customTitle||file.split(sep).pop().slice(-18,-6),modified:new Date(mtime).toISOString()});
          break;
        }
        const rel=relative(project,realpathSync(cwd));
        if(rel!=='..' && !rel.startsWith('..'+sep) && !isAbsolute(rel))
          matches.push({file,modified:new Date(mtime).toISOString()});
        break;
      }
    } catch {} finally {if(fd!==undefined) closeSync(fd);}
  }
  return matches;
}

export function executable(agent) {
  const windows=process.platform==='win32';
  for(const directory of (process.env.PATH||'').split(delimiter)){
    if(!isAbsolute(directory)) continue;
    const file=resolve(directory,agent+(windows?'.exe':''));
    if(existsSync(file)&&statSync(file).isFile()) return file;
    if(windows && agent==='codex') {
      const arch=process.arch==='arm64'?'arm64':'x64';
      const triple=(arch==='arm64'?'aarch64':'x86_64')+'-pc-windows-msvc';
      const binary=join(directory,'node_modules','@openai','codex','node_modules','@openai',
        'codex-win32-'+arch,'vendor',triple,'bin','codex.exe');
      if(existsSync(binary)) return binary;
    }
  }
  throw Error('Native '+agent+' executable not found. Use preview and paste the reviewed handoff instead.');
}
