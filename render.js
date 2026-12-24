"use strict";
const video = document.querySelector("video");
const canvas = document.querySelector("canvas");
const ctx = canvas.getContext("2d", {alpha:false});
const sample = document.createElement("canvas");
const reader = sample.getContext("2d", {willReadFrequently:true});
const button = document.querySelector("button");
const picker = document.querySelector("input");
const ramp = " .,:;!i+cxvuoahkwM#@";
const W = 8, H = 12;
const glyphs = document.createElement("canvas");
glyphs.width = W*ramp.length;
glyphs.height = H;
const ink = glyphs.getContext("2d");
ink.font = "bold 12px Consolas,monospace";
ink.textAlign = "center";
ink.fillStyle = "white";
for(let i=0;i<ramp.length;i++) ink.fillText(ramp[i],(i+.5)*W,10,W);
const atlas = ink.getImageData(0,0,glyphs.width,H).data;
const levels = Uint8Array.from({length:256}, (_,i) =>
  Math.round(Math.max(0,Math.min(1,(i-9)/223))**.75*(ramp.length-1)));
let output, delays, last, localURL, pending=false;
const arrival=.66;

// Keep the glitter separate from the character grid so it can spill into the margins.
const glitter=document.createElement("canvas");
glitter.setAttribute("aria-hidden","true");
glitter.style.cssText="pointer-events:none;object-fit:fill";
canvas.after(glitter);
const glow=glitter.getContext("2d");
const reduced=matchMedia("(prefers-reduced-motion: reduce)");
// Determine the device once. Resizing a laptop window must never switch quality modes.
const mobileDevice=matchMedia("(pointer: coarse)").matches &&
  !matchMedia("(any-pointer: fine)").matches;
// Corresponding portrait heights. Other aspect ratios keep the same pixel budget.
const heights=[1200,1440,1680,1920,2160,2400,2700,3000,3324]; // 3:4 up to UHD pixel count
// Evaluate displayed animation cadence, not skipped callbacks from a 60 fps source.
let tier=0, nextUpgrade=0, samples=0, busy=0, duration=0, stalls=0, healthy=0, slow=0;
function resetMeasurements(){
  samples=busy=duration=stalls=healthy=slow=0;
}
function adapt(time,cost,gap){
  if(!mobileDevice) return;
  samples++;
  duration+=gap;
  busy+=cost;
  if(gap>55) stalls++;
  if(duration<990) return;
  const fps=1000*samples/duration;
  const average=busy/samples;
  // A stable lower-rate source or a single delayed frame is not overload.
  const struggling=(fps<26 && (average>23 || stalls>=3)) ||
                    (fps<29 && stalls>=5);
  slow=struggling ? slow+1 : 0;
  healthy=fps>=29 && average<22 && stalls<=1 ? healthy+1 : 0;
  samples=busy=duration=stalls=0;
  if(slow>=2 && tier>0){
    tier--;
    nextUpgrade=time+8000;
  } else if(healthy>=2 && tier<heights.length-1 && time>=nextUpgrade){
    tier++;
    nextUpgrade=time+2000;
  } else return;
  resetMeasurements();
  output=null;
}
let lastPaint=-Infinity;
const stars=Array.from({length:84},(_,i)=>({
  side:i%2?1:-1, edge:Math.random(), y:Math.random(),
  phase:Math.random(), speed:0.12+Math.random()*.16,
  radius:i%6===0?6+Math.random()*7:1+Math.random()*2,
  color:i%3===0?"#ffb5cd":"#ffe2ae"
}));
function drawGlitter(t,reveal){
  const w=glitter.width,h=glitter.height;
  glow.clearRect(0,0,w,h);
  if(reduced.matches) return;
  const half=Math.min(w,h*canvas.width/canvas.height)/2;
  const unit=Math.min(w,h)/600;
  glow.globalCompositeOperation="lighter";
  for(let index=0;index<(mobileDevice?36:stars.length);index++){
    const s=stars[index];
    const phase=(s.phase+t*s.speed)%1;
    const pulse=Math.sin(Math.PI*phase)**3;
    if(pulse<.04) continue;
    const distance=s.edge<.64 ? half*(.72+s.edge*.55) :
      Math.min(half,w*.43)+(w/2-Math.min(half,w*.43))*(s.edge-.64)/.36;
    const x=w/2+s.side*distance+Math.sin(t*.7+s.y*30)*unit*6;
    const y=((s.y+1-phase*.14)%1)*h;
    const r=unit*s.radius*(.45+.55*pulse);
    glow.globalAlpha=pulse*Math.min(1,reveal*4)*(.66+.34*(1-reveal));
    const halo=glow.createRadialGradient(x,y,0,x,y,r*2.2);
    halo.addColorStop(0,s.color+"99");
    halo.addColorStop(1,s.color+"00");
    glow.fillStyle=halo;
    glow.fillRect(x-r*2.2,y-r*2.2,r*4.4,r*4.4);
    glow.fillStyle=s.color;
    glow.beginPath();
    if(s.radius>5){
      glow.moveTo(x,y-r*1.3);
      glow.quadraticCurveTo(x+r*.08,y-r*.08,x+r,y);
      glow.quadraticCurveTo(x+r*.08,y+r*.08,x,y+r*1.3);
      glow.quadraticCurveTo(x-r*.08,y+r*.08,x-r,y);
      glow.quadraticCurveTo(x-r*.08,y-r*.08,x,y-r*1.3);
    } else glow.arc(x,y,r*.55,0,Math.PI*2);
    glow.fill();
  }
}

