import { html, useEffect, useRef } from './lib.js';
import { motion } from './motion.js';

// ---------- shared shader parts ----------
const HEAD = `#version 300 es
precision highp float;
uniform vec2 size; uniform float time; uniform vec3 accent; uniform float power; uniform float page; uniform vec2 pointer; uniform float follow;
out vec4 color;
// Integer hash: fractional methods round in some cells and leave vertical cuts in the picture.
float hash(vec2 p){uvec2 q=floatBitsToUint(p+.5)*uvec2(1597334673u,3812015801u);uint n=(q.x^q.y)*1597334673u;n^=n>>15;n*=2654435769u;return float(n>>8)/16777216.;}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float v=0.,a=.5;for(int i=0;i<4;i++){v+=a*noise(p);p=mat2(1.6,1.2,-1.2,1.6)*p;a*=.5;}return v;}
// Fine grain that prevents banding in dark gradients
vec3 grain(vec3 c){return c+(hash(gl_FragCoord.xy+fract(time)*71.)-.5)/170.;}
const vec3 BASE=vec3(.043,.043,.047);
`;

const BACKDROPS = {
  aurora: { scale: 0.5, code: `
void main(){
  vec2 p=gl_FragCoord.xy/size.y; p.x+=page*.22; float t=time*.035;
  vec2 q=vec2(fbm(p*1.1+t),fbm(p*1.1+vec2(5.2,1.3)-t));
  float n=fbm(p*1.3+q*1.9+vec2(t*.6,-t*.4));
  float m=fbm(p*.8-q*1.4+vec2(9.,3.)+t*.5);
  float glow=smoothstep(.36,.80,n)*(.45+.55*smoothstep(.2,.8,q.y));
  float pale=smoothstep(.38,.82,m);
  vec3 c=BASE+accent*pow(glow,1.7)*1.1*power+vec3(.62,.64,.72)*pale*.20*power;
  c+=follow*accent*.10*power*exp(-3.5*length(gl_FragCoord.xy/size-pointer));
  color=vec4(grain(c),1.);
}` },
  silk: { scale: 0.75, code: `
void main(){
  vec2 p=gl_FragCoord.xy/size.y; float ratio=size.x/size.y; p.x+=page*.18; float t=time*.12; vec3 c=BASE;
  for(int i=0;i<7;i++){
    float k=float(i); float x=p.x/ratio;
    float y=.5+.23*sin(x*3.1+t+k*.33)*cos(x*1.7-t*.6+k*.12)+.06*sin(x*7.+t*1.4+k*.7);
    float d=abs(p.y-y); float w=.0016+.010*pow(.5+.5*sin(x*4.-t+k),2.);
    float line=w/(d+w*.9); line*=line;
    c+=mix(vec3(.75,.76,.82),accent,smoothstep(.15,.9,sin(x*2.6+k*.45+t*.5)*.5+.5))*line*.16*power;
    c+=accent*exp(-d*9.)*.018*power;
  }
  color=vec4(grain(c),1.);
}` },
  contour: { scale: 1, code: `
void main(){
  vec2 p=gl_FragCoord.xy/size.y; p.x+=page*.2; float t=time*.018;
  float h=noise(p*1.7+vec2(t,-t))*.6+noise(p*3.7+vec2(-t*1.3,t)+7.)*.28+noise(p*8.1-t+3.)*.12; h+=follow*.06*exp(-6.*length(gl_FragCoord.xy/size-pointer));
  float v=h*24.; float w=max(fwidth(v),.0005);
  float line=1.-smoothstep(0.,1.5,abs(fract(v-.5)-.5)/w);
  float level=floor(v); float mark=step(abs(mod(level,6.)-2.),.5);
  vec3 c=BASE+vec3(.05)*h*power;
  c+=mix(vec3(.30,.30,.33),accent,mark)*line*(mark>.5?.8:.5)*power;
  color=vec4(c,1.);
}` },
  stars: { scale: 1, code: `
float layer(vec2 p,float s,float t){
  vec2 g=p*s,i=floor(g),f=fract(g)-.5; float r=hash(i); if(r<.82)return 0.;
  vec2 o=(vec2(hash(i+3.1),hash(i+7.7))-.5)*.7; float d=length(f-o)/s;
  float tw=.6+.4*sin(t*(.6+2.*hash(i+1.7))+r*40.);
  return smoothstep(.0021*(.5+r),.0,d)*tw;
}
void main(){
  vec2 p=gl_FragCoord.xy/size.y; vec2 drift=(pointer-.5)*.02; float t=time;
  float n=fbm(p*1.4+vec2(page*.08,t*.004)); float k=fbm(p*2.2+n*1.6-vec2(t*.006,0));
  vec3 c=BASE*.7+accent*smoothstep(.45,.95,k)*.38*power+vec3(.45,.47,.55)*smoothstep(.5,.95,n)*.14*power;
  for(int i=0;i<4;i++){float z=float(i); c+=vec3(.95,.96,1.)*layer(p+vec2(page*(.04+.07*z)+t*.0012*(z+1.),0.)+drift*(z+1.)+z*13.7,30.-z*6.,t)*(.35+.2*z)*(.5+.5*power);}
  color=vec4(grain(c),1.);
}` },
};
BACKDROPS.music = BACKDROPS.aurora;

