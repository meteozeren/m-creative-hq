const $=id=>document.getElementById(id);
const E=(tag,cls,text)=>{const el=document.createElement(tag);if(cls)el.className=cls;if(text!==undefined)el.textContent=text;return el};
const empty=t=>E('p','fine',t);
const btn=(text,fn,cls='outline')=>{const b=E('button',cls,text);b.type='button';b.onclick=fn;return b};
const opt=(value,label)=>{const o=E('option','',label);o.value=value;return o};
const fmt=t=>t?new Date(t).toLocaleString([], {dateStyle:'short',timeStyle:'short'}):'';
const brief=(s,n=100)=>String(s||'').length>n?String(s).slice(0,n)+'…':String(s||'');
const state={token:'',health:null,data:{projects:[],runs:[],memory:[],tasks:[]},project:'',run:null,tab:'projects',busy:false,stopping:false,roster:[],manifest:null,onBusy:null,onRefresh:null,result:null};
const role=id=>state.manifest?.agent_positions.find(a=>a.agent_id===id)?.role||id;
const project=id=>state.data.projects.find(p=>p.id===id);
const ready=()=>state.health?.database==='ready';
function status(message,error=false){const el=$('opsStatus');el.hidden=!message;el.textContent=message||'';el.classList.toggle('errorStatus',error)}
async function api(action,payload={}){
 if(!state.token)throw Error('Enter your HQ access token and connect.');
 const response=await fetch('/api/hq19-agent',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+state.token},body:JSON.stringify({action,...payload})});
 let data;try{data=await response.json()}catch{throw Error('V19 API is not deployed. Upload api/hq19-agent.js, then redeploy Vercel.')}
 if(!response.ok){if(response.status===401){state.health=null;state.token='';renderGate();}throw Error(data.error||'HQ request failed.')}
 return data;
}
function options(el,items,value,placeholder){const old=value??el.value;el.replaceChildren(...(placeholder!==undefined?[opt('',placeholder)]:[]),...items.map(([v,t])=>opt(v,t)));el.value=Array.from(el.options).some(o=>o.value===old)?old:(placeholder!==undefined?'':el.options[0]?.value||'')}
function projectOptions(){return state.data.projects.map(p=>[p.id,p.name])}
function allRoles(){return state.manifest.agent_positions.map(a=>[a.agent_id,String(a.floor).padStart(2,'0')+' · '+a.role])}
function updateSelectors(){
 if(state.project&&!project(state.project))state.project='';
 options($('agentProject'),projectOptions(),state.project,'General assignment');
 options($('runProject'),projectOptions(),state.project,'Choose a project');
 options($('memoryProject'),projectOptions(),state.project,'Choose a project');
 options($('memoryEmployee'),allRoles(),$('memoryEmployee').value,'Choose an employee');
 $('agentProject').disabled=!ready();$('agentMemoryStatus').textContent=ready()?'Uses approved company, project and employee memory. Output is saved to history.':'Cloud memory is not connected. General assignments can run without persistent history.';
}
function renderGate(){
 const h=state.health;
 $('opsConnectionInfo').textContent=h?(h.database==='ready'?'Cloud memory connected · '+h.dailyUsed+'/'+h.dailyLimit+' AI calls today (UTC)':h.database==='missing'?'AI '+(h.aiConfigured?'configured':'not configured')+' · Add Supabase for persistent memory':'Database not ready · check setup'):'Not connected';
 $('opsGate').hidden=ready();
 if(h&&!ready()){$('opsGate').replaceChildren(E('h3','','Connect cloud memory'),E('p','fine','General specialized assignments can use the existing AI configuration. To enable projects, collaboration and cross-device memory, create a Supabase project, run the included SQL, and configure the server-only environment variables.'));}
 else if(!h){$('opsGate').replaceChildren(E('h3','','Connect to your company'),E('p','fine','Enter the existing HQ access token to open the private project workspace.'));}
 for(const p of document.querySelectorAll('[data-pane]'))p.hidden=!ready()||p.dataset.pane!==state.tab;
 for(const b of document.querySelectorAll('[data-tab]'))b.classList.toggle('active',b.dataset.tab===state.tab);
 updateSelectors();
}
async function refresh(){if(!ready())return;state.data=await api('state');renderAll();state.onRefresh?.(state.data.tasks)}
function renderAll(){renderGate();renderProjects();renderRuns();renderMemory();renderHistory()}
function chooseProject(id){if(state.busy)return;state.project=id;state.run=null;renderAll();renderRun(null)}
function renderProjects(){
 const list=$('projectList');list.replaceChildren();
 if(!state.data.projects.length)list.append(empty('No projects yet. Create your first brief.'));
 for(const p of state.data.projects){const b=E('button','opsItem'+(p.id===state.project?' selected':''));b.type='button';b.append(E('strong','',p.name),E('small','',brief(p.brief,130)));b.onclick=()=>chooseProject(p.id);list.append(b)}
 const box=$('projectDetails');box.replaceChildren();const p=project(state.project);box.hidden=!p;if(!p)return;
 box.append(E('h3','',p.name),E('p','fine',p.brief));const a=E('div','opsItemActions');a.append(btn('Build team workflow',()=>{setTab('workflows')}),btn('Delete project',async()=>{if(!confirm('Delete this project, its workflows, tasks and project memories? This cannot be undone.'))return;await guarded(async()=>{await api('project.delete',{id:p.id});state.project='';state.run=null;renderRun(null);await refresh();status('Project deleted.');})}));box.append(a);
}
function setTab(tab){state.tab=tab;renderGate();if(tab==='workflows')renderRuns();if(tab==='history')renderHistory();if(tab==='memory')renderMemory();}
function renderRoster(){const list=$('rosterRows');list.replaceChildren();state.roster.forEach((id,i)=>{const row=E('div','rosterRow');row.append(E('span','',String(i+1)));const select=E('select');select.setAttribute('aria-label','Employee '+(i+1));options(select,allRoles(),id,'Choose employee');select.onchange=()=>{state.roster[i]=select.value};row.append(select);if(state.roster.length>2)row.append(btn('×',()=>{state.roster.splice(i,1);renderRoster()}));list.append(row)});$('addStep').disabled=state.roster.length>=5}
function renderRuns(){
 const list=$('runList');list.replaceChildren();const runs=state.data.runs.filter(r=>!state.project||r.project_id===state.project);if(!runs.length)list.append(empty('No saved workflows for this project.'));
 for(const r of runs){const b=E('button','opsItem'+(state.run?.run?.id===r.id?' selected':''));b.type='button';b.append(E('strong','',brief(r.goal,75)),E('small','',r.roster.map(role).join(' → ')));b.onclick=()=>guarded(async()=>{state.project=r.project_id;state.run=await api('run.get',{id:r.id});renderAll();renderRun(state.run)});list.append(b)}
}
function statusPill(status){return E('span','statusPill '+status,status)}
function renderRun(s){
 const el=$('runDetails');el.hidden=!s;if(!s)return;state.run=s;$('runTitle').textContent=brief(s.run.goal,100);$('runProgress').textContent=s.next+' of '+s.run.roster.length+' employees completed'+(s.complete?' · Ready for CEO review':'');
 $('runNext').disabled=state.busy||s.complete;$('runAll').disabled=state.busy||s.complete;$('runStop').hidden=!state.busy;
 const list=$('runSteps');list.replaceChildren();
 s.run.roster.forEach((id,i)=>{const t=s.tasks.find(t=>t.step_no===i);const box=E('article','opsItem');box.append(E('strong','',(i+1)+'. '+role(id)),statusPill(t?.status||'queued'));if(t?.error)box.append(E('p','fine',t.error));if(t?.output){const details=E('details');const summ=E('summary','fine','View deliverable');details.append(summ,E('pre','runOutput',t.output));if(i===s.run.roster.length-1&&s.complete)details.open=true;box.append(details);const actions=E('div','opsItemActions');actions.append(btn('Save as memory draft',()=>prefillMemory({title:role(id)+' workflow decision',content:t.output,scope:'project',project_id:s.run.project_id})),btn('Copy',()=>copy(t.output)));box.append(actions)}list.append(box)});
}
async function runSteps(all){
 if(state.busy||!state.run||state.run.complete)return;const remaining=state.run.run.roster.length-state.run.next;if(all&&!confirm('Run '+remaining+' remaining employee steps? This makes up to '+remaining+' paid AI requests.'))return;
 state.busy=true;state.stopping=false;renderRun(state.run);
 try{
  do{const s=state.run,id=s.run.roster[s.next];state.onBusy?.(id,true);status('Working: '+role(id)+' · step '+(s.next+1)+'/'+s.run.roster.length);
   try{state.run=await api('run.step',{id:s.run.id,step:s.next})}finally{state.onBusy?.(id,false)}
   renderRun(state.run);await refresh();
  }while(all&&!state.stopping&&!state.run.complete);
  status(state.run.complete?'Team workflow completed. Review the final employee’s deliverable.':state.stopping?'Paused. Completed steps are saved.':'Step completed. Ready for the next employee.');
 }catch(e){status(e.message,true);try{state.run=await api('run.get',{id:state.run.run.id});await refresh()}catch{}}
 finally{state.busy=false;renderRun(state.run);try{state.health=await api('health');renderGate()}catch{}}
}
function scopeLabel(m){return m.scope==='company'?'Company':m.scope==='employee'?'Employee · '+role(m.agent_id):'Project · '+(project(m.project_id)?.name||'Project')}
function renderMemory(){const list=$('memoryList');list.replaceChildren();const filter=$('memoryFilter').value;const mem=state.data.memory.filter(m=>filter==='all'||m.scope===filter);if(!mem.length)list.append(empty('No approved memories in this scope.'));
 for(const m of mem){const box=E('article','opsItem');box.append(E('strong','',m.title),E('small','',scopeLabel(m)+' · '+fmt(m.created_at)),E('p','',m.content));box.append(E('div','opsItemActions'));box.lastChild.append(btn('Delete',async()=>{if(!confirm('Remove this memory from future agent context?'))return;await guarded(async()=>{await api('memory.delete',{id:m.id});await refresh();status('Memory deleted.')})}));list.append(box)}
}
function renderHistory(){const list=$('historyList');list.replaceChildren();if(!state.data.tasks.length)list.append(empty('No saved employee assignments.'));
 for(const t of state.data.tasks){const b=E('button','opsItem');b.type='button';b.append(E('strong','',role(t.agent_id)),E('small','',brief(t.assignment,100)),statusPill(t.status),E('small','',fmt(t.created_at)));b.onclick=()=>guarded(async()=>{const d=await api('task.get',{id:t.id});showHistory(d.task)});list.append(b)}
}
function showHistory(t){const detail=$('historyDetail');detail.replaceChildren(E('h3','',role(t.agent_id)),statusPill(t.status),E('p','fine',t.assignment));if(t.output)detail.append(E('pre','',t.output));if(t.error)detail.append(E('p','fine',t.error));const actions=E('div','opsItemActions');
 if(t.output)actions.append(btn('Copy',()=>copy(t.output)),btn('Review & save to memory',()=>prefillMemory({title:role(t.agent_id)+' work',content:t.output,scope:t.project_id?'project':'employee',project_id:t.project_id,agent_id:t.agent_id})));
 if(!t.run_id&&['failed','queued','running'].includes(t.status))actions.append(btn('Retry / refresh task',()=>guarded(async()=>{state.onBusy?.(t.agent_id,true);try{const data=await api('task.run',{id:t.id,agent_id:t.agent_id,assignment:t.assignment,project_id:t.project_id});showHistory(data.task);await refresh()}finally{state.onBusy?.(t.agent_id,false)}})));
 detail.append(actions)
}
async function copy(text){try{await navigator.clipboard.writeText(text);status('Copied.')}catch{status('Clipboard access unavailable. Select the output text to copy it.',true)}}
function scopeChanged(){$('memoryEmployeeWrap').hidden=$('memoryScope').value!=='employee';$('memoryProjectWrap').hidden=$('memoryScope').value!=='project'}
export function prefillMemory({title,content,scope,project_id,agent_id}){if($('agentDialog').open)$('agentDialog').close();if(!$('opsDialog').open)openOps();setTab('memory');$('memoryScope').value=scope||'company';scopeChanged();$('memoryTitle').value=brief(title,120);$('memoryContent').value=String(content||'').slice(0,6000);if(project_id)$('memoryProject').value=project_id;if(agent_id)$('memoryEmployee').value=agent_id;status('Review and edit this draft before saving it as approved memory.');}
async function guarded(fn){if(state.busy){status('Finish or stop the current workflow first.');return}try{await fn()}catch(e){status(e.message,true)}}
async function connect(token){
 const clean=String(token||'').trim();if(!clean)throw Error('Enter your existing HQ access token.');
 if(clean!==state.token){state.data={projects:[],runs:[],tasks:[],memory:[]};state.project='';state.run=null;state.health=null;state.token=clean;}
 $('opsToken').value=state.token;state.health=await api('health');renderGate();if(ready()){await refresh();status('Connected to private company memory.')}else status(state.health.database==='missing'?'Cloud memory not configured yet. General assignments remain available.':'Database could not be reached. Check the setup instructions.',true);
 return state.health;
}
function openOps(){if(!$('opsDialog').open)$('opsDialog').showModal();$('opsToken').value=state.token;renderAll();renderRun(state.run);}
export function getToken(){return state.token}
export function openOperations(tab){openOps();if(tab)setTab(tab)}
export function showAgentProject() {updateSelectors();return state.project}
export async function runIndividual(agent,assignment,token){
 if(!state.health||state.token!==token)await connect(token);
 const project_id=ready()?($('agentProject').value||null):null;
 const id=crypto.randomUUID();state.onBusy?.(agent.agent_id,true);
 try{const r=await api('task.run',{id,agent_id:agent.agent_id,assignment,project_id});state.result=r.task;
  if(ready()){try{await refresh();state.health=await api('health');renderGate()}catch{}}
  return r;
 }finally{state.onBusy?.(agent.agent_id,false)}
}
export function initOperations(manifest,onBusy,onRefresh){
 state.manifest=manifest;state.onBusy=onBusy;state.onRefresh=onRefresh;state.roster=['agency_creative_director','agency_art_director'];
 $('opsOpen').onclick=()=>openOps();$('opsClose').onclick=()=>{if(!state.busy)$('opsDialog').close();else status('Finish or stop the current workflow first.')};$('opsDialog').addEventListener('cancel',e=>{if(state.busy)e.preventDefault()});
 $('opsConnect').onclick=()=>guarded(async()=>{$('opsConnect').disabled=true;status('Connecting…');try{await connect($('opsToken').value)}finally{$('opsConnect').disabled=false}});
 for(const b of document.querySelectorAll('[data-tab]'))b.onclick=()=>setTab(b.dataset.tab);
 $('agentProject').onchange=()=>{state.project=$('agentProject').value;};
 $('projectForm').onsubmit=e=>{e.preventDefault();guarded(async()=>{const x=await api('project.create',{name:$('newProjectName').value,brief:$('newProjectBrief').value});state.project=x.project.id;$('projectForm').reset();await refresh();status('Project created.')})};
 $('runProject').onchange=()=>chooseProject($('runProject').value);
 $('addStep').onclick=()=>{if(state.roster.length<5){state.roster.push('');renderRoster()}};
 $('runForm').onsubmit=e=>{e.preventDefault();guarded(async()=>{if(state.roster.some(x=>!x))throw Error('Choose every employee.');if(new Set(state.roster).size!==state.roster.length)throw Error('Choose each employee only once.');const x=await api('run.create',{project_id:$('runProject').value,goal:$('runGoal').value,roster:state.roster});state.run=await api('run.get',{id:x.run.id});await refresh();renderRun(state.run);status('Workflow saved. No AI calls made yet.')})};
 $('refreshRuns').onclick=()=>guarded(async()=>{await refresh();if(state.run){state.run=await api('run.get',{id:state.run.run.id});renderRun(state.run)}});
 $('runNext').onclick=()=>runSteps(false);$('runAll').onclick=()=>runSteps(true);$('runStop').onclick=()=>{state.stopping=true;status('Stopping after the current step…')};
 $('memoryScope').onchange=scopeChanged;$('memoryFilter').onchange=renderMemory;
 $('memoryForm').onsubmit=e=>{e.preventDefault();guarded(async()=>{await api('memory.add',{scope:$('memoryScope').value,project_id:$('memoryProject').value,agent_id:$('memoryEmployee').value,title:$('memoryTitle').value,content:$('memoryContent').value});$('memoryTitle').value='';$('memoryContent').value='';await refresh();status('Approved memory saved.')})};
 $('refreshHistory').onclick=()=>guarded(refresh);
 renderRoster();renderGate();scopeChanged();
}