let crop;
function resizeGrid(){
  const w=video.videoWidth, h=video.videoHeight;
  if(!w || !h) return;
  const vw=canvas.clientWidth || innerWidth, vh=canvas.clientHeight || innerHeight;
  const density=Math.min(mobileDevice?1.2:2,devicePixelRatio,2048/Math.max(vw,vh));
  glitter.width=Math.round(vw*density);
  glitter.height=Math.round(vh*density);
  // Remove the top and bottom mattes in the supplied clip before fitting.
  const trim=localURL ? 0 : Math.round(h*Number(video.dataset.trim || 0));
  const visibleHeight=h-2*trim;
  crop=[0,trim,w,visibleHeight];
  const scale=heights[mobileDevice ? tier : heights.length-1]*Math.sqrt(.75/(w*visibleHeight));
  const width=Math.max(1,Math.round(w*scale));
  const height=Math.max(1,Math.round(visibleHeight*scale));
  sample.width=Math.max(1,Math.ceil(width/W));
  sample.height=Math.max(1,Math.ceil(height/H));
  reader.imageSmoothingQuality="high";
  // Keep complete glyphs in the buffer and center the grid on the exact canvas.
  output=ctx.createImageData(sample.width*W,sample.height*H);
  canvas.width=width;
  canvas.height=height;
  // Center the title in the actual top letterbox, with a small overlay on wide displays.
  const topGap=Math.max(0,(vh-vw*height/width)/2);
  const titleSpace=topGap>=48 ? topGap : Math.min(100,Math.max(50,vh*.13));
  document.documentElement.style.setProperty("--title-space",titleSpace+"px");
  output.data.fill(255);
  delays=Float32Array.from({length:sample.width*sample.height},(_,i)=>{
    const x=(i%sample.width+.5)/sample.width-.5;
    const y=(Math.floor(i/sample.width)+.5)/sample.height-.5;
    return 1.85*Math.hypot(x,y)+.65*Math.random();
  });
  last=-1;
}
function setup(){
  tier=mobileDevice ? 0 : heights.length-1;
  nextUpgrade=performance.now()+2600;
  resetMeasurements();
  lastPaint=-Infinity;
  resizeGrid();
}
window.addEventListener("resize",()=>{
  resizeGrid();
  if(video.paused && video.readyState>=2 && output) render(performance.now());
});

function render(time){
  if(!output) resizeGrid();
  const elapsed=reduced.matches ? 3 : video.currentTime;
  const reveal=Math.min(1,elapsed/2.65);
  const cols=sample.width, rows=sample.height;
  reader.drawImage(video,...crop,0,0,cols,rows);
  const pixels=reader.getImageData(0,0,cols,rows).data;
  const dst=output.data;
  // Clear once so flying characters can overlap neighboring cells.
  if(reveal<1){
    dst.set([3,4,16,255]);
    for(let n=4;n<dst.length;n*=2) dst.copyWithin(n,0,n);
  }
  for(let i=0;i<delays.length;i++){
    const age=elapsed-delays[i];
    if(age<0) continue;
    const r=pixels[4*i],g=pixels[4*i+1],b=pixels[4*i+2];
    const level=levels[(77*r+150*g+29*b)>>8];
    const red=Math.min(252,r*1.45+22)/255;
    const green=Math.min(251,g*1.38+22)/255;
    const blue=Math.min(239,b*1.32+22)/255;
    if(age<arrival){
      if(!level) continue;
      const t=age/arrival, depth=(1-t)**3;
      const size=1+3.6*depth;
      const col=i%cols, row=i/cols|0;
      const x0=Math.round((col+.5-size/2)*W+(col-cols/2)*W*.22*depth);
      const y0=Math.round((row+.5-size/2)*H+(row-rows/2)*H*.22*depth);
      const opacity=Math.min(1,t*5)/size;
      const right=Math.min(output.width,x0+Math.round(W*size));
      const bottom=Math.min(output.height,y0+Math.round(H*size));
      for(let y=Math.max(0,y0);y<bottom;y++){
        const line=(Math.floor((y-y0)/size)*glyphs.width+level*W)*4+3;
        for(let x=Math.max(0,x0);x<right;x++){
          const a=atlas[line+4*Math.floor((x-x0)/size)]*opacity;
          if(!a) continue;
          const p=(y*output.width+x)*4;
          dst[p]=Math.max(dst[p],3+red*a);
          dst[p+1]=Math.max(dst[p+1],4+green*a);
          dst[p+2]=Math.max(dst[p+2],16+blue*a);
        }
      }
      continue;
    }
    let offset=((i/cols|0)*H*output.width+i%cols*W)*4;
    for(let y=0;y<H;y++,offset+=output.width*4){
      let a=(y*glyphs.width+level*W)*4+3;
      for(let p=offset;p<offset+W*4;p+=4,a+=4){
        const mask=atlas[a];
        dst[p]=3+red*mask;
        dst[p+1]=4+green*mask;
        dst[p+2]=16+blue*mask;
      }
    }
  }
  ctx.putImageData(output,Math.floor((canvas.width-output.width)/2),Math.floor((canvas.height-output.height)/2));
  drawGlitter(video.currentTime,reveal);
}

