// Extract verbatim evidence locally. Names in a transcript are never treated as authority.
export function brief(items) {
  const groups=['Goal','Decisions','Errors and blockers','Reported checks','Next steps','Latest update','Recent requests'];
  const bins=groups.map(()=>[]);
  const seen=new Set();
  function add(i,item,value) {
    const s=value.replace(/\s+/g,' ').trim();
    if(!s||seen.has(s))return;
    seen.add(s);
    const line='['+item.number+'] '+(s.length>235?s.slice(0,231)+'…':s);
    bins[i].push(line);
    if(bins[i].length>3)bins[i].shift();
  }
  if(!items.length)return '';
  const goal=items.find(x=>x.role==='Goal'||x.role==='user'||x.role==='Notes');
  if(goal)add(0,goal,goal.text.split('\n')[0]);
  for(const item of items) {
    const text=item.text;
    const sample=text.length>32000?text.slice(0,16000)+'\n'+text.slice(-16000):text;
    let fence=false;
    for(const line of sample.split('\n')){
      if(/^\s*(?:\x60{3}|~~~)/.test(line)){fence=!fence;continue;}
      if(fence)continue;
      for(const sentence of line.split(/(?<=[.!?])\s+/)){
        const s=sentence.trim();
        if(!s)continue;
        if(/(?:\bnext\b|\btodo\b|follow.up|remaining|urmeaz[ăa]|urm[ăa]tor|mai trebuie|de f[ăa]cut)/i.test(s)||item.role==='Proposed next step') add(4,item,s);
        else if(/(?:\berror\b|\bfail(?:ed|ure|s)?\b|block(?:ed|er)|timeout|unresolved|eroare|erori|e[șs]uat|blocat|nu merge)/i.test(s)&&!/\b(?:0|no|zero|fără)\s+(?:errors?|failures?|erori)\b/i.test(s)) add(2,item,s);
        else if(/(?:decid|decision|chose|agreed|we will|we'll|use instead|selected|am ales|am decis|p[ăa]str[ăa]m|folosim|decizie)/i.test(s)||item.role==='Decision') add(1,item,s);
        else if(item.role==='user'&&item!==goal) add(6,item,s);
        else if(/(?:\btests?\b|passed|verified|checked|verificat|teste|trecut|build succeeded)/i.test(s)||item.role==='Reported check') add(3,item,s);
      }
    }
  }
  const last=items.at(-1);
  if(!bins.some(group=>group.some(line=>line.startsWith('['+last.number+'] '))))
    add(5,last,last.text.slice(-420).split('\n').filter(Boolean).at(-1)||'');
  return groups.flatMap((name,i)=>bins[i].length?[name+'\n'+bins[i].map(s=>'> '+s).join('\n')]:[]).join('\n\n');
}

export function cursorTranscript(text){
  if(!/(?:^|\n)(?:#{1,4} +|\*\*)Cursor(?:\*\*)?\s*$/im.test(text))return null;
  let role=null,fence='',block=[];
  const messages=[];
  function flush(){
    if(role&&block.join('').trim())messages.push({role,text:block.join('\n').trim()});
    block=[];
  }
  for(const line of text.split(/\r?\n/)){
    const marker=line.trimStart().match(/^(\x60{3,}|~{3,})/)?.[1];
    if(marker)fence=fence?(marker.startsWith(fence)?'':fence):marker;
    const m=!fence && line.match(/^(?:#{1,4} +|\*\*)(User|Cursor)(?:\*\*)?\s*$/i);
    if(m){flush();role=m[1].toLowerCase()==='user'?'user':'assistant';}
    else if(role)block.push(line);
  }
  flush();
  return messages.some(x=>x.role==='user')?messages:null;
}
