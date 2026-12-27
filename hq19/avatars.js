import * as THREE from 'three';
import { GLTFLoader } from '../hq17/vendor/loaders/GLTFLoader.js';
const ray=new THREE.Raycaster(),ndc=new THREE.Vector2(),cameraWorld=new THREE.Vector3(),facing=new THREE.Vector3(),world=new THREE.Vector3();
const AX={x:new THREE.Vector3(1,0,0),y:new THREE.Vector3(0,1,0),z:new THREE.Vector3(0,0,1)};
const DEG=Math.PI/180, clamp=THREE.MathUtils.clamp;
const SEATED=new Set(['finance_controller','finance_accountant','legal_counsel','legal_compliance','agency_creative_director','agency_art_director','agency_copywriter','agency_designer','agency_retoucher','agency_motion','publishing_managing_editor','publishing_staff_writer','publishing_copy_editor','publishing_art_director','publishing_editor_in_chief']);
const REAR=new Set(['agency_copywriter','agency_designer','publishing_copy_editor','publishing_art_director']);
const WALKERS=new Set(['executive_assistant','personal_research_assistant','agency_photographer','publishing_production_editor']);
function loadImage(url){return new Promise((resolve,reject)=>{const i=new Image();i.onload=()=>resolve(i);i.onerror=()=>reject(Error('No portrait artwork '+url));i.src=url})}
function canvas(w,h){const c=document.createElement('canvas');c.width=w;c.height=h;return c}
function readAtlas(image){const c=canvas(image.naturalWidth,image.naturalHeight),ctx=c.getContext('2d',{willReadFrequently:true});ctx.drawImage(image,0,0);return {image,w:c.width,h:c.height,pixels:ctx.getImageData(0,0,c.width,c.height).data}}
function columnBounds(atlas,n,columns=4){
 const {w,h,pixels}=atlas,left=Math.round(w*n/columns),right=Math.round(w*(n+1)/columns),cw=right-left,area=cw*h;
 const seen=new Uint8Array(area),queue=new Int32Array(area);let best=0,bounds=null;
 for(let i=0;i<area;i++){
  if(seen[i])continue;const sx=i%cw,sy=(i/cw)|0;
  if(pixels[(sy*w+left+sx)*4+3]<=150){seen[i]=1;continue;}
  let head=0,tail=1,x0=sx,x1=sx,y0=sy,y1=sy;queue[0]=i;seen[i]=1;
  while(head<tail){const q=queue[head++],x=q%cw,y=(q/cw)|0;x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y);
   for(const ni of [x>0?q-1:-1,x<cw-1?q+1:-1,y>0?q-cw:-1,y<h-1?q+cw:-1]){if(ni<0||seen[ni])continue;seen[ni]=1;const nx=ni%cw,ny=(ni/cw)|0;if(pixels[(ny*w+left+nx)*4+3]>150)queue[tail++]=ni;}
  }
  if(tail>best){best=tail;bounds={x0:Math.max(left,left+x0-5),x1:Math.min(right,left+x1+6),y0:Math.max(0,y0-5),y1:Math.min(h,y1+6)};}
 }
 if(!bounds||best<1000)throw Error('Empty character artwork');return bounds;
}
function portrait(atlas,b){const bh=b.y1-b.y0,c=canvas(160,180),ctx=c.getContext('2d');const cropH=bh*.25,cropW=cropH*160/180,cx=(b.x0+b.x1)/2;ctx.drawImage(atlas.image,cx-cropW/2,b.y0-3,cropW,cropH,0,0,160,180);return c.toDataURL('image/png')}
function contactTexture(){const c=canvas(64,64),g=c.getContext('2d'),grad=g.createRadialGradient(32,32,3,32,32,30);grad.addColorStop(0,'rgba(12,20,25,.38)');grad.addColorStop(.48,'rgba(12,20,25,.20)');grad.addColorStop(1,'rgba(12,20,25,0)');g.fillStyle=grad;g.fillRect(0,0,64,64);return new THREE.CanvasTexture(c)}
function photoMesh(atlas,b,height){const pw=b.x1-b.x0,ph=b.y1-b.y0,texture=new THREE.Texture(atlas.image);texture.colorSpace=THREE.SRGBColorSpace;texture.needsUpdate=true;texture.repeat.set(pw/atlas.w,ph/atlas.h);texture.offset.set(b.x0/atlas.w,1-b.y1/atlas.h);texture.minFilter=THREE.LinearFilter;texture.magFilter=THREE.LinearFilter;texture.generateMipmaps=false;const mesh=new THREE.Mesh(new THREE.PlaneGeometry(height*pw/ph,height),new THREE.MeshBasicMaterial({map:texture,alphaTest:.36,side:THREE.DoubleSide,toneMapped:false}));mesh.position.y=height/2;return mesh}
function boneInfo(model){model.updateMatrixWorld(true);const map=new Map();model.traverse(o=>{if(o.isBone){const q=o.getWorldQuaternion(new THREE.Quaternion());const inverse=q.clone().invert();map.set(o.name.replace(/[^a-zA-Z0-9]/g,''),{bone:o,rest:o.quaternion.clone(),axes:Object.fromEntries(Object.entries(AX).map(([k,v])=>[k,v.clone().applyQuaternion(inverse)]))})}});return map}
function setJoint(e,name,rotations=[]){const j=e.bones.get(name.replace(/[^a-zA-Z0-9]/g,''));if(!j)return;const q=j.rest.clone();for(const [axis,ang] of rotations){q.multiply(new THREE.Quaternion().setFromAxisAngle(j.axes[axis],ang*DEG))}j.bone.quaternion.copy(q)}
function pose(e,mode,t){
 if(!e.model)return;
 const walk=mode==='walk',sit=mode==='sit'||mode==='work',work=mode==='work'||e.busy;
 const wave=Math.sin(t*5.1),cos=Math.cos(t*5.1),idle=Math.sin(t*1.65+e.phase),tap=Math.sin(t*9.8+e.phase);
 for(const j of e.bones.values())j.bone.quaternion.copy(j.rest);
 setJoint(e,'spine03',[['x',sit?-4:idle*.6],['z',walk?wave*1.7:idle*.6]]);
 setJoint(e,'head',[['y',walk?wave*2:idle*4],['x',work?7+idle*2:idle*1.3]]);
 for(const [side,sgn] of [['L',1],['R',-1]]){
  const stride=sgn*wave;
  setJoint(e,'upperarm01.'+side,[['z',-sgn*(sit?35:40)],['x',sit?-13:walk?stride*19:work?-11:idle*1.8]]);
  setJoint(e,'lowerarm01.'+side,[['x',sit?-30+tap*2:walk?-2+Math.max(0,-stride)*-9:work?-19:18]]);
  setJoint(e,'wrist.'+side,[['x',sit?tap*3:idle*1.7],['z',sit?sgn*1.3:0]]);
  setJoint(e,'upperleg01.'+side,[['z',-sgn*(sit?4:5)],['x',sit?-77:walk?-stride*23:0]]);
  setJoint(e,'lowerleg01.'+side,[['x',sit?84:walk?Math.max(0,-stride)*42:0]]);
  setJoint(e,'foot.'+side,[['x',sit?-4:walk?Math.max(0,stride)*12-7:0]]);
 }
 e.model.position.y=(sit?-.42*e.scale:walk?Math.abs(cos)*.021:0);
}
function safeWalk(e,manifest){
 const x=e.base.x,z=e.base.z;const arr=manifest.walk_obstacles?.[e.a.floor]||[];
 const safe=(x,z)=>x>-6.3&&x<6.3&&z>-3.15&&z<3.05&&!arr.some(([x0,z0,x1,z1])=>x>=x0-.28&&x<=x1+.28&&z>=z0-.28&&z<=z1+.28);
 for(const [dx,dz] of [[.45,0],[-.45,0],[0,.40],[0,-.40]])if([0,.25,.5,.75,1].every(f=>safe(x+dx*f,z+dz*f)))return new THREE.Vector3(dx,0,dz);
 return new THREE.Vector3();
}
// V19.1: optional UV-mapped face/eye textures and two head-mounted hairstyles.
const appearanceTextures=new Map();
const appearanceLoader=new THREE.TextureLoader();
const NEW_HAIR=new Set(['executive_assistant','personal_research_assistant']);
const TRIO_COLUMNS=new Map([['executive_assistant',0],['personal_research_assistant',1],['agency_copywriter',2]]);
const SCULPTED=new Set([...NEW_HAIR,'agency_copywriter']);
const GRAY_EYES=new Set(['executive_assistant','personal_research_assistant','finance_controller','agency_art_director','publishing_editor_in_chief','publishing_production_editor','reception_navigation']);
const HAIR_TONES={
 reception_navigation:'#a39886',finance_controller:'#b2b2b2',finance_accountant:'#aaa29a',
 legal_compliance:'#9f9f9f',legal_counsel:'#b4a69b',agency_creative_director:'#9d9287',
 agency_art_director:'#b9ac98',agency_designer:'#8c786a',agency_retoucher:'#75675f',
 agency_motion:'#9a928a',publishing_managing_editor:'#b7a796',publishing_copy_editor:'#8c7d75',
 publishing_art_director:'#745348',publishing_editor_in_chief:'#bcbcb8',
 executive_assistant:'#3a3a3a',personal_research_assistant:'#554942'
};
function appearanceUrl(folder,name,dir='looks'){return new URL(dir+'/'+name+'.txt',folder).href}
async function appearanceData(folder,name,mime,dir='looks'){
 const r=await fetch(appearanceUrl(folder,name,dir));
 if(!r.ok)throw Error('Appearance asset '+name+' '+r.status);
 return 'data:'+mime+';base64,'+(await r.text()).trim();
}
function appearanceTexture(folder,name,dir='looks'){
 const url=appearanceUrl(folder,name,dir);
 if(!appearanceTextures.has(url)){
  appearanceTextures.set(url,appearanceData(folder,name,'image/jpeg',dir).then(data=>appearanceLoader.loadAsync(data)).then(t=>{
   t.colorSpace=THREE.SRGBColorSpace;t.flipY=false;t.anisotropy=4;t.needsUpdate=true;return t;
  }).catch(err=>{console.warn('Optional appearance texture unavailable:',name,err);return null}));
 }
 return appearanceTextures.get(url);
}
// V20 sculpt patches are indexed against the existing skinned GLTF vertices.
// They preserve UVs, joints and every workstation pose; only local geometry changes.
async function fetchSculpt(folder,id){
 try{
  const r=await fetch(new URL('looks20/'+id+'-shape.json',folder));
  if(!r.ok)throw Error('Sculpt patch '+r.status);
  return await r.json();
 }catch(err){console.warn('Optional V20 sculpt unavailable:',id,err);return null}
}
function applySculpt(mesh,patch){
 if(!patch)return false;
 const g=mesh.geometry,p=g.getAttribute('position'),n=g.getAttribute('normal');
 if(!p||!n||p.count!==patch.vertices||n.count!==patch.vertices)return false;
 const bytes=Uint8Array.from(atob(patch.data),c=>c.charCodeAt(0));
 if(bytes.byteLength!==patch.n*14)return false;
 const view=new DataView(bytes.buffer);
 // Validate indices before mutating any vertex.
 for(let k=0;k<patch.n;k++){const i=view.getUint16(k*14,true);if(i>=p.count)return false}
 for(let k=0;k<patch.n;k++){
  const q=k*14,i=view.getUint16(q,true);
  p.setXYZ(i,p.getX(i)+view.getInt16(q+2,true)*.000004,p.getY(i)+view.getInt16(q+4,true)*.000004,p.getZ(i)+view.getInt16(q+6,true)*.000004);
  const x=n.getX(i)+view.getInt16(q+8,true)*.000025,y=n.getY(i)+view.getInt16(q+10,true)*.000025,z=n.getZ(i)+view.getInt16(q+12,true)*.000025;
  const l=Math.hypot(x,y,z)||1;n.setXYZ(i,x/l,y/l,z/l);
 }
 p.needsUpdate=true;n.needsUpdate=true;g.computeBoundingBox();g.computeBoundingSphere();return true;
}
async function modelFor(loader,meta,a,folderURL){
 const id=a.agent_id,benchmark=SCULPTED.has(id);
 const latestSkin=benchmark?appearanceTexture(folderURL,id+'.jpg','looks20'):Promise.resolve(null);
 const latestEyes=NEW_HAIR.has(id)?appearanceTexture(folderURL,id+'-eyes.jpg','looks20'):Promise.resolve(null);
 const latestDetails=benchmark?appearanceData(folderURL,id+'-details.glb','model/gltf-binary','looks20').then(data=>loader.loadAsync(data)).then(g=>g.scene).catch(err=>{console.warn('Optional V20 details unavailable:',id,err);return null}):Promise.resolve(null);
 const [gltf,skin,eyes,details,sculpt]=await Promise.all([
  loader.loadAsync(new URL('humans/'+id+'.glb',folderURL).href),
  latestSkin.then(t=>t||appearanceTexture(folderURL,id+'.jpg')),
  latestEyes.then(t=>t||appearanceTexture(folderURL,GRAY_EYES.has(id)?'eye-cool-gray.jpg':'eye-neutral-brown.jpg')),
  latestDetails,
  benchmark?fetchSculpt(folderURL,id):Promise.resolve(null)
 ]);
 const hair=details||(NEW_HAIR.has(id)?await appearanceData(folderURL,id+'-hair.glb','model/gltf-binary').then(data=>loader.loadAsync(data)).then(g=>g.scene).catch(err=>{console.warn('Optional hairstyle unavailable:',id,err);return null}):null);
 const model=gltf.scene,bones=boneInfo(model),scale=meta.height_m/1.75,head=bones.get('head')?.bone;
 const replacement=!!(hair&&head),newDetails=!!(details&&head),meshes=[];
 const patched=new Set();
 model.traverse(o=>{
  if(!o.isMesh)return;
  const mats=Array.isArray(o.material)?o.material:[o.material];
  if(replacement&&mats.some(m=>m.name?.startsWith('Hair ')))o.visible=false;
  if(newDetails&&(id==='personal_research_assistant'||id==='agency_copywriter')&&mats.some(m=>m.name?.startsWith('Glasses |')))o.visible=false;
  if(sculpt){
   const target=mats.find(m=>sculpt[m.name]);
   if(target&&!patched.has(o.geometry)){
    if(applySculpt(o,sculpt[target.name]))patched.add(o.geometry);
    else console.warn('V20 geometry mismatch:',id,target.name);
   }
  }
  for(const m of mats){
   const name=m.name||'';
   if(name.startsWith('Skin ')&&skin){m.map=skin;m.color.set(0xffffff);m.roughness=id==='agency_copywriter' ? .72 : (benchmark ? .60 : .58);if(id==='agency_copywriter'){m.metalness=0;m.envMapIntensity=.55}m.needsUpdate=true}
   else if(name.startsWith('Brown eyes')&&eyes){m.map=eyes;m.color.set(0xffffff);m.roughness=.3;m.needsUpdate=true}
   else if(name==='Brows'&&benchmark){m.color.set(id==='executive_assistant'?'#77615a':id==='personal_research_assistant'?'#8b786b':'#695c52');m.roughness=.85}
   else if(name.startsWith('Hair ')&&HAIR_TONES[id]){m.color.set(HAIR_TONES[id]);m.roughness=.64}
   else if(name.startsWith('Office textile')){m.roughness=.77}
   else if(name==='Opaque sheer black tights'){m.color.set(id==='executive_assistant'?'#101114':'#141519');m.roughness=.89}
   else if(name==='Wardrobe black'||name==='Black knit collar'){m.color.set(benchmark?'#15161a':'#18191c');m.roughness=.84}
   else if(id==='agency_copywriter'&&name==='Wardrobe black monochrome'){m.color.set('#303238');m.roughness=.83}
   else if(name==='Wardrobe navy monochrome'){m.color.set('#34363b');m.roughness=.76}
   else if(name==='Tailored charcoal'&&benchmark){m.color.set('#17191d');m.roughness=.80}
   if(m.transparent)m.depthWrite=false;
  }
 });
 if(replacement){
  hair.name=newDetails?'Sculpted head details and accessories':'Updated hairstyle';
  model.add(hair);model.updateMatrixWorld(true);
  if(id==='agency_copywriter'&&newDetails){
   const neck=bones.get('neck01')?.bone;
   let collar=null;hair.traverse(o=>{if(o.isMesh&&(Array.isArray(o.material)?o.material:[o.material]).some(m=>m.name==='Ribbed black turtleneck'))collar=o});
   if(neck&&collar)neck.attach(collar);
  }
  head.attach(hair);
 }
 model.scale.setScalar(scale);
 model.traverse(o=>{if(o.isMesh){o.userData.agentId=id;o.castShadow=false;o.receiveShadow=true;if(o.visible)meshes.push(o)}});
 return {model,bones,scale,meshes,appearanceVersion:benchmark&&newDetails&&patched.size?(id==='agency_copywriter'?'20.1':'20'):'19.1'};
}
export async function loadAvatars(manifest,groups,folderURL){
 const layer={entries:[],byId:new Map(),warnings:[],architecture:new Map([...groups].map(([n,g])=>[n,g.children[0]])),mode:'3d',motion:true,time:0,acc:0};
 const atlases=new Map(),sheets=[...new Set([...manifest.agent_positions.map(a=>a.avatar?.sheet).filter(Boolean),'J'])];
 await Promise.all(sheets.map(async s=>{try{const image=await loadImage(s==='J'?await appearanceData(folderURL,'cast-J.webp','image/webp','avatars'):new URL('avatars/cast-'+s+'.png',folderURL).href);atlases.set(s,readAtlas(image))}catch(e){layer.warnings.push(e.message)}}));
 const groundMaterial=new THREE.MeshBasicMaterial({map:contactTexture(),transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1});
 const loader=new GLTFLoader();
 const list=manifest.agent_positions;
 for(let si=0;si<list.length;si+=4){await Promise.all(list.slice(si,si+4).map(async a=>{
  const meta=a.avatar,floor=groups.get(a.floor);if(!meta||!floor)return;
  const group=new THREE.Group();group.name='Employee • '+a.role;const photoBase=new THREE.Vector3(meta.xy_m[0],.07,-meta.xy_m[1]);const seat=meta.seat_xy_m||a.xyz_m;const base=a.agent_id==='executive_assistant'?photoBase.clone():new THREE.Vector3(seat[0],.07,-seat[1]);group.position.copy(base);floor.add(group);
  const shadow=new THREE.Mesh(new THREE.PlaneGeometry(.72,.56),groundMaterial);shadow.rotation.x=-Math.PI/2;shadow.position.y=.009;group.add(shadow);
  const e={a,group,base,photoBase,phase:si*.85+list.indexOf(a)*.64,height:meta.height_m,portrait:'',atlas:null,b:null,photo:null,model:null,bones:new Map(),meshes:[],scale:1,busy:false,pose:'auto',seated:a.agent_id!=='executive_assistant',path:new THREE.Vector3(),shadow};
  const trio=TRIO_COLUMNS.has(a.agent_id)&&atlases.get('J');
  const candidates=trio?[{atlas:trio,column:TRIO_COLUMNS.get(a.agent_id),columns:3},{atlas:atlases.get(meta.sheet),column:meta.column,columns:meta.columns||4}]:[{atlas:atlases.get(meta.sheet),column:meta.column,columns:meta.columns||4}];
  for(const ref of candidates){if(!ref.atlas)continue;try{const bounds=columnBounds(ref.atlas,ref.column,ref.columns);e.atlas=ref.atlas;e.b=bounds;e.portrait=portrait(ref.atlas,bounds);e.photo=photoMesh(ref.atlas,bounds,e.height);e.photo.userData.agentId=a.agent_id;group.add(e.photo);break}catch(err){console.warn('Portrait fallback:',a.agent_id,err.message)}}
  try{Object.assign(e,await modelFor(loader,meta,a,folderURL));group.add(e.model);e.model.visible=true; if(e.photo)e.photo.visible=false;}catch(err){layer.warnings.push(a.agent_id+': 3D asset unavailable');console.warn(err)}
  e.path=safeWalk(e,manifest);if(!WALKERS.has(a.agent_id))e.path.set(0,0,0);layer.entries.push(e);layer.byId.set(a.agent_id,e);
 }))}layer.entries.sort((a,b)=>list.indexOf(a.a)-list.indexOf(b.a));
 return layer;
}
export function avatarPortrait(layer,a){return layer?.byId.get(a.agent_id)?.portrait||''}
export function avatarPosition(layer,a){const e=layer?.byId.get(a.agent_id);if(!e)return null;if(e.model?.visible){const h=e.bones.get('head')?.bone;if(h){const p=h.getWorldPosition(new THREE.Vector3());p.y+=.24*e.scale;return p}}return e.group.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0,e.height,0))}
export function setAvatarMode(layer,mode){if(!layer)return;layer.mode=mode;for(const e of layer.entries){if(e.model)e.model.visible=mode==='3d'||!e.photo;if(e.photo)e.photo.visible=mode==='photo'||!e.model;}}
export function setAvatarBusy(layer,id,busy){const e=layer?.byId.get(id);if(e)e.busy=busy}
export function setAvatarPose(layer,id,p){const e=layer?.byId.get(id);if(e)e.pose=p}
export function tickAvatars(layer,dt,camera,active,force=false){
 if(!layer)return false;layer.time+=dt;layer.acc+=dt;const anim=layer.motion&&active>0&&layer.mode==='3d';
 if(!force&&(!anim||layer.acc<.05))return false;layer.acc=0;camera.getWorldPosition(cameraWorld);camera.getWorldDirection(facing);
 for(const e of layer.entries){if(active&&e.a.floor!==active)continue;const t=layer.motion?layer.time+e.phase:0;const photo=e.photo?.visible&&!e.model?.visible;
  if(photo){e.group.position.copy(e.photoBase);e.group.getWorldPosition(world);const dx=camera.isOrthographicCamera?-facing.x:cameraWorld.x-world.x,dz=camera.isOrthographicCamera?-facing.z:cameraWorld.z-world.z;e.group.rotation.y=Math.atan2(dx,dz);continue}
  if(!e.model)continue;
  let mode=e.pose==='auto'?(e.seated?'work':'idle'):e.pose;
  if(e.busy&&mode==='walk')mode=e.seated?'work':'idle';
  if(!layer.motion||!active){if(mode==='walk')mode='idle'}
  e.group.position.copy(e.base);let yaw=e.seated?(e.a.avatar.seat_yaw??(REAR.has(e.a.agent_id)?0:Math.PI)):.25*Math.sin(e.phase);
  if(mode==='walk'){
   const f=(Math.sin(t*.70)+1)/2;e.group.position.addScaledVector(e.path,f);const sign=Math.sign(Math.cos(t*.70))||1;yaw=e.path.length()>0?Math.atan2(e.path.x*sign,e.path.z*sign):yaw;
  }
  // Standing employees gently turn toward their CEO in first person, while seated staff face their desks.
  if(!e.seated&&mode!=='walk'&&camera.isPerspectiveCamera){e.group.getWorldPosition(world);const dx=cameraWorld.x-world.x,dz=cameraWorld.z-world.z;if(Math.hypot(dx,dz)<5)yaw=Math.atan2(dx,dz)}
  e.group.rotation.y=yaw;pose(e,mode,t);e.group.updateMatrixWorld(true);
 }
 return anim||force;
}
export function pickAvatar(layer,camera,active,event,element){if(!layer)return null;const rect=element.getBoundingClientRect();ndc.set((event.clientX-rect.left)/rect.width*2-1,1-(event.clientY-rect.top)/rect.height*2);ray.setFromCamera(ndc,camera);const meshes=layer.entries.filter(e=>!active||e.a.floor===active).flatMap(e=>e.model?.visible?e.meshes.filter(x=>x.visible):e.photo?[e.photo]:[]);for(const hit of ray.intersectObjects(meshes,false)){const e=layer.byId.get(hit.object.userData.agentId);if(!e)continue;
 if(hit.object===e.photo){const {atlas,b}=e,u=hit.uv;if(!u)continue;const x=Math.min(atlas.w-1,Math.floor(b.x0+u.x*(b.x1-b.x0))),y=Math.min(atlas.h-1,Math.floor(b.y1-u.y*(b.y1-b.y0)));if(atlas.pixels[(y*atlas.w+x)*4+3]<=100)continue}
 const modelRoots=[...layer.architecture].filter(([n,g])=>g&&(!active||n===active)).map(([,g])=>g);const obstruction=ray.intersectObjects(modelRoots,true).find(h=>{const m=Array.isArray(h.object.material)?h.object.material[h.face?.materialIndex||0]:h.object.material;return m&&!m.transparent&&m.opacity>.8});if(!obstruction||obstruction.distance>=hit.distance-.045)return e.a;
 }return null}
