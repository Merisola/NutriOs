import fs from 'node:fs';
const src = 'legacy/NutriOS (6).html';
const out = 'legacy/NutriOS-export.html';
let html = fs.readFileSync(src, 'utf8');

const card = `<!-- backup-export -->
<div class="card"><div class="eyebrow">BACKUP &amp; MOVE</div><h2 style="margin:5px 0 15px">Export or import your data</h2><p class="muted" style="font-size:12px;margin-top:0">Download a JSON copy before moving to the new Vite app. Export leaves out the MCP token; import keeps the token already stored in this browser.</p><div class="addrow"><button class="btn" onclick="exportData()">⬇ Export backup</button><label class="btn secondary" for="importFile">⬆ Import backup</label><input id="importFile" type="file" accept="application/json,.json" hidden onchange="importData(this)"></div></div>`;

const marker = '</p></div></div></section>';
const idx = html.lastIndexOf(marker);
if (idx === -1) throw new Error('settings end marker not found');
html = html.slice(0, idx) + '</p></div>' + card + '</div></section>' + html.slice(idx + marker.length);

const funcs = `
/* ---- backup export/import (legacy copy) ---- */
function exportData(){
  const data={...S,mcp:{...S.mcp,token:undefined}};
  const a=document.createElement('a');
  a.href=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));
  a.download='nutrios-backup-'+new Date().toISOString().slice(0,10)+'.json';
  a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),1000);
  toast('Backup downloaded. Keep it safe.');
}
function importData(input){
  const f=input.files&&input.files[0];if(!f)return;
  const rd=new FileReader();
  rd.onload=()=>{
    try{
      const incoming=JSON.parse(rd.result);
      if(!incoming||typeof incoming!=='object'||Array.isArray(incoming))throw new Error('bad');
      const token=S.mcp&&S.mcp.token;
      S=Object.assign(seed(),incoming);
      if(token)S.mcp.token=token;
      save();render();toast('Backup imported.');
    }catch(e){toast('That file is not a valid NutriOS backup.')}
    finally{input.value=''}
  };
  rd.readAsText(f);
}
`;
html = html.replace('</script>\n</body>', funcs + '</script>\n</body>');
fs.writeFileSync(out, html);
console.log('wrote', out, html.length);