function promptUser(label,action){
  button.hidden=false;
  button.textContent=label;
  button.onclick=action;
}
function choose(){ promptUser("Choose a local video",()=>picker.click()); }
function schedule(){
  if(pending || video.paused) return;
  pending=true;
  if(video.requestVideoFrameCallback) video.requestVideoFrameCallback(frame);
  else requestAnimationFrame(frame);
}
function frame(time,metadata){
  pending=false;
  if(video.paused) return;
  const stamp=metadata?.mediaTime ?? video.currentTime;
  const elapsed=metadata && stamp>=last ? (stamp-last)*1000 : time-lastPaint;
  const interval=mobileDevice ? 1000/30-4 : 0;
  if(video.readyState>=2 && last!==stamp && elapsed>=interval){
    try {
      const begin=performance.now();
      const gap=time-lastPaint;
      // Exclude the introductory zoom, grid allocation and interruptions.
      const measuring=mobileDevice && output!=null && !document.hidden && !video.seeking &&
        stamp>=2.65 && gap>0 && gap<250;
      render(time);
      if(measuring) adapt(time,performance.now()-begin,gap);
      else if(mobileDevice) resetMeasurements();
      last=stamp;
      lastPaint=time;
    }
    catch(error){
      video.pause();
      console.error(error);
      choose();
      return;
    }
  }
  schedule();
}
async function play(){
  button.hidden=true;
  video.muted=false;
  try { await video.play(); schedule(); }
  catch(e){
    if(e.name==="NotAllowedError") promptUser("Start",play);
    else if(e.name!=="AbortError") choose();
  }
}
video.onplaying=()=>{
  document.body.classList.add("started","playing");
  schedule();
};
video.onpause=video.onwaiting=()=>document.body.classList.remove("playing");
video.onloadedmetadata=setup;
video.onerror=choose;
picker.onchange=()=>{
  const file=picker.files[0];
  if(!file) return;
  if(localURL) URL.revokeObjectURL(localURL);
  localURL=URL.createObjectURL(file);
  document.body.classList.remove("started");
  video.src=localURL;
  picker.value="";
  play();
};
canvas.onclick=()=>{
  if(button.hidden) video.paused ? play() : video.pause();
};
document.onkeydown=e=>{
  if(e.target===fullButton && e.code==="Space") return;
  if(e.key.toLowerCase()==="o") picker.click();
  if(e.code==="Space" && button.hidden){e.preventDefault();canvas.click();}
};
promptUser("Start",play);

const fullButton=document.getElementById("fullscreen");
const hint=document.getElementById("hint");
let hintTimer;
function inFullscreen(){
  return Boolean(document.fullscreenElement || document.webkitFullscreenElement);
}
function syncFullscreen(){
  const active=inFullscreen();
  fullButton.title=active ? "Exit fullscreen" : "Enter fullscreen";
  fullButton.setAttribute("aria-label",fullButton.title);
  fullButton.setAttribute("aria-pressed",String(active));
  hint.textContent="";
}
document.addEventListener("fullscreenchange",syncFullscreen);
document.addEventListener("webkitfullscreenchange",syncFullscreen);
fullButton.onclick=async()=>{
  const root=document.documentElement;
  try {
    if(inFullscreen()){
      await (document.exitFullscreen || document.webkitExitFullscreen).call(document);
    } else {
      // Keep the ASCII canvas, glitter and controls together in fullscreen.
      await (root.requestFullscreen || root.webkitRequestFullscreen).call(root);
    }
    syncFullscreen();
  } catch {
    hint.textContent=/iPhone|iPad|iPod/.test(navigator.userAgent)
      ? "For more screen space, open this page in Safari, tap Share, then Add to Home Screen and open the saved icon."
      : "Fullscreen is unavailable here. Try opening the link directly in your browser.";
    clearTimeout(hintTimer);
    hintTimer=setTimeout(()=>{hint.textContent="";},7000);
  }
};
