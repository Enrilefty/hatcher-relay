import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {parseSession,compose,agents} from '../lib/transfer.mjs';
import {spawnSync} from 'node:child_process';

for(const name of ['cursor.md','opencode.json','gemini.json']){
  test('review a '+name+' fixture with each other destination',()=>{
    const s=parseSession(readFileSync('examples/'+name,'utf8'));
    assert.equal(s.source,name.split('.')[0]);
    assert.deepEqual(s.entries.map(x=>x.role),['user','assistant']);
    for(const target of Object.keys(agents).filter(a=>a!==s.source)){
      const out=compose({...s,target,smart:true});
      assert.ok(out.prompt.includes(' to '+agents[target]));
      assert.match(out.prompt,/Goal\n> \[1\]/);
      assert.match(out.prompt,/Next steps\n> \[2\]/);
    }
  });
}
test('Cursor transcripts ignore role headings inside code blocks and accept JSONL',()=>{
  const text='**User**\n\nHello\n\n**Cursor**\n\n~~~md\n**User**\n~~~\nDone';
  const s=parseSession(text);
  assert.equal(s.entries.length,2);
  assert.match(s.entries[1].text,/Done/);
  const c=parseSession(JSON.stringify({role:'assistant',message:{content:[{type:'text',text:'Hi'},{type:'tool_result',text:'internal'}]}}));
  assert.equal(c.source,'cursor');
  assert.equal(c.entries[0].text,'Hi');
});
test('Gemini text parts exclude thought and tool records',()=>{
  const s=parseSession(JSON.stringify({type:'gemini',content:[{thought:true,text:'hidden'},{functionResponse:{},text:'internal'},{text:'visible'}]}));
  assert.equal(s.entries[0].text,'visible');
});
test('OpenCode synthetic and tool parts are excluded',()=>{
  const s=parseSession(JSON.stringify({info:{role:'assistant'},parts:[{type:'text',synthetic:true,text:'hidden'},{type:'tool',text:'internal'},{type:'text',text:'visible'}]}));
  assert.equal(s.entries[0].text,'visible');
});
test('brief respects exclusions, memory filtering, source numbers and budget',()=>{
  const entries=[{role:'user',text:'Fix the export.'},{role:'assistant',text:'Never include this'},{role:'assistant',text:'Am decis să păstrăm CSV. Build eșuat. Urmează verificarea.'}];
  const options={entries,source:'codex',target:'gemini',selected:new Set([0,2]),smart:true,memory:'Keep headers.\napi_key=fixture'};
  const out=compose(options);
  assert.match(out.prompt,/Keep headers/);
  assert.doesNotMatch(out.prompt,/Never include|fixture/);
  assert.match(out.prompt,/Decisions\n> \[3\]/);
  assert.match(out.prompt,/Errors and blockers\n> \[3\]/);
  assert.match(out.prompt,/Next steps\n> \[3\]/);
  assert.ok(compose({...options,memory:'a'.repeat(3900),limit:1500}).prompt.length<=1500);
  assert.throws(()=>compose({...options,memory:'a'.repeat(4010)}));
  assert.equal(compose({...options,selected:new Set()}).prompt,'');
});
test('CLI supports smart handoff with an explicit project file',()=>{
  const output=spawnSync(process.execPath,['relay.mjs','preview','examples/cursor.md','--to','gemini','--smart','--memory','examples/memory.md'],{encoding:'utf8'});
  assert.equal(output.status,0,output.stderr);
  assert.match(output.stdout,/Project memory/);
  assert.match(output.stdout,/Smart handoff/);
  assert.match(output.stdout,/from Cursor to Gemini CLI/);
});