// Clock card: a mountain lake that follows the real sun times and weather.
const VALLEY = `
uniform float day; uniform float dusk; uniform vec2 sun; uniform float moon; uniform float cloud; uniform float rain; uniform float snow; uniform float fog;
float ridge(float x,float f,float s){float v=0.,a=.5;x=x*f+s;for(int i=0;i<5;i++){float n=noise(vec2(x,s));v+=a*(1.-abs(2.*n-1.));x=x*2.03+1.7;a*=.5;}return v;}
vec3 skyAt(vec2 p,float ratio,float show){
  float y=clamp((p.y-.3)/.7,0.,1.);
  vec3 night=mix(vec3(.150,.152,.175),vec3(.036,.036,.044),pow(y,.65));
  vec3 noon=mix(vec3(.80,.80,.82),vec3(.965,.965,.973),y);
  vec3 low=mix(vec3(.30,.30,.33)+accent*.42,vec3(.07,.07,.085),pow(y,.5));
  vec3 c=mix(night,noon,day); c=mix(c,low,dusk);
  vec2 d=p-vec2(sun.x*ratio,sun.y); float r=length(d);
  vec3 lamp=mix(accent,vec3(.93,.93,.95),moon);
  c+=lamp*exp(-r*mix(5.5,8.,moon))*mix(.42,.16,day)*(1.-.6*cloud)*(.4+.6*show);
  if(show>.5&&day<.6){
    float stars=0.; for(int i=0;i<2;i++){float s=26.+18.*float(i);vec2 g=p*s+float(i)*9.;vec2 q=floor(g);float h=hash(q);
      if(h>.86){vec2 o=(vec2(hash(q+3.),hash(q+5.))-.5)*.7;stars+=smoothstep(.07,0.,length(fract(g)-.5-o))*(.55+.45*sin(time*(.5+2.*h)+h*50.));}}
    c+=stars*(1.-day)*(1.-dusk*.6)*(1.-cloud*.85)*.75*smoothstep(.38,.6,p.y);
    float shot=fract(time/37.); vec2 a=vec2(ratio*(.1+.5*hash(vec2(floor(time/37.),2.))),.97); vec2 v=p-a-vec2(1.,-.42)*shot*26.;
    float along=dot(v,normalize(vec2(1.,-.42))),side=abs(dot(v,normalize(vec2(.42,1.))));
    c+=step(shot,.04)*smoothstep(.0022,0.,side)*smoothstep(-.2,0.,along)*step(along,0.)*(1.-day)*(1.-cloud)*.8;
  }
  float edge=1.5/size.y; float disc=smoothstep(.135+edge,.135-edge,r);
  vec3 face=mix(accent,vec3(.95,.95,.97)-.15*smoothstep(.40,.70,fbm(d*10.+vec2(21.3,8.1))),moon);
  c=mix(c,face,show*disc*(1.-.55*cloud*(1.-moon*.4)));
  float band=fbm(vec2(p.x*1.5-time*.012,p.y*6.5)); float veil=smoothstep(.66-.34*cloud,.95-.2*cloud,band)*smoothstep(.34,.62,p.y);
  c=mix(c,mix(mix(vec3(.19,.19,.215),vec3(.90,.90,.92),day),vec3(.30,.27,.28)+accent*.12,dusk),veil*(.35+.5*cloud));
  return c;
}
vec3 scene(vec2 p,float ratio){
  vec3 c=skyAt(p,ratio,1.); vec3 air=skyAt(vec2(p.x,.42),ratio,0.);
  for(int i=0;i<5;i++){
    float k=float(i)/4.; float x=p.x+page*(.02+.10*k)+(pointer.x-.5)*(.005+.035*k);
    float rise=mix(.30,1.,smoothstep(.15,.72,p.x/ratio)); rise=mix(rise,1.-.75*smoothstep(.25,.8,p.x/ratio),step(2.5,float(i)));
    float h=.345+(.36-.30*k)*rise*(ridge(x,1.25+k*1.3,float(i)*17.3+2.)-.28);
    float edge=1.4/size.y; float m=smoothstep(h+edge,h-edge,p.y);
    vec3 rock=mix(air*.86,mix(vec3(.052,.052,.060),vec3(.135,.135,.15),day),pow(k*.82+.18,.62));
    float lit=smoothstep(.05,0.,h-p.y)*(1.-k)*.5; rock+=mix(accent,vec3(.5),max(moon,day*.5))*lit*.22;
    rock=mix(rock,air,(1.-smoothstep(.0,.13+.1*fog,p.y-.335+.035*noise(vec2(p.x*3.+time*.03,k*9.))))*(.42-.3*k+.5*fog));
    c=mix(c,rock,m);
  }
  return c;
}
void main(){
  vec2 p=gl_FragCoord.xy/size.y; float ratio=size.x/size.y; const float shore=.345; vec3 c;
  if(p.y>shore)c=scene(p,ratio);
  else{
    float deep=(shore-p.y)/shore; float wave=(noise(vec2(p.x*9.,p.y*95.+time*.75))-.5)*.030*(.25+deep)+(noise(vec2(p.x*26.+time*.3,p.y*210.-time*1.1))-.5)*.011*(.2+deep);
    vec2 q=vec2(p.x+wave*.7,shore+(shore-p.y)*1.25+wave); c=scene(q,ratio);
    c=mix(c*.72,vec3(.050,.050,.057),smoothstep(0.,.62,deep)*.93);
    float lane=abs(p.x-sun.x*ratio); c+=mix(accent,vec3(.8),moon)*exp(-lane*lane*70./(.4+deep*2.))*smoothstep(.56,.80,noise(vec2(p.x*20.,p.y*120.+time*.9)))*(1.-deep)*.30*(1.-.6*cloud);
    c+=.10*exp(-abs(p.y-shore)*260.)*(1.-day*.5);
  }
  if(rain>0.){float r=0.;for(int i=0;i<3;i++){float z=1.+float(i)*.7;vec2 g=vec2((p.x+p.y*.12)*62./z,p.y*3.2/z+time*(2.6+.5*float(i)));g.y+=hash(vec2(floor(g.x),float(i)*5.))*9.;vec2 q=floor(g);float h=hash(q+float(i)*31.);
    r+=step(.80,h)*smoothstep(.10,0.,abs(fract(g.x)-.5))*smoothstep(0.,.5,fract(g.y))*smoothstep(1.,.75,fract(g.y))*(.5/z);}
    c=mix(c,mix(vec3(.72,.73,.78),vec3(.34,.34,.38),day*step(shore,p.y)),r*.42*rain);}
  if(snow>0.){float s=0.;for(int i=0;i<4;i++){float z=8.+6.*float(i);vec2 g=vec2(p.x+sin(time*.4+p.y*4.+float(i))*.02,p.y+time*(.10-.015*float(i)))*z;vec2 q=floor(g);
    if(hash(q+float(i))>.45)s+=smoothstep(.15,.02,length(fract(g)-.5-(vec2(hash(q+2.),hash(q+4.))-.5)*.6))*(.9-.17*float(i));}
    c=mix(c,vec3(.97),min(1.,s)*.85*snow);}
  color=vec4(grain(c),1.);
}`;

