const notesBox=get('memoryNotes'),memoryDialog=get('memoryDialog');
function memoryLabel(){
  get('memoryButton').textContent=memory?'Memory attached':savedNotes?'Memory saved':'Project memory';
}
function noteStatus(text){get('memoryStatus').textContent=text;}
function reviewed(){
  const raw=notesBox.value;
  const safe=clean(raw);
  if(!safe||safe.length>4000){noteStatus('Enter up to 4,000 characters.');return;}
  if(safe!==raw.trim()){
    notesBox.value=safe;
    noteStatus('Some text was filtered. Review it and try again.');
    return;
  }
  return safe;
}
get('memoryButton').onclick=()=>{
  const local=desktop&&!portable&&active?.folder&&active.exists;
  get('memoryScope').textContent=local?'Saved locally for '+active.folder+'. Attach notes explicitly to share them.':
    'Export notes as a Markdown file for this project. Import that file when you switch agents.';
  get('saveMemory').hidden=!local;
  get('forgetMemory').hidden=!local||!savedNotes;
  get('detachMemory').hidden=!memory;
  notesBox.value=memory||savedNotes;
  noteStatus('Review for private information before saving or attaching.');
  memoryDialog.showModal();
};
get('cancelMemory').onclick=()=>memoryDialog.close();
get('draftMemory').onclick=()=>{
  if(!selected.size){noteStatus('Select messages first.');return;}
  if(notesBox.value.trim()&&!confirm('Replace the current draft with excerpts from the selected messages?'))return;
  const draft=brief(session.entries.flatMap((entry,i)=>selected.has(i)?[{...entry,number:i+1}]:[]));
  notesBox.value=draft.slice(0,4000);
  noteStatus((draft.length>4000?'Draft shortened. ':'')+'Check the excerpts before saving. Numbers refer to this session.');
};
memoryDialog.onclose=()=>{notesBox.value='';};
get('attachMemory').onclick=()=>{
  const next=reviewed();
  if(!next||!allowReset())return;
  memory=next;memoryDialog.close();render();message();
};
get('detachMemory').onclick=()=>{
  if(!allowReset())return;
  memory='';memoryDialog.close();render();message();
};
get('saveMemory').onclick=()=>{
  const text=reviewed();
  if(!text||!active?.folder||waiting)return;
  if(savedNotes&&text!==savedNotes&&!confirm('Replace the saved project notes on this PC?'))return;
  request('memory',{key:active.key,text});
};
get('forgetMemory').onclick=()=>{
  if(!active?.folder||waiting||!confirm('Delete the saved notes for this folder? Existing preview text and exported files stay unchanged.'))return;
  request('memory',{key:active.key,text:''});
};
get('importMemory').onclick=()=>get('memoryFile').click();
get('memoryFile').onchange=async e=>{
  const f=e.target.files[0];e.target.value='';
  if(!f)return;
  try{
    if(f.size>16000)throw Error();
    const text=new TextDecoder('utf-8',{fatal:true}).decode(await f.arrayBuffer());
    if(text.includes('\0')||text.length>4000)throw Error();
    notesBox.value=clean(text);noteStatus('Imported and filtered. Review before sharing.');
  }catch{noteStatus('Choose UTF-8 text up to 4,000 characters.');}
};
get('exportMemory').onclick=()=>{
  const text=reviewed();
  if(!text)return;
  const url=URL.createObjectURL(new Blob([text],{type:'text/markdown;charset=utf-8'}));
  const link=document.createElement('a');link.href=url;link.download='project-memory.md';link.click();
  setTimeout(()=>URL.revokeObjectURL(url),2000);
  noteStatus('Export requested. Store this file privately.');
};
for(const id of ['smart','full'])get(id).onclick=()=>{
  const next=id==='smart';
  if(smart===next||!allowReset())return;
  smart=next;render();
  message(smart?'Local summary of selected messages. Check source numbers before sending.':'');
};
