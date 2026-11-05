import { rotation, particleVertex, particleFragment } from './scene.js';

const vertex = `
attribute vec3 aPosition,aNormal;
uniform mat3 uView,uTurn;uniform float uAspect;
varying vec3 vPosition,vNormal,vLocal;
void main(){
 vLocal=aPosition;vPosition=uView*uTurn*aPosition;vNormal=uView*uTurn*aNormal;
 float d=8.-vPosition.z;
 gl_Position=vec4(vPosition.x*3.7/uAspect,vPosition.y*3.7,(d*30.1-6.)/29.9,d);
}`;
const fragment = `
precision highp float;
uniform float uKind;
varying vec3 vPosition,vNormal,vLocal;
void main(){
 vec3 n=normalize(vNormal),v=normalize(vec3(0.,0.,8.)-vPosition),r=reflect(-v,n);
 float fresnel=pow(1.-max(dot(n,v),0.),3.);
 float key=max(dot(n,normalize(vec3(-.7,1.,1.3))),0.);
 float softbox=exp(-pow((r.x+.42)*3.8,2.)-pow((r.y-.5)*2.,2.));
 float strip=exp(-pow((r.x-.55)*14.,2.)-pow((r.y+.1)*1.3,2.));
 float back=pow(max(dot(n,normalize(vec3(.6,.25,-1.))),0.),2.);
 float coreLight=max(dot(n,normalize(-vPosition)),0.)/(.4+dot(vPosition,vPosition));
 vec3 base=mix(vec3(.24,.27,.32),vec3(.19,.035,.38),uKind);
 float brushing=.97+.03*sin(vLocal.y*400.+vLocal.x*35.);
 vec3 color=base*(.22+key*.8)*brushing;
 color+=vec3(.88,.93,1.)*(softbox*1.4+strip*.7)*(1.-uKind*.28);
 color+=vec3(.48,.16,.92)*(back*.6+fresnel*.35);
 color+=(1.-uKind)*vec3(.55,.16,1.)*coreLight*1.15;
 color+=uKind*vec3(.52,.19,.95)*(.4+fresnel*.7);
 gl_FragColor=vec4(pow(vec3(1.)-exp(-color*1.7),vec3(.83)),1.);
}`;

const haloVertex = `
attribute vec2 aPosition;
varying vec2 vClip;
void main(){vClip=aPosition;gl_Position=vec4(aPosition,0.,1.);}`;
const haloFragment = `
precision highp float;
uniform float uAspect,uTime;
varying vec2 vClip;
void main(){
 vec2 p=vClip*vec2(uAspect,1.)*8./3.7;
 float radius=dot(p,p),breath=.96+.04*sin(uTime*.55);
 vec2 offset=p-vec2(-.65,.4);
 vec3 light=vec3(.42,.12,.95)*exp(-radius*.85)*.24;
 light+=vec3(.62,.19,1.)*exp(-radius*3.)*.45;
 light+=vec3(.6,.09,.65)*exp(-dot(offset,offset)*1.6)*.1;
 float edge=1.-smoothstep(.72,1.,max(abs(vClip.x),abs(vClip.y)));
 gl_FragColor=vec4(pow(light*breath*1.2,vec3(.85))*edge,1.);
}`;

