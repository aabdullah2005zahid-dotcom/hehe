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
let output, delays, start, last, localURL, pending=false;

let crop;
function resizeGrid(){
  const w=video.videoWidth, h=video.videoHeight;
  if(!w || !h) return;
  const vw=canvas.clientWidth || innerWidth, vh=canvas.clientHeight || innerHeight;
  // Remove the top and bottom mattes in the supplied clip before fitting.
  const trim=localURL ? 0 : Math.round(h*Number(video.dataset.trim || 0));
  const visibleHeight=h-2*trim;
  crop=[0,trim,w,visibleHeight];
  const fit=Math.min(vw/w,vh/visibleHeight);
  const scale=Math.min(Math.max(2.4,fit*devicePixelRatio),
                       Math.sqrt(4200000/(w*visibleHeight)));
  sample.width=Math.max(1,Math.round(w*scale/W));
  sample.height=Math.max(1,Math.round(visibleHeight*scale/H));
  reader.imageSmoothingQuality="high";
  canvas.width=sample.width*W;
  canvas.height=sample.height*H;
  output=ctx.createImageData(canvas.width,canvas.height);
  output.data.fill(255);
  delays=Float32Array.from({length:sample.width*sample.height},()=>Math.random());
  last=-1;
}
function setup(){
  start=undefined;
  resizeGrid();
}
window.addEventListener("resize",()=>{
  resizeGrid();
  if(video.paused && video.readyState>=2 && output) render(performance.now());
});

function render(time){
  if(!output) setup();
  if(start===undefined) start=time;
  const reveal=Math.min(1,(time-start)/2600);
  const cols=sample.width, rows=sample.height;
  reader.drawImage(video,...crop,0,0,cols,rows);
  const pixels=reader.getImageData(0,0,cols,rows).data;
  const dst=output.data;
  for(let i=0;i<delays.length;i++){
    const r=pixels[4*i],g=pixels[4*i+1],b=pixels[4*i+2];
    const level=delays[i]>reveal?0:levels[(77*r+150*g+29*b)>>8];
    const red=Math.min(252,r*1.45+22)/255;
    const green=Math.min(251,g*1.38+22)/255;
    const blue=Math.min(239,b*1.32+22)/255;
    let offset=((i/cols|0)*H*canvas.width+i%cols*W)*4;
    for(let y=0;y<H;y++,offset+=canvas.width*4){
      let a=(y*glyphs.width+level*W)*4+3;
      for(let p=offset;p<offset+W*4;p+=4,a+=4){
        const mask=atlas[a];
        dst[p]=3+red*mask;
        dst[p+1]=4+green*mask;
        dst[p+2]=16+blue*mask;
      }
    }
  }
  ctx.putImageData(output,0,0);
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
  requestAnimationFrame(frame);
}
function frame(time){
  pending=false;
  if(video.paused) return;
  if(video.readyState>=2 && last!==video.currentTime){
    try { render(time); last=video.currentTime; }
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
video.onplaying=schedule;
video.onloadedmetadata=setup;
video.onerror=choose;
picker.onchange=()=>{
  const file=picker.files[0];
  if(!file) return;
  if(localURL) URL.revokeObjectURL(localURL);
  localURL=URL.createObjectURL(file);
  video.src=localURL;
  picker.value="";
  play();
};
canvas.onclick=()=>{
  if(button.hidden) video.paused ? play() : video.pause();
};
document.onkeydown=e=>{
  if(e.key.toLowerCase()==="o") picker.click();
  if(e.code==="Space" && button.hidden){e.preventDefault();canvas.click();}
};
promptUser("Start",play);