// ---------- drawing loop ----------
const VERTEX = '#version 300 es\nin vec2 p;void main(){gl_Position=vec4(p,0.,1.);}';
const active = new Set();
let frame = 0;
let timer = 0;

// Starts the loop if no drawing is pending. Also called when the power mode changes.
export function wakeScenes() {
  clearTimeout(timer);
  timer = 0;
  if (!frame && active.size) frame = requestAnimationFrame(loop);
}

// Draws at full speed on touch and at 30 frames per second when idle. In power saver time stops, and the scene is drawn now and then only to stay current.
function loop(now) {
  frame = 0;
  if (!active.size) return;
  if (motion.saving) {
    for (const scene of active) {
      if (scene.last && now - scene.last < 4000) continue;
      scene.last = now;
      scene.draw(scene.time);
    }
    timer = setTimeout(wakeScenes, 1000);
    return;
  }
  frame = requestAnimationFrame(loop);
  const calm = now > motion.busyUntil;
  for (const scene of active) {
    if (calm && now - scene.last < 30) continue;
    scene.time += Math.min(0.1, Math.max(0, (now - (scene.last || now)) / 1000));
    scene.last = now;
    scene.draw(scene.time);
  }
}

class Scene {
  constructor(canvas, code, scale, values) {
    this.canvas = canvas;
    this.code = code;
    this.scale = scale;
    this.values = values;
    this.last = 0;
    this.time = performance.now() / 1000;
    this.lost = event => event.preventDefault();
    this.back = () => this.build();
    canvas.addEventListener('webglcontextlost', this.lost);
    canvas.addEventListener('webglcontextrestored', this.back);
    this.build();
  }

