import * as THREE from 'three';
import { OrbitControls } from '../hq17/vendor/controls/OrbitControls.js';
import { GLTFLoader } from '../hq17/vendor/loaders/GLTFLoader.js';
import { RoomEnvironment } from '../hq17/vendor/environments/RoomEnvironment.js';
import { MeshoptDecoder } from '../hq17/vendor/libs/meshopt_decoder.module.js';
const $=id=>document.getElementById(id);
const stage=$('stage'), viewport=$('viewport');
const floorInfo=[
 {n:0,title:'Building overview',short:'All floors',sub:'Complete headquarters'},
 {n:1,title:'Reception',short:'Reception',sub:'Arrival & navigation'},
 {n:2,title:'Accounting & Legal',short:'Accounting & Legal',sub:'Finance, counsel & compliance'},
 {n:3,title:'Advertising Agency',short:'Advertising',sub:'Creative & production'},
 {n:4,title:'Publishing House',short:'Publishing',sub:'Editorial & design'},
 {n:5,title:'CEO Penthouse',short:'Penthouse',sub:'Office & private studio'}
];
let renderer, scene, ortho, perspective, camera, controls, manifest, active=0, walking=false, markersOn=true, ready=false, pending=false, selectedAgent=null;
let yaw=0,pitch=-.05,drag=null,tokenMemory='',fovScale=1, framePending=false;
const groups=new Map(), pins=[], keys=new Set(), temp=new THREE.Vector3(), front=new THREE.Vector3(), right=new THREE.Vector3(), up=new THREE.Vector3(0,1,0);
const clock=new THREE.Clock();
let ground,room,env,walkLight,keyLight,ceiling;
const folderURL=new URL('./',import.meta.url);
import { loadAvatars, tickAvatars, avatarPortrait, pickAvatar, avatarPosition, setAvatarMode, setAvatarBusy, setAvatarPose } from './avatars.js?v=20.1';
let avatarLayer=null;
import {initOperations,getToken,runIndividual,showAgentProject,prefillMemory} from './operations.js';
const busyAgents=new Set(), completedAgents=new Set();let lastTask=null;
function mk(tag,cls,text){const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e}
function floorButton(f,inside=false){const btn=mk('button','floorBtn');btn.type='button';btn.dataset.floor=f.n;btn.classList.toggle('active',active===f.n);btn.setAttribute('aria-pressed',String(active===f.n));btn.append(mk('span','num',f.n?String(f.n).padStart(2,'0'):'HQ'));const info=mk('div');info.append(mk('strong','',f.short),mk('small','',f.sub));btn.append(info);btn.onclick=()=>{if(inside)$('elevatorDialog').close();selectFloor(f.n,inside?walking:walking&&f.n!==0)};return btn}
function drawDirectory(){const nav=$('floors');nav.replaceChildren(...[floorInfo[0],...floorInfo.slice(1).reverse()].map(f=>floorButton(f)));$('liftFloors').replaceChildren(...floorInfo.slice(1).reverse().map(f=>floorButton(f,true)))}
function cards(){drawDirectory();const f=floorInfo[active];$('currentTitle').textContent=f.title;$('sceneNumber').textContent=active?String(active).padStart(2,'0'):'HQ';$('sceneTitle').textContent=f.title;$('sceneSubtitle').textContent=walking?'First-person exploration':'Architectural view';$('walkMode').textContent=walking?'Exit walk':'Enter '+(active?'floor':'HQ');$('teamEyebrow').textContent=active?'FLOOR '+String(active).padStart(2,'0'):'HEADQUARTERS';$('teamTitle').textContent=active?f.title:'Your company';const list=$('teamList');list.replaceChildren();if(!manifest)return;
 if(!active){$('teamIntro').textContent='Choose a department to explore its workspace and assign tasks.';for(const d of floorInfo.slice(1).reverse()){const count=manifest.agent_positions.filter(a=>a.floor===d.n).length;const b=mk('button','teamCard');b.append(mk('span','avatar',String(d.n).padStart(2,'0')));const c=mk('div');c.append(mk('strong','',d.title),mk('small','',count?count+' employee'+(count===1?'':'s'):'CEO workspace'));b.append(c,mk('span','chev','›'));b.onclick=()=>selectFloor(d.n,false);list.append(b)}}else{
 const agents=manifest.agent_positions.filter(a=>a.floor===active);$('teamIntro').textContent=agents.length?agents.length+' employees · Select an avatar or role to assign a task.':'Your private office, meeting area and listening lounge.';
 for(const a of agents){const b=mk('button','teamCard');b.append(portrait(a));b.classList.toggle('running',busyAgents.has(a.agent_id));b.classList.toggle('completed',completedAgents.has(a.agent_id));const c=mk('div');c.append(mk('strong','',a.role),mk('small','',busyAgents.has(a.agent_id)?'Working…':a.floor===5?a.avatar?.reference||'Employee':a.avatar?.wardrobe||'Original character'));if(completedAgents.has(a.agent_id)&&!busyAgents.has(a.agent_id))c.append(mk('small','draftTag','Last task completed'));if(localStorageSafe('draft:'+a.agent_id))c.append(mk('small','draftTag','Draft saved'));b.append(c,mk('span','chev','›'));b.onclick=()=>openAgent(a);list.append(b)}
 if(active===5){const b=mk('button','teamCard');b.append(mk('span','avatar','CEO'));const c=mk('div');c.append(mk('strong','','CEO desk'),mk('small','','Personal workspace'));b.append(c,mk('span','chev','›'));b.onclick=()=>selectFloor(5,true,true);list.append(b)}
 }
 $('walkpad').hidden=!walking;$('hint').textContent=walking?'Drag to look · WASD / arrows to walk':'Drag to orbit · Scroll or pinch to zoom';
}
function portrait(a){const e=mk('span','portrait',initials(a.role));const url=avatarPortrait(avatarLayer,a);if(url){e.textContent='';e.style.backgroundImage='url("'+url+'")'}return e}
function initials(s){return s.split(/[\s/-]+/).filter(Boolean).slice(0,2).map(x=>x[0].toUpperCase()).join('')}
function selectFloor(n,walk=false,desk=false){if(!ready)return;active=Math.max(0,Math.min(5,n));walking=Boolean(walk&&active);keys.clear();drag=null;for(const [i,g] of groups)g.visible=!active||active===i;const base=active?(active-1)*manifest.floor_spacing_m:0;ground.position.y=base-.45;ceiling.visible=walking;ceiling.position.y=base+4.02; keyLight.position.set(9,(active?base+1.7:10.5)+13,27);keyLight.target.position.set(1,active?base+1.7:10.5,0);const span=active?10.6:15.7;Object.assign(keyLight.shadow.camera,{left:-span,right:span,top:span,bottom:-span,near:.5,far:85});keyLight.shadow.camera.updateProjectionMatrix();renderer.shadowMap.needsUpdate=true;walkLight.visible=walking;walkLight.position.set(0,base+3,1.9);controls.enabled=!walking;
 if(walking){camera=perspective;perspective.fov=73;perspective.updateProjectionMatrix();camera.position.set(desk?3.55:active===5?1.85:0,base+1.68,desk?-0.02:active===5?2.65:3.05);yaw=desk?0:active===5?.35:0;pitch=-.06;look()}else{camera=ortho;ortho.zoom=1;const y=active?base+1.8:10.5;controls.target.set(1.2,y,0);ortho.position.set(active?12.5:14, y+(active?11:13),active?23:32);controls.update()}
 resize();cards();makePins();requestFrame();
}
function look(){perspective.rotation.order='YXZ';perspective.rotation.set(pitch,yaw,0);perspective.updateMatrixWorld(true)}
function resize(){if(!renderer)return;const w=stage.clientWidth,h=stage.clientHeight;if(!w||!h)return;renderer.setSize(w,h,false);const ratio=w/h;const v=active?Math.max(12.8,19.2/ratio):Math.max(25.3,18.5/ratio);ortho.left=-v*ratio/2;ortho.right=v*ratio/2;ortho.top=v/2;ortho.bottom=-v/2;ortho.updateProjectionMatrix();perspective.aspect=ratio;perspective.updateProjectionMatrix();requestFrame()}
function requestFrame(){framePending=true}
function makePins(){pins.length=0;$('markers').replaceChildren();if(!active||!manifest)return;
 for(const a of manifest.agent_positions.filter(a=>a.floor===active)){addPin(a.xyz_m,initials(a.role),a.role,()=>openAgent(a),false,a)}
 for(const n of manifest.navigation.filter(n=>n.floor===active)){if(n.action==='select_elevator_floor')addPin(n.xyz_m,'↕','Elevator',openLift,true);else if(n.action==='open_floor_directory')addPin(n.xyz_m,'☷','Floor directory',openLift,true);else if(n.action==='ceo_workspace')addPin(n.xyz_m,'M','CEO workspace',()=>selectFloor(5,true,true),true)}
}
function addPin(xyz,label,description,onClick,nav=false,agent=null){const b=mk('button','pin'+(nav?' nav':''),label);b.type='button';if(agent)b.classList.add('employeePin');b.dataset.label=description;b.title=description;b.setAttribute('aria-label',description);b.onclick=onClick;$('markers').append(b);const pos=agent&&avatarPosition(avatarLayer,agent);pins.push({element:b,agent,p:pos?pos.clone().add(new THREE.Vector3(0,.20,0)):new THREE.Vector3(xyz[0],xyz[2]+(nav?1.6:1.25),-xyz[1])})}
function positionPins(){const w=stage.clientWidth,h=stage.clientHeight;camera.updateMatrixWorld(true);for(const p of pins){if(p.agent){const busy=busyAgents.has(p.agent.agent_id),done=completedAgents.has(p.agent.agent_id)&&!busy;p.element.classList.toggle('workingPin',busy);p.element.classList.toggle('completedPin',done);p.element.dataset.label=p.agent.role+(busy?' · Working':done?' · Assignment complete':' · Available');p.element.title=p.element.dataset.label}const live=p.agent&&avatarPosition(avatarLayer,p.agent);if(live)p.p.copy(live).add(new THREE.Vector3(0,.20,0));temp.copy(p.p).project(camera);const visible=markersOn&&Math.abs(temp.x)<1.03&&Math.abs(temp.y)<1.03&&temp.z>=-1&&temp.z<=1;p.element.hidden=!visible;if(visible){p.element.style.left=((temp.x+1)*.5*w)+'px';p.element.style.top=((1-temp.y)*.5*h)+'px'}}}
function openLift(){if(!ready)return;drawDirectory();$('elevatorDialog').showModal();}
function localStorageSafe(k,v){try{if(v!==undefined){localStorage.setItem('mcreative17:'+k,v);return true}return localStorage.getItem('mcreative17:'+k)||''}catch{return v===undefined?'':false}}
function openAgent(a){selectedAgent=a;keys.clear();$('agentFloor').textContent='FLOOR '+String(a.floor).padStart(2,'0')+' · '+floorInfo[a.floor].title.toUpperCase();$('agentTitle').textContent=a.role;const art=avatarPortrait(avatarLayer,a);$('agentPortrait').textContent=art?'':initials(a.role);$('agentPortrait').style.backgroundImage=art?'url("'+art+'")':'';$('agentReference').textContent=a.floor===5?'Visual reference: '+a.avatar.reference:'Fictional character · inspired by '+a.avatar.reference;$('agentDescription').textContent=a.specialty||'Specialized AI employee.';$('agentPose').value=avatarLayer?.byId.get(a.agent_id)?.pose||'auto';$('token').value=getToken();showAgentProject();$('agentRemember').hidden=true;lastTask=null;$('task').value=localStorageSafe('draft:'+a.agent_id);$('taskResult').hidden=true;$('agentDialog').showModal();}
$('saveDraft').onclick=()=>{if(!selectedAgent)return;const ok=localStorageSafe('draft:'+selectedAgent.agent_id,$('task').value);showResult(ok?'Draft saved on this device. No task has been sent.':'This browser did not allow local draft storage.');cards()}
function showResult(text){$('taskResult').textContent=text;$('taskResult').hidden=false}
$('agentForm').onsubmit=async e=>{e.preventDefault();if(!selectedAgent||pending)return;const task=$('task').value.trim(),token=$('token').value.trim();if(!token||!task){showResult('Enter your access token and assignment.');return}const a=selectedAgent;pending=true;$('sendTask').disabled=true;showResult('Submitting assignment…');try{
 const response=await runIndividual(a,task,token);lastTask=response.task;showResult(lastTask.output||'No text was returned.');$('agentRemember').hidden=!response.persistent;
  }catch(err){showResult(err.message||'Connection failed. Check your Vercel deployment and network.')}finally{pending=false;$('sendTask').disabled=false}}
