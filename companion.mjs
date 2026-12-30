import {createServer} from 'node:http';
import {randomBytes} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {spawn} from 'node:child_process';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {library} from './lib/library.mjs';
import {summarize} from './lib/model.mjs';

export async function companion(run=summarize,handle=library()) {
  const path='/'+randomBytes(24).toString('hex')+'/';
  const page=readFileSync(new URL('./Hatcher-Relay.html',import.meta.url),'utf8')
    .replace('<html lang="en">','<html lang="en" data-desktop="portable">')
    .replace("connect-src 'none'","connect-src 'self'")
    .replace('/*COMPANION*/',()=>{
      return "window.relayRequest=async payload=>{try{const r=await fetch('./library',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload),redirect:'error'});if(!r.ok)throw Error();receive({data:await r.json()});}catch{receive({data:{kind:'error',error:'Check the file, project, CLI and terminal. Refresh sessions to retry.'}});}};window.relayModel=async payload=>{const r=await fetch('./summary',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload),redirect:'error'});if(!r.ok)throw Error();return (await r.json()).summary;};";
    });
  let origin,busy=false;
  const server=createServer(async(req,res)=>{
    const end=(status,body='')=>{res.writeHead(status);res.end(body);};
    res.setHeader('Cache-Control','no-store');
    res.setHeader('Referrer-Policy','no-referrer');
    res.setHeader('X-Frame-Options','DENY');
    res.setHeader('X-Content-Type-Options','nosniff');
    if('http://'+req.headers.host!==origin)return end(403);
    if(req.url===path&&req.method==='GET'){
      res.setHeader('Content-Type','text/html; charset=utf-8');
      return end(200,page);
    }
    if(![path+'summary',path+'library'].includes(req.url)||req.method!=='POST')return end(404);
    if(req.headers.origin!==origin||req.headers['content-type']!=='application/json')return end(403);
    if(busy)return end(429);
    busy=true;
    try{
      let length=0;
      const chunks=[];
      for await(const chunk of req){
        length+=chunk.length;
        if(length>400000)return end(413);
        chunks.push(chunk);
      }
      const payload=JSON.parse(Buffer.concat(chunks).toString('utf8'));
      if(req.url===path+'library'){
        res.setHeader('Content-Type','application/json');
        return end(200,JSON.stringify(await handle(payload)));
      }
      const {model,preview}=payload;
      const summary=await run(model,preview);
      res.setHeader('Content-Type','application/json');
      end(200,JSON.stringify({summary}));
    }catch{end(400);}finally{busy=false;}
  });
  server.requestTimeout=15000;
  await new Promise((ok,fail)=>server.once('error',fail).listen(0,'127.0.0.1',ok));
  origin='http://127.0.0.1:'+server.address().port;
  return {server,url:origin+path};
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const {url}=await companion();
  console.log('Open Relay on this computer\n'+url+'\nPress Ctrl+C to stop.');
  if(!process.argv.includes('--no-open')){
    const open=spawn(process.platform==='darwin'?'open':'xdg-open',[url],{stdio:'ignore'});
    open.on('error',()=>console.log('Open the link above in your browser.'));
  }
}