export function createResumeScene(canvas, initiallyPaused = false) {
  const gl = canvas.getContext('webgl', { alpha: false, antialias: true, powerPreference: 'low-power' });
  if (!gl) throw new Error('WebGL unavailable');
  function surface(fn, nu, nv) {
    const values = [];
    function point(u, v) {
      const p = fn(u, v), a = fn(u + .0001, v), b = fn(u, v + .0001);
      const du = a.map((x, i) => x - p[i]), dv = b.map((x, i) => x - p[i]);
      const n = [du[1]*dv[2]-du[2]*dv[1], du[2]*dv[0]-du[0]*dv[2], du[0]*dv[1]-du[1]*dv[0]];
      const length = Math.hypot(...n) || 1;
      values.push(...p, ...n.map(x => x / length));
    }
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
      const u=i/nu,v=j/nv,U=(i+1)/nu,V=(j+1)/nv;
      for (const [x,y] of [[u,v],[U,v],[U,V],[u,v],[U,V],[u,V]]) point(x,y);
    }
    return values;
  }
  const torus = (radius, tube) => surface((u,v) => {
    const a=u*Math.PI*2,b=v*Math.PI*2;
    return [(radius+tube*Math.cos(b))*Math.cos(a),(radius+tube*Math.cos(b))*Math.sin(a),tube*Math.sin(b)];
  },160,32);
  const geometry = [torus(1.65,.105),torus(1.32,.085),torus(.99,.065),surface((u,v) => {
    const a=u*Math.PI*2,b=.0001+v*(Math.PI-.0002);
    return [.64*Math.sin(b)*Math.cos(a),.64*Math.cos(b),.64*Math.sin(b)*Math.sin(a)];
  },96,64)];
  const dust=[];
  let seed=931;
  const random=()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296;};
  for(let i=0;i<260;i++){
    const angle=i*2.3999632297,r=.8+Math.sqrt(random())*1.6;
    dust.push(Math.cos(angle)*r,Math.sin(angle)*r*.85,-1.2-random(),i<32?48+random()*16:1.4+random()*2,i<32?.045:.35+random()*.3,random()*6.28);
  }
  function program(v,f){
    const p=gl.createProgram();
    for(const [type,source] of [[gl.VERTEX_SHADER,v],[gl.FRAGMENT_SHADER,f]]){
      const shader=gl.createShader(type);gl.shaderSource(shader,source);gl.compileShader(shader);
      if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw new Error(gl.getShaderInfoLog(shader));
      gl.attachShader(p,shader);gl.deleteShader(shader);
    }
    gl.linkProgram(p);if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw new Error(gl.getProgramInfoLog(p));return p;
  }
  function buffer(data){const b=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,b);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(data),gl.STATIC_DRAW);return {buffer:b,count:data.length/6};}
  const locations=(p,names)=>Object.fromEntries(names.map(name=>[name,gl.getUniformLocation(p,name)]));
  let main,particles,halo,haloBuffer,haloPosition,haloUniforms,meshes,points,uniforms,particleUniforms;
  function initialize(){
    main=program(vertex,fragment);
    halo=program(haloVertex,haloFragment);
    haloBuffer=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,haloBuffer);
    gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),gl.STATIC_DRAW);
    haloPosition=gl.getAttribLocation(halo,'aPosition');haloUniforms=locations(halo,['uAspect','uTime']);
    particles=program(particleVertex.replace('10.-p.z','8.-p.z').replaceAll('3.4','3.7'),particleFragment);
    meshes=geometry.map(buffer);points=buffer(dust);
    uniforms=locations(main,['uView','uTurn','uAspect','uKind']);
    particleUniforms=locations(particles,['uPosition','uTime','uAspect','uRatio','uColor','uBreeze']);
    gl.enable(gl.DEPTH_TEST);gl.clearColor(0,0,0,1);
  }
  function bind(mesh,p){gl.bindBuffer(gl.ARRAY_BUFFER,mesh.buffer);for(let i=0;i<3;i++)gl.disableVertexAttribArray(i);['aPosition','aNormal'].forEach((name,i)=>{const a=gl.getAttribLocation(p,name);gl.enableVertexAttribArray(a);gl.vertexAttribPointer(a,3,gl.FLOAT,false,24,i*12);});}
  let paused=initiallyPaused,visible=false,lost=false,frame=0,last=0,time=0,ratio=1;
  let yaw=0,pitch=0,targetYaw=0,targetPitch=0,drag=null;
  function draw(){
    if(lost)return;
    const aspect=canvas.width/canvas.height;
    gl.viewport(0,0,canvas.width,canvas.height);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
    gl.disable(gl.BLEND);gl.disable(gl.DEPTH_TEST);gl.depthMask(false);gl.useProgram(halo);
    for(let i=0;i<3;i++)gl.disableVertexAttribArray(i);
    gl.bindBuffer(gl.ARRAY_BUFFER,haloBuffer);gl.enableVertexAttribArray(haloPosition);gl.vertexAttribPointer(haloPosition,2,gl.FLOAT,false,0,0);
    gl.uniform1f(haloUniforms.uAspect,aspect);gl.uniform1f(haloUniforms.uTime,time);gl.drawArrays(gl.TRIANGLES,0,3);
    gl.enable(gl.DEPTH_TEST);gl.depthMask(true);gl.useProgram(main);
    gl.uniform1f(uniforms.uAspect,aspect);gl.uniformMatrix3fv(uniforms.uView,false,rotation(.18+pitch,-.28+yaw,-.2));
    const turns=[rotation(.48,.35,0),rotation(-.7,.9+time*.045,.2),rotation(.65,-.65-time*.06,0),rotation(0,time*.04,0)];
    meshes.forEach((mesh,i)=>{bind(mesh,main);gl.uniformMatrix3fv(uniforms.uTurn,false,turns[i]);gl.uniform1f(uniforms.uKind,i===3?1:0);gl.drawArrays(gl.TRIANGLES,0,mesh.count);});
    gl.useProgram(particles);bind(points,particles);gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE);gl.depthMask(false);
    gl.uniform1f(particleUniforms.uAspect,aspect);gl.uniform1f(particleUniforms.uTime,time);gl.uniform1f(particleUniforms.uRatio,ratio);gl.uniform1f(particleUniforms.uBreeze,1);
    gl.uniform3fv(particleUniforms.uPosition,[0,0,0]);gl.uniform3fv(particleUniforms.uColor,[.57,.27,1]);gl.drawArrays(gl.POINTS,0,points.count);gl.depthMask(true);
  }
  function tick(now){
    frame=0;if(paused||!visible||document.hidden||lost)return;
    const dt=last?Math.min((now-last)/1000,.05):0;last=now;time+=dt;
    const ease=1-Math.exp(-dt*5);yaw+=(targetYaw-yaw)*ease;pitch+=(targetPitch-pitch)*ease;draw();frame=requestAnimationFrame(tick);
  }
  function schedule(){if(!frame&&!paused&&visible&&!document.hidden&&!lost){last=0;frame=requestAnimationFrame(tick);}}
  function stop(){cancelAnimationFrame(frame);frame=0;last=0;}
  function resize(){const rect=canvas.getBoundingClientRect();ratio=Math.min(devicePixelRatio||1,1.5);canvas.width=Math.max(1,Math.round(rect.width*ratio));canvas.height=Math.max(1,Math.round(rect.height*ratio));draw();}
  function changed(){if(paused){yaw=targetYaw;pitch=targetPitch;draw();}schedule();}
  canvas.addEventListener('pointerdown',event=>{if(event.button!==0)return;drag={id:event.pointerId,x:event.clientX,y:event.clientY,yaw:targetYaw,pitch:targetPitch};canvas.setPointerCapture(event.pointerId);});
  canvas.addEventListener('pointermove',event=>{
    if(drag&&event.pointerId===drag.id){targetYaw=drag.yaw+(event.clientX-drag.x)*.008;targetPitch=Math.max(-1,Math.min(1,drag.pitch+(event.clientY-drag.y)*.006));changed();}
  });
  canvas.addEventListener('lostpointercapture',()=>{drag=null;});
  canvas.addEventListener('pointerup',()=>{drag=null;});canvas.addEventListener('pointercancel',()=>{drag=null;});
  canvas.addEventListener('keydown',event=>{
    if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home'].includes(event.key))return;
    event.preventDefault();
    if(event.key==='Home'){targetYaw=0;targetPitch=0;}
    if(event.key==='ArrowLeft')targetYaw-=.2;if(event.key==='ArrowRight')targetYaw+=.2;
    if(event.key==='ArrowUp')targetPitch=Math.max(-1,targetPitch-.15);if(event.key==='ArrowDown')targetPitch=Math.min(1,targetPitch+.15);changed();
  });
  new ResizeObserver(resize).observe(canvas);
  new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;if(visible){draw();schedule();}else stop();}).observe(canvas);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)stop();else schedule();});
  canvas.addEventListener('webglcontextlost',event=>{event.preventDefault();lost=true;stop();canvas.parentElement.classList.remove('ready');});
  canvas.addEventListener('webglcontextrestored',()=>{try{initialize();lost=false;resize();canvas.parentElement.classList.add('ready');schedule();}catch(error){console.warn('Resume scene restore failed.',error);}});
  initialize();resize();canvas.parentElement.classList.add('ready');schedule();
  return {setPaused(value){paused=value;stop();yaw=targetYaw;pitch=targetPitch;draw();schedule();}};
}