  build() {
    const gl = this.canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, powerPreference: 'low-power', desynchronized: false });
    this.gl = gl;
    if (!gl) return;
    const program = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, HEAD + this.code]]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS) && !gl.isContextLost()) console.error('[scene]', gl.getShaderInfoLog(shader));
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const at = gl.getAttribLocation(program, 'p');
    gl.enableVertexAttribArray(at);
    gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
    this.program = program;
    this.places = new Map();
  }

  put(name, value) {
    const { gl } = this;
    if (!this.places.has(name)) this.places.set(name, gl.getUniformLocation(this.program, name));
    const place = this.places.get(name);
    if (!place) return;
    if (!Array.isArray(value)) gl.uniform1f(place, value);
    else if (value.length === 2) gl.uniform2f(place, ...value);
    else gl.uniform3f(place, ...value);
  }

  draw(time) {
    const { gl, canvas } = this;
    if (!gl || gl.isContextLost()) return;
    const width = Math.max(1, Math.round(canvas.clientWidth * devicePixelRatio * this.scale));
    const height = Math.max(1, Math.round(canvas.clientHeight * devicePixelRatio * this.scale));
    if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height; gl.viewport(0, 0, width, height); }
    this.put('size', [width, height]);
    this.put('time', time % 4000);
    this.put('page', motion.page);
    this.put('pointer', motion.follow ? [motion.pointerX, 1 - motion.pointerY] : [0.5, 0.5]);
    this.put('follow', motion.follow ? 1 : 0);
    for (const [name, value] of Object.entries(this.values())) this.put(name, value);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  stop() {
    active.delete(this);
    this.canvas.removeEventListener('webglcontextlost', this.lost);
    this.canvas.removeEventListener('webglcontextrestored', this.back);
    this.gl?.getExtension('WEBGL_lose_context')?.loseContext();
  }
}

