import * as THREE from 'three';
const ray=new THREE.Raycaster(), ndc=new THREE.Vector2(), cameraWorld=new THREE.Vector3(), facing=new THREE.Vector3(), world=new THREE.Vector3();
function loadImage(url){return new Promise((resolve,reject)=>{const image=new Image();image.onload=()=>resolve(image);image.onerror=()=>reject(Error('Could not load avatar artwork: '+url));image.src=url})}
function canvas(w,h){const c=document.createElement('canvas');c.width=w;c.height=h;return c;}
function readAtlas(image){const c=canvas(image.naturalWidth,image.naturalHeight),ctx=c.getContext('2d',{willReadFrequently:true});ctx.drawImage(image,0,0);return {image,w:c.width,h:c.height,pixels:ctx.getImageData(0,0,c.width,c.height).data};}
function columnBounds(atlas,n){
 const {w,h,pixels}=atlas,left=Math.round(w*n/4),right=Math.round(w*(n+1)/4),cw=right-left,area=cw*h;
 // Detect the largest connected silhouette, ignoring stray isolated pixels at sheet edges.
 const seen=new Uint8Array(area),queue=new Int32Array(area);let best=0,bounds=null;
 for(let i=0;i<area;i++){
  if(seen[i])continue;
  const sx=i%cw,sy=(i/cw)|0;
  if(pixels[(sy*w+left+sx)*4+3]<=150){seen[i]=1;continue;}
  let head=0,tail=1,x0=sx,x1=sx,y0=sy,y1=sy;queue[0]=i;seen[i]=1;
  while(head<tail){const q=queue[head++],x=q%cw,y=(q/cw)|0;x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y);
   for(const ni of [x>0?q-1:-1,x<cw-1?q+1:-1,y>0?q-cw:-1,y<h-1?q+cw:-1]){if(ni<0||seen[ni])continue;seen[ni]=1;const nx=ni%cw,ny=(ni/cw)|0;if(pixels[(ny*w+left+nx)*4+3]>150)queue[tail++]=ni;}
  }
  if(tail>best){best=tail;bounds={x0:Math.max(left,left+x0-5),x1:Math.min(right,left+x1+6),y0:Math.max(0,y0-5),y1:Math.min(h,y1+6)};}
 }
 if(!bounds||best<1000)throw Error('Empty character artwork');
 return bounds;
}
function portrait(atlas,b){const bw=b.x1-b.x0,bh=b.y1-b.y0,c=canvas(160,180),ctx=c.getContext('2d');const cropH=bh*.25,cropW=cropH*160/180,cx=(b.x0+b.x1)/2;ctx.drawImage(atlas.image,cx-cropW/2,b.y0-3,cropW,cropH,0,0,160,180);return c.toDataURL('image/png')}
function contactTexture(){const c=canvas(64,64),g=c.getContext('2d'),grad=g.createRadialGradient(32,32,3,32,32,30);grad.addColorStop(0,'rgba(12,20,25,.42)');grad.addColorStop(.45,'rgba(12,20,25,.26)');grad.addColorStop(1,'rgba(12,20,25,0)');g.fillStyle=grad;g.fillRect(0,0,64,64);return new THREE.CanvasTexture(c)}
export async function loadAvatars(manifest,groups,folderURL){
 const layer={entries:[],byId:new Map(),warnings:[],architecture:new Map([...groups].map(([n,g])=>[n,g.children[0]]))},atlases=new Map();
 await Promise.all(['A','B','C','D','E'].map(async s=>{try{const image=await loadImage(new URL('avatars/cast-'+s+'.png',folderURL).href);const a=readAtlas(image);atlases.set(s,a);}catch(e){layer.warnings.push(e.message);console.warn(e)}}));
 const groundMaterial=new THREE.MeshBasicMaterial({map:contactTexture(),transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1});
 for(const a of manifest.agent_positions){
  if(!a.avatar)continue;const meta=a.avatar,atlas=atlases.get(meta.sheet),floor=groups.get(a.floor);if(!atlas||!floor)continue;
  try{const b=columnBounds(atlas,meta.column),pw=b.x1-b.x0,ph=b.y1-b.y0,ht=meta.height_m,wt=ht*pw/ph;
   const texture=new THREE.Texture(atlas.image);texture.colorSpace=THREE.SRGBColorSpace;texture.needsUpdate=true;texture.repeat.set(pw/atlas.w,ph/atlas.h);texture.offset.set(b.x0/atlas.w,1-b.y1/atlas.h);texture.minFilter=THREE.LinearFilter;texture.magFilter=THREE.LinearFilter;texture.generateMipmaps=false;
   const material=new THREE.MeshBasicMaterial({map:texture,alphaTest:.36,transparent:false,side:THREE.DoubleSide,toneMapped:false});
   const position=new THREE.Vector3(meta.xy_m[0],.065,-meta.xy_m[1]);const group=new THREE.Group();group.name='Employee • '+a.role;group.position.copy(position);
   const mesh=new THREE.Mesh(new THREE.PlaneGeometry(wt,ht),material);mesh.position.y=ht/2;mesh.name=a.role;mesh.userData.agentId=a.agent_id;group.add(mesh);
   const shadow=new THREE.Mesh(new THREE.PlaneGeometry(.75,.55),groundMaterial);shadow.rotation.x=-Math.PI/2;shadow.position.y=.009;group.add(shadow);
   floor.add(group);const entry={a,atlas,b,group,mesh,height:ht,portrait:portrait(atlas,b)};layer.entries.push(entry);layer.byId.set(a.agent_id,entry);
  }catch(e){layer.warnings.push(a.agent_id+': '+e.message);console.warn(e)}
 }
 return layer;
}
export function avatarPortrait(layer,a){return layer?.byId.get(a.agent_id)?.portrait||''}
export function avatarPosition(layer,a){const entry=layer?.byId.get(a.agent_id);if(!entry)return null;return entry.group.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0,entry.height,0))}
export function orientAvatars(layer,camera,active){if(!layer)return;camera.getWorldPosition(cameraWorld);camera.getWorldDirection(facing);for(const e of layer.entries){if(active&&e.a.floor!==active)continue;e.group.getWorldPosition(world);const dx=camera.isOrthographicCamera?-facing.x:cameraWorld.x-world.x,dz=camera.isOrthographicCamera?-facing.z:cameraWorld.z-world.z;e.group.rotation.y=Math.atan2(dx,dz);}}
export function pickAvatar(layer,camera,active,event,element){if(!layer)return null;const rect=element.getBoundingClientRect();ndc.set((event.clientX-rect.left)/rect.width*2-1,1-(event.clientY-rect.top)/rect.height*2);ray.setFromCamera(ndc,camera);const meshes=layer.entries.filter(e=>!active||e.a.floor===active).map(e=>e.mesh);for(const hit of ray.intersectObjects(meshes,false)){const entry=layer.byId.get(hit.object.userData.agentId),u=hit.uv;if(!entry||!u)continue;const {atlas,b}=entry,x=Math.min(atlas.w-1,Math.floor(b.x0+u.x*(b.x1-b.x0))),y=Math.min(atlas.h-1,Math.floor(b.y1-u.y*(b.y1-b.y0)));if(atlas.pixels[(y*atlas.w+x)*4+3]<=100)continue;const models=[...layer.architecture].filter(([n,g])=>g&&(!active||n===active)).map(([,g])=>g);const obstruction=ray.intersectObjects(models,true).find(h=>{const material=Array.isArray(h.object.material)?h.object.material[h.face?.materialIndex||0]:h.object.material;return material&&!material.transparent&&material.opacity>.8});if(!obstruction||obstruction.distance>=hit.distance-.035)return entry.a;}return null;}
