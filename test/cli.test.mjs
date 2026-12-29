import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync,execFileSync} from 'node:child_process';
import {mkdtempSync,writeFileSync,mkdirSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {resolve,join} from 'node:path';

const app=resolve('relay.mjs');
const demo=resolve('examples/claude.jsonl');
function run(args,{cwd=process.cwd(),env={},status=0}={}) {
  const cmd=spawnSync(process.execPath,[app,...args],{cwd,encoding:'utf8',env:{...process.env,...env}});
  assert.equal(cmd.status,status,cmd.stderr);
  return cmd;
}
function project(t) {
  const dir=mkdtempSync(join(tmpdir(),'relay test '));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const cwd=join(dir,'checkout');
  mkdirSync(cwd);
  const git=(...args)=>execFileSync('git',['-c','user.name=Test','-c','user.email=test@example.org',
    '-c','commit.gpgSign=false','-c','core.hooksPath='+join(dir,'empty'),...args],{cwd});
  git('init','-qb','main');
  git('commit','--allow-empty','-qm','initial');
  return {dir,cwd};
}
test('select messages by number',()=>{
  const listing=JSON.parse(run(['preview',demo,'--list-messages']).stdout);
  assert.equal(listing.length,4);
  const preview=run(['preview',demo,'--select','1,4']).stdout;
  assert.match(preview,/browser test still fails/);
  assert.doesNotMatch(preview,/download handler/);
});

test('fail on ambiguous input, invalid source, option or message',()=>{
  for(const args of [['--from','codex'],['--to','claude'],['--select','99'],['--select','0'],['--unknown']])
    run(['preview',demo,...args],{status:2});
});

test('exclusive prompt file and no overwrite',t=>{
  const {dir}=project(t);
  const out=join(dir,'context.md');
  run(['preview',demo,'--out',out]);
  run(['preview',demo,'--out',out],{status:2});
  assert.match(readFileSync(out,'utf8'),/to Codex/);
});

test('launch cannot be confirmed by piping text',()=>{
  const r=spawnSync(process.execPath,[app,'start',demo,'--to','codex'],{input:'SEND\n',encoding:'utf8'});
  assert.equal(r.status,2);
  assert.match(r.stderr,/interactive terminal/);
});

test('save, check, attach two workflow candidates and catch drift',t=>{
  const {dir,cwd}=project(t);
  const out=join(dir,'saved'),file=join(out,'handoff.json');
  run(['save',resolve('examples/task.json'),'--out',out],{cwd});
  const args=['check',file,'--runs',resolve('examples/runs.json')];
  const initial=JSON.parse(run(args,{cwd}).stdout);
  assert.equal(initial.workspace,'matched');
  assert.equal(initial.github.identity,'ambiguous');
  writeFileSync(join(cwd,'new.txt'),'changed');
  const modified=JSON.parse(run(args,{cwd}).stdout);
  assert.deepEqual(modified.changes,['localFiles']);
  const report=run(['preview',file,'--from','claude','--runs',resolve('examples/runs.json')],{cwd});
  assert.match(report.stdout,/Workspace changed/);
  assert.match(report.stdout,/ambiguous/);
  const blocked=run(['start',file,'--to','codex'],{cwd,status:2});
  assert.match(blocked.stderr,/Workspace changed/);
});

for (const agent of ['claude','codex']) test(agent+' discovery checks project paths and never prints text',t=>{
  const {cwd,dir}=project(t);
  const home=join(dir,'profile'),folder=join(home,agent==='codex'?'sessions':'projects','nested');
  mkdirSync(folder,{recursive:true});
  for(const [name,path] of [['match',cwd],['other',dir]]){
    const row=agent==='codex'?{type:'session_meta',payload:{cwd:path}}:{type:'user',cwd:path};
    writeFileSync(join(folder,name+'.jsonl'),JSON.stringify({...row,message:'do not print'}));
  }
  const r=run(['list','--from',agent],{cwd,env:{CODEX_HOME:home,CLAUDE_CONFIG_DIR:home}});
  const found=JSON.parse(r.stdout);
  assert.equal(found.length,1);
  assert.match(found[0].file,/match\.jsonl$/);
  assert.doesNotMatch(r.stdout,/do not print/);
});