const linear = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
const ease = (from, to, k) => from.map((v, i) => v + (to[i] - v) * k);

function Canvas({ code, scale, values, paused }) {
  const canvas = useRef(null);
  const scene = useRef(null);
  const read = useRef(values);
  read.current = values;
  useEffect(() => {
    scene.current = new Scene(canvas.current, code, scale, () => read.current());
    return () => scene.current.stop();
  }, [code]);
  useEffect(() => {
    if (paused) { active.delete(scene.current); return; }
    active.add(scene.current);
    scene.current.last = 0;
    wakeScenes();
  }, [paused, code]);
  return html`<canvas ref=${canvas} aria-hidden="true"></canvas>`;
}

export function Backdrop({ kind, accent, art, strength, paused }) {
  const shown = useRef(linear(accent));
  const scene = BACKDROPS[kind];
  if (!scene) return null;
  const goal = linear(kind === 'music' && art ? lift(art) : accent);
  return html`<div class="backdrop"><${Canvas} key=${scene.code.length} code=${scene.code} scale=${scene.scale} paused=${paused} values=${() => {
    shown.current = ease(shown.current, goal, motion.saving ? 1 : 0.04);
    return { accent: shown.current, power: strength / 60 };
  }} /></div>`;
}

// Cover colors arrive darkened for readable text and are brightened again in the background.
function lift(hex) {
  const rgb = linear(hex);
  const k = 0.85 / Math.max(...rgb, 0.1);
  return `#${rgb.map(v => Math.round(Math.min(1, v * k) * 255).toString(16).padStart(2, '0')).join('')}`;
}

const smooth = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

// Position of the sun and moon, daylight and weather. All values are between 0 and 1.
export function skyState(now, weather) {
  const clock = t => { const d = new Date(now); const s = new Date(t); d.setHours(s.getHours(), s.getMinutes(), 0, 0); return d.getTime(); };
  const rise = weather?.sunrise ? clock(weather.sunrise) : new Date(now).setHours(7, 0, 0, 0);
  const fall = weather?.sunset ? clock(weather.sunset) : new Date(now).setHours(19, 0, 0, 0);
  const minute = 60000;
  const day = smooth(5 * minute, 80 * minute, now - rise) * smooth(5 * minute, 80 * minute, fall - now);
  const near = Math.min(Math.abs(now - rise), Math.abs(now - fall));
  const dusk = 1 - smooth(25 * minute, 85 * minute, near);
  const up = now > rise - 20 * minute && now < fall + 20 * minute;
  const nightLength = 24 * 60 * minute - (fall - rise);
  const part = up ? (now - rise) / (fall - rise) : (now > fall ? now - fall : now + 24 * 60 * minute - fall) / nightLength;
  const t = Math.min(1, Math.max(0, part));
  const sky = weather?.sky || '';
  return {
    day, dusk, sun: [0.66 + t * 0.2, 0.47 + Math.sin(t * Math.PI) * 0.29], moon: up ? 0 : 1,
    cloud: /partly/.test(sky) ? 0.4 : /clear/.test(sky) ? 0.05 : sky ? 0.85 : 0.2,
    rain: /showers|thunderstorm/.test(sky) && !/snow/.test(sky) ? 1 : /rain/.test(sky) ? 0.8 : /drizzle/.test(sky) ? 0.4 : 0,
    snow: /snow/.test(sky) ? 1 : 0, fog: /sis/.test(sky) ? 1 : 0.1,
  };
}

export function Valley({ now, weather, accent, paused }) {
  const state = skyState(now, weather);
  return html`<${Canvas} code=${VALLEY} scale=${1} paused=${paused} values=${() => ({ ...state, accent: linear(accent), power: 1 })} />`;
}