for(const b of document.querySelectorAll('[data-close]'))b.onclick=()=>{if(b.dataset.close==='agentDialog'&&pending)return;$(b.dataset.close).close()};
for(const dlg of document.querySelectorAll('dialog'))dlg.addEventListener('close',()=>keys.clear());
$('agentDialog').addEventListener('cancel',e=>{if(pending)e.preventDefault()})
$('overview').onclick=()=>selectFloor(0,false);$('reset').onclick=()=>selectFloor(active,walking);$('walkMode').onclick=()=>selectFloor(active||1,!walking);$('lift').onclick=openLift;$('markersToggle').onclick=()=>{markersOn=!markersOn;$('markersToggle').setAttribute('aria-pressed',String(markersOn));requestFrame()}
const keyMap={w:'forward',a:'left',s:'back',d:'right',ArrowUp:'forward',ArrowDown:'back',ArrowLeft:'left',ArrowRight:'right'};
function keyAction(e){return keyMap[e.key]||keyMap[e.key.toLowerCase()]}
window.addEventListener('keydown',e=>{if(!walking||document.querySelector('dialog[open]')||['INPUT','TEXTAREA'].includes(e.target.tagName))return;const k=keyAction(e);if(k){e.preventDefault();keys.add(k)}});window.addEventListener('keyup',e=>keys.delete(keyAction(e)));window.addEventListener('blur',()=>keys.clear());
for(const b of document.querySelectorAll('[data-dir]')){b.onpointerdown=e=>{e.preventDefault();b.setPointerCapture(e.pointerId);keys.add(b.dataset.dir)};b.onpointerup=b.onpointercancel=b.onlostpointercapture=()=>keys.delete(b.dataset.dir)}
function bindPointer(c){c.addEventListener('pointerdown',e=>{if(walking){drag={x:e.clientX,y:e.clientY,id:e.pointerId};c.setPointerCapture(e.pointerId)}});c.addEventListener('pointermove',e=>{if(walking&&drag&&drag.id===e.pointerId){yaw-=(e.clientX-drag.x)*.005;pitch=THREE.MathUtils.clamp(pitch-(e.clientY-drag.y)*.005,-1.25,1.25);drag={x:e.clientX,y:e.clientY,id:e.pointerId};look();requestFrame()}});c.addEventListener('pointerup',()=>drag=null);c.addEventListener('pointercancel',()=>drag=null);c.addEventListener('lostpointercapture',()=>drag=null)}
function blocked(x,z){const arr=manifest.walk_obstacles?.[active]||[];return arr.some(([x0,z0,x1,z1])=>x>=x0-.14&&x<=x1+.14&&z>=z0-.14&&z<=z1+.14)}
// Find an unobstructed eye-level viewpoint without moving the employee or their desk.
function approachAgent(a){
 if(!ready||pending||!a)return;
 const e=avatarLayer?.byId.get(a.agent_id);
 if(!e?.model){showResult('The 3D model is not available.');return}
 if(avatarLayer.mode!=='3d'){setAvatarMode(avatarLayer,'3d');$('avatarStyle').textContent='3D people';$('avatarStyle').setAttribute('aria-pressed','true')}
 selectFloor(a.floor,true);
 tickAvatars(avatarLayer,0,perspective,active,true);
 const target=e.model.localToWorld(new THREE.Vector3(0,1.62,.15));
 const angle=e.group.rotation.y,base=e.group.getWorldPosition(new THREE.Vector3());
 const sight=new THREE.Raycaster(),architecture=groups.get(active)?.children[0];
 let chosen=null;
 for(const delta of [0,.35,-.35,.70,-.70,1.05,-1.05,1.55,-1.55,2.1,-2.1,Math.PI]){
  for(const radius of [.95,1.20,1.50,1.8,2.1]){
   const az=angle+delta,x=base.x+Math.sin(az)*radius,z=base.z+Math.cos(az)*radius;
   if(x<-6.55||x>6.64||z<-3.17||z>3.35||blocked(x,z))continue;
   const p=new THREE.Vector3(x,target.y+.12,z),direction=target.clone().sub(p);
   sight.set(p,direction.clone().normalize());sight.near=.025;sight.far=direction.length()-.04;
   const hits=architecture?sight.intersectObject(architecture,true):[];
   if(hits.some(h=>{const m=Array.isArray(h.object.material)?h.object.material[h.face?.materialIndex||0]:h.object.material;return m&&!m.transparent&&m.opacity>.8}))continue;
   chosen=p;break;
  }if(chosen)break;
 }
 if(!chosen){showResult('No clear nearby viewpoint was found. Close this panel and use first-person navigation.');requestFrame();return}
 $('agentDialog').close();perspective.position.copy(chosen);perspective.fov=48;perspective.updateProjectionMatrix();
 const towards=target.clone().sub(chosen);yaw=Math.atan2(-towards.x,-towards.z);pitch=Math.atan2(towards.y,Math.hypot(towards.x,towards.z));
 look();requestFrame();
}
$('approachAgent').onclick=()=>approachAgent(selectedAgent);

