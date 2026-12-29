import {readFileSync,writeFileSync} from 'node:fs';
const read=p=>readFileSync(p,'utf8').replace(/\r\n/g,'\n');
const sample={claude:read('examples/claude.jsonl'),codex:read('examples/codex.jsonl')};
const code=[
  "'use strict';",
  'const samples='+JSON.stringify(sample).replaceAll('<','\\u003c')+';',
  read('lib/transfer.mjs').replace(/^export /gm,''),
  read('web/ui.js'), read('web/desktop.js'), 'render(); if(desktop) initDesktop();'
].join('\n');
const page=read('web/page.html')
  .replace('/*STYLE*/',()=>read('web/style.css')+read('web/desktop.css'))
  .replace('/*APP*/',()=>code);
const out='Hatcher-Relay.html';
if(process.argv.includes('--check')) {
  if(read(out)!==page) throw Error('Run npm run build to update '+out);
} else writeFileSync(out,page);