function walk(dt){if(!keys.size||document.querySelector('dialog[open]'))return false;perspective.getWorldDirection(front);front.y=0;front.normalize();right.crossVectors(front,up).normalize();let dx=0,dz=0;const forward=(keys.has('forward')?1:0)-(keys.has('back')?1:0),side=(keys.has('right')?1:0)-(keys.has('left')?1:0),step=dt*1.75/(forward&&side?Math.SQRT2:1);dx=(front.x*forward+right.x*side)*step;dz=(front.z*forward+right.z*side)*step;const p=perspective.position;const oldBlocked=blocked(p.x,p.z);
 const x=THREE.MathUtils.clamp(p.x+dx,-6.55,6.64),z=THREE.MathUtils.clamp(p.z+dz,-3.17,3.35);if(oldBlocked||!blocked(x,p.z))p.x=x;if(oldBlocked||!blocked(p.x,z))p.z=z;return true}
function animate(){requestAnimationFrame(animate);const dt=Math.min(clock.getDelta(),.1);if(!ready)return;const changed=walking?walk(dt):controls.update();const animated=tickAvatars(avatarLayer,dt,camera,active,changed||framePending);if(changed||framePending||animated){framePending=false;renderer.render(scene,camera);positionPins()}}
async function init(){
 try{renderer=new THREE.WebGLRenderer({antialias:true,powerPreference:'high-performance'});renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,1.5));renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.02;renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;renderer.shadowMap.autoUpdate=false;stage.insertBefore(renderer.domElement,$('cover'));bindPointer(renderer.domElement);scene=new THREE.Scene();scene.background=new THREE.Color('#283b46');scene.fog=new THREE.Fog('#283b46',78,155);
 ortho=new THREE.OrthographicCamera(-14,14,14,-14,.05,250);perspective=new THREE.PerspectiveCamera(73,1,.035,180);camera=ortho;controls=new OrbitControls(ortho,renderer.domElement);controls.enableDamping=true;controls.dampingFactor=.18;controls.maxPolarAngle=Math.PI*.48;controls.minZoom=.45;controls.maxZoom=5;controls.enablePan=true;controls.addEventListener('change',requestFrame);
 const pmrem=new THREE.PMREMGenerator(renderer);room=new RoomEnvironment();const e=pmrem.fromScene(room,.025);scene.environment=e.texture;scene.environmentIntensity=.55;room.dispose();pmrem.dispose();
 scene.add(new THREE.HemisphereLight(0xdcebf2,0x80939c,1.22));keyLight=new THREE.DirectionalLight(0xf1f7ff,2.35);keyLight.position.set(9,23,27);keyLight.castShadow=true;keyLight.shadow.mapSize.set(2048,2048);keyLight.shadow.bias=-.00015;keyLight.shadow.normalBias=.025;keyLight.shadow.radius=2;scene.add(keyLight,keyLight.target);let fill=new THREE.DirectionalLight(0xc3dce4,.82);fill.position.set(-12,12,9);scene.add(fill);walkLight=new THREE.PointLight(0xe4efff,12,10,2);walkLight.visible=false;scene.add(walkLight);
 ground=new THREE.Mesh(new THREE.PlaneGeometry(250,250),new THREE.MeshStandardMaterial({color:0x30434e,roughness:.95}));ground.rotation.x=-Math.PI/2;ground.position.y=-.45;ground.receiveShadow=true;scene.add(ground);ceiling=new THREE.Mesh(new THREE.BoxGeometry(13.95,.12,7.32),new THREE.MeshStandardMaterial({color:0xbac8cc,roughness:.92}));ceiling.position.set(0,4.02,0);ceiling.visible=false;scene.add(ceiling);
 new ResizeObserver(resize).observe(stage);resize();manifest=await fetch(new URL('manifest.json',folderURL)).then(r=>{if(!r.ok)throw Error('Directory data missing');return r.json()});cards();
 const loader=new GLTFLoader();loader.setMeshoptDecoder(MeshoptDecoder);await MeshoptDecoder.ready;
 const order=[1,2,3,4,5];let loaded=0;
 for(const n of order){$('loadingText').textContent='Loading floor '+String(n).padStart(2,'0')+' · '+floorInfo[n].title;const model=await loader.loadAsync(new URL('../hq17/models/floor-'+n+'.glb',folderURL).href);const g=new THREE.Group();g.name='Floor '+n;g.position.y=(n-1)*manifest.floor_spacing_m;g.add(model.scene);model.scene.traverse(o=>{if(o.isMesh){const mats=Array.isArray(o.material)?o.material:[o.material];o.castShadow=mats.every(mat=>!mat.transparent);o.receiveShadow=mats.every(mat=>!mat.transparent);for(const mat of mats){if(mat.map)mat.map.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());if(/oak wood/i.test(mat.name)&&mat.map){mat.color.setRGB(.77,.85,.91);mat.onBeforeCompile=shader=>{shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>','#include <map_fragment>\n diffuseColor.rgb = mix(vec3(dot(diffuseColor.rgb, vec3(0.2126,0.7152,0.0722))), diffuseColor.rgb, 0.55) * 0.88;');};mat.customProgramCacheKey=()=> 'hq17-cool-oak';}if(/cast concrete/i.test(mat.name)&&mat.map)mat.color.setRGB(.84,.9,.94)}}});scene.add(g);groups.set(n,g);$('progressBar').style.width=(++loaded/5*100)+'%';}
 $('loadingText').textContent='Placing employees…';
 avatarLayer=await loadAvatars(manifest,groups,folderURL);
 if(avatarLayer.warnings.length){$('teamPanel').querySelector('.teamFoot').textContent='Some avatar artwork did not load. Employee task cards remain available.';}
 let clickStart=null;renderer.domElement.addEventListener('pointerdown',e=>{clickStart={x:e.clientX,y:e.clientY,id:e.pointerId}});
 renderer.domElement.addEventListener('pointercancel',()=>clickStart=null);
 renderer.domElement.addEventListener('pointerup',e=>{const start=clickStart;clickStart=null;if(!start||start.id!==e.pointerId||Math.hypot(e.clientX-start.x,e.clientY-start.y)>5||e.button!==0)return;const a=pickAvatar(avatarLayer,camera,active,e,renderer.domElement);if(a&&!$('agentDialog').open)openAgent(a)});
 initOperations(manifest,(id,busy)=>{if(busy)busyAgents.add(id);else busyAgents.delete(id);setAvatarBusy(avatarLayer,id,busy);cards();requestFrame()},tasks=>{completedAgents.clear();for(const t of tasks)if(t.status==='completed')completedAgents.add(t.agent_id);cards()});
 ready=true;$('cover').hidden=true;selectFloor(0,false);animate();window.__HQ19={ready:true,groups,manifest,selectFloor,avatarLayer,get camera(){return camera},get state(){return{floor:active,walking,agents:manifest.agent_positions.length,avatars:avatarLayer.entries.length,models:avatarLayer.entries.filter(e=>e.model).length,mode:avatarLayer.mode}},renderer};
 renderer.domElement.addEventListener('webglcontextlost',e=>{e.preventDefault();$('error').hidden=false;$('error').textContent='The browser lost its 3D rendering context. Reload this page to retry.'});
 }catch(e){console.error(e);$('loadingText').textContent='3D viewer could not start';$('error').hidden=false;$('error').textContent='Unable to load the 3D models. Use a WebGL-enabled browser and open the page through a web server. '+e.message;window.__HQ19={ready:false,error:e.message}}
}
$('avatarStyle').onclick=()=>{const mode=avatarLayer?.mode==='3d'?'photo':'3d';setAvatarMode(avatarLayer,mode);$('avatarStyle').textContent=mode==='3d'?'3D people':'Portrait cutouts';$('avatarStyle').setAttribute('aria-pressed',String(mode==='3d'));requestFrame()};
$('motionToggle').onclick=()=>{if(!avatarLayer)return;avatarLayer.motion=!avatarLayer.motion;$('motionToggle').textContent=avatarLayer.motion?'Motion on':'Motion off';$('motionToggle').setAttribute('aria-pressed',String(avatarLayer.motion));requestFrame()};
$('agentPose').onchange=()=>{if(selectedAgent)setAvatarPose(avatarLayer,selectedAgent.agent_id,$('agentPose').value);requestFrame()};
$('agentRemember').onclick=()=>{if(lastTask?.output)prefillMemory({title:selectedAgent.role+' result',content:lastTask.output,scope:lastTask.project_id?'project':'employee',project_id:lastTask.project_id,agent_id:selectedAgent.agent_id})};
drawDirectory();init();
