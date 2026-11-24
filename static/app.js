let sourceData=null, resultData=null, referenceData=null, referenceName=null, currentSection="workspace", currentOp="original", insightsVersion=0;
let editHistory=[], historyIndex=-1, imageSession=0, stateRevision=0, isProcessing=false;
let livePreviewTimer=null, livePreviewRequestId=0, livePreviewAbortController=null, livePreviewData=null, previewRequestedDuringProcessing=false;
const LIVE_PREVIEW_DEBOUNCE_MS=450;
const LIVE_PREVIEW_MAX_DIMENSION=1024;
const MAX_HISTORY_ENTRIES=9; // Original image plus the 8 most recent processing steps.
const $=id=>document.getElementById(id);
const modules={
 workspace:{title:"Quick actions",desc:"A few useful operations to get started.",controls:"quick"},
 color:{title:"Color Space Lab",desc:"Explore common color representations used in digital image processing.",items:[["grayscale","Grayscale","Convert RGB image to intensity image."],["hsv","HSV preview","Hue, saturation and value representation."],["lab","LAB preview","Perceptual lightness and color channels."],["ycrcb","YCrCb preview","Luma and chrominance representation."]]},
 pixel:{title:"Pixel & Quantization",desc:"Study sampling, quantization and binary image conversion.",items:[["sampling","Sampling factor","factor"],["quantize","Quantization levels","levels"],["binary","Threshold value","threshold"]]},
 noise:{title:"Noise & Filtering",desc:"Add Gaussian noise or reduce image noise with smoothing filters.",items:[["gaussian_noise","Noise strength","sigma"],["blur","Gaussian blur kernel","kernel"],["median","Median filter kernel","kernel"]]},
 enhance:{title:"Image Enhancement",desc:"Adjust image intensity and improve visual contrast.",items:[["brightness","Brightness","range"],["contrast","Contrast","range"],["gamma","Gamma correction","gamma"],["negative","Image negative"],["hist_eq","Histogram equalization"],["clahe","CLAHE enhancement"]]},
 histogram:{title:"Histogram Lab",desc:"Study intensity distributions, enhance contrast and match one image to a reference.",items:[["hist_eq","Histogram equalization"],["clahe","CLAHE"],["negative","Image negative"],["hist_match","Histogram matching","reference"]]},
 transform:{title:"Transform Studio",desc:"Change image orientation, dimensions and visible region.",items:[["rotate","Rotation angle","angle"],["flip_h","Flip horizontal"],["flip_v","Flip vertical"],["resize","Resize image","resize"],["crop","Crop image","crop"],["interpolate","Interpolation scale","scale"]]},
 spatial:{title:"Spatial Filtering",desc:"Apply neighbourhood-based smoothing filters to reduce image noise.",items:[["mean_filter","Mean filter kernel","kernel"],["blur","Gaussian filter kernel","kernel"],["median","Median filter kernel","kernel"],["bilateral","Bilateral filter diameter","diameter"]]},
 edges:{title:"Edge Detection",desc:"Compare gradient-based and Canny edge detection operators.",items:[["sobel","Sobel operator"],["prewitt","Prewitt operator"],["roberts","Roberts operator"],["edge","Canny operator"]]},
 segmentation:{title:"Image Segmentation",desc:"Separate foreground regions using thresholding and clustering.",items:[["binary","Global threshold","threshold"],["adaptive_thresh","Adaptive threshold block","block"],["otsu","Otsu thresholding"],["kmeans","K-Means cluster count","clusters"],["connectivity","Connected components threshold","threshold"]]},
 morphology:{title:"Morphology Lab",desc:"Explore shape-based operations on binary and grayscale image structures.",items:[["erode","Erosion iterations","iterations"],["dilate","Dilation iterations","iterations"],["opening","Morphological opening"],["closing","Morphological closing"],["skeleton","Skeletonization"]]},
 frequency:{title:"Frequency & Compression",desc:"Explore Fourier-domain filtering and JPEG compression quality.",items:[["fft_low","Low-pass filter radius","radius"],["fft_high","High-pass filter radius","radius"],["jpeg","JPEG quality","quality"]]},
 features:{title:"Feature Extraction",desc:"Visualize local image features, corners and object contours.",items:[["harris","Harris corner detector"],["orb","ORB keypoints"],["contours","Contour detection"]]}
};
function toast(s){$("toast").textContent=s;$("toast").classList.add("show");setTimeout(()=>$("toast").classList.remove("show"),2200)}
function setPreviewStatus(message, state="idle"){
 const status=$("previewStatus");
 if(!status)return;
 status.textContent=message;
 status.dataset.state=state;
}
function showCanvasImage(imageData,stateLabel="CURRENT RESULT"){
 if(!imageData)return;
 $("imageStage").classList.add("has-image");
 $("imageStage").querySelector(".empty-state").hidden=true;
 $("resultImage").hidden=false;
 $("resultImage").src=imageData;
 setComparisonPreview("processedThumb","processedThumbEmpty",imageData);
 $("canvasState").textContent=stateLabel;
}
function cancelLivePreview(restoreCommitted=true, message="Adjust a control to see a live preview."){
 if(livePreviewTimer){clearTimeout(livePreviewTimer);livePreviewTimer=null;}
 livePreviewRequestId++;
 if(livePreviewAbortController){livePreviewAbortController.abort();livePreviewAbortController=null;}
 livePreviewData=null;
 previewRequestedDuringProcessing=false;
 if(restoreCommitted&&resultData)showCanvasImage(resultData,"CURRENT RESULT");
 setPreviewStatus(message,"idle");
}
function isCurrentPreview(requestId,baseImage,baseRevision,session,operation){
 return requestId===livePreviewRequestId && baseImage===resultData &&
  baseRevision===stateRevision && session===imageSession && operation===currentOp && !isProcessing;
}
function collectOperationParams(operation=currentOp){
 const controls=$("controls");
 const activeRow=[...controls.querySelectorAll(".control-row")].find(row=>row.dataset.op===operation);
 const params={};
 const valueInput=activeRow?.querySelector('[data-param="value"]');
 if(valueInput && Number.isFinite(Number(valueInput.value)))params.value=Number(valueInput.value);
 if(operation==="interpolate")params.method=activeRow?.querySelector("#interpolationMethod")?.value||"nearest";
 if(operation==="resize")params={width:Number(activeRow?.querySelector("#resizeW")?.value),height:Number(activeRow?.querySelector("#resizeH")?.value)};
 if(operation==="crop")params={x:Number(activeRow?.querySelector("#cropX")?.value),y:Number(activeRow?.querySelector("#cropY")?.value),width:Number(activeRow?.querySelector("#cropW")?.value),height:Number(activeRow?.querySelector("#cropH")?.value)};
 return {params,activeRow};
}
function makePreviewImage(imageData,maxDimension=LIVE_PREVIEW_MAX_DIMENSION){
 return new Promise((resolve,reject)=>{
  const image=new Image();
  image.onload=()=>{
   const originalWidth=image.naturalWidth, originalHeight=image.naturalHeight;
   if(!originalWidth||!originalHeight){reject(new Error("Image dimensions could not be read."));return;}
   const scale=Math.min(1,maxDimension/Math.max(originalWidth,originalHeight));
   if(scale>=1){resolve({image:imageData,scaleX:1,scaleY:1});return;}
   const width=Math.max(1,Math.round(originalWidth*scale));
   const height=Math.max(1,Math.round(originalHeight*scale));
   const canvas=document.createElement("canvas");
   canvas.width=width;canvas.height=height;
   const context=canvas.getContext("2d",{alpha:false});
   if(!context){reject(new Error("Preview canvas is unavailable."));return;}
   context.drawImage(image,0,0,width,height);
   try{
    resolve({image:canvas.toDataURL("image/jpeg",0.88),scaleX:width/originalWidth,scaleY:height/originalHeight});
   }catch(error){reject(error);}
  };
  image.onerror=()=>reject(new Error("Image could not be prepared for live preview."));
  image.src=imageData;
 });
}
function scalePreviewParams(operation,params,scaleX,scaleY){
 const adjusted={...params};
 if(operation==="resize"){
  const requestedWidth=Math.max(1,Number(params.width||1));
  const requestedHeight=Math.max(1,Number(params.height||1));
  const outputScale=Math.min(1,LIVE_PREVIEW_MAX_DIMENSION/Math.max(requestedWidth,requestedHeight));
  adjusted.width=Math.max(1,Math.round(requestedWidth*outputScale));
  adjusted.height=Math.max(1,Math.round(requestedHeight*outputScale));
 }
 if(operation==="crop"){
  adjusted.x=Math.max(0,Math.round(Number(params.x||0)*scaleX));
  adjusted.y=Math.max(0,Math.round(Number(params.y||0)*scaleY));
  adjusted.width=Math.max(1,Math.round(Number(params.width||1)*scaleX));
  adjusted.height=Math.max(1,Math.round(Number(params.height||1)*scaleY));
 }
 return adjusted;
}
function scheduleLivePreview(){
 if(livePreviewTimer){clearTimeout(livePreviewTimer);livePreviewTimer=null;}
 livePreviewRequestId++;
 if(livePreviewAbortController){livePreviewAbortController.abort();livePreviewAbortController=null;}
 livePreviewData=null;
 if(!resultData){setPreviewStatus("Upload an image to enable live previews.","idle");return;}
 if(!navigator.onLine){showCanvasImage(resultData,"CURRENT RESULT");setPreviewStatus("Connect to the internet to generate a live preview.","offline");return;}
 if(isProcessing){previewRequestedDuringProcessing=true;setPreviewStatus("Full-resolution processing is in progress…","busy");return;}
 if(currentOp==="hist_match"&&!referenceData){showCanvasImage(resultData,"CURRENT RESULT");setPreviewStatus("Upload a reference image to preview histogram matching.","idle");return;}
 const {params}=collectOperationParams(currentOp);
 if(currentOp==="crop" && (!Number.isFinite(params.x)||!Number.isFinite(params.y)||!Number.isFinite(params.width)||!Number.isFinite(params.height))){
  showCanvasImage(resultData,"CURRENT RESULT");setPreviewStatus("Enter valid crop coordinates to preview this operation.","idle");return;
 }
 if(currentOp==="resize" && (!Number.isFinite(params.width)||!Number.isFinite(params.height))){
  showCanvasImage(resultData,"CURRENT RESULT");setPreviewStatus("Enter valid width and height to preview resizing.","idle");return;
 }
 const context={requestId:livePreviewRequestId,baseImage:resultData,baseRevision:stateRevision,session:imageSession,operation:currentOp,params};
 setPreviewStatus("Adjusting… preview will update when you pause.","pending");
 livePreviewTimer=setTimeout(()=>{livePreviewTimer=null;runLivePreview(context);},LIVE_PREVIEW_DEBOUNCE_MS);
}
async function runLivePreview(context){
 const {requestId,baseImage,baseRevision,session,operation,params}=context;
 if(!isCurrentPreview(requestId,baseImage,baseRevision,session,operation))return;
 const controller=new AbortController();
 livePreviewAbortController=controller;
 setPreviewStatus("Preparing reduced-resolution preview…","busy");
 try{
  const previewDimension=operation==="interpolate"
   ? Math.max(128,Math.floor(LIVE_PREVIEW_MAX_DIMENSION/Math.max(1,Number(params.value||2))))
   : LIVE_PREVIEW_MAX_DIMENSION;
  const previewSource=await makePreviewImage(baseImage,previewDimension);
  if(!isCurrentPreview(requestId,baseImage,baseRevision,session,operation))return;
  const previewParams=scalePreviewParams(operation,params,previewSource.scaleX,previewSource.scaleY);
  let previewReference=null;
  if(operation==="hist_match"&&referenceData){
   const referencePreview=await makePreviewImage(referenceData);
   previewReference=referencePreview.image;
  }
  if(!isCurrentPreview(requestId,baseImage,baseRevision,session,operation))return;
  setPreviewStatus("Rendering live preview…","busy");
  const response=await fetch("/process",{
   method:"POST",headers:{"Content-Type":"application/json"},signal:controller.signal,
   body:JSON.stringify({image:previewSource.image,operation,params:previewParams,referenceImage:previewReference})
  });
  const data=await response.json();
  if(!response.ok)throw new Error(data.error||"Live preview failed.");
  if(!isCurrentPreview(requestId,baseImage,baseRevision,session,operation))return;
  if(!data.image)throw new Error("Preview response did not contain an image.");
  livePreviewData=data.image;
  showCanvasImage(livePreviewData,"LIVE PREVIEW · NOT APPLIED");
  setPreviewStatus("Live preview is reduced for speed. Apply to save the full-resolution result.","ready");
 }catch(error){
  if(error.name==="AbortError")return;
  if(isCurrentPreview(requestId,baseImage,baseRevision,session,operation)){
   showCanvasImage(baseImage,"CURRENT RESULT");
   setPreviewStatus("Live preview unavailable. Apply to process at full resolution.","error");
   console.warn("PrismLab live preview failed:",error);
  }
 }finally{
  if(requestId===livePreviewRequestId)livePreviewAbortController=null;
 }
}

const OPERATION_LABELS={
 original:"Original image", grayscale:"Grayscale", hsv:"HSV preview", lab:"LAB preview", ycrcb:"YCrCb preview",
 brightness:"Brightness", contrast:"Contrast", gamma:"Gamma correction", negative:"Image negative",
 hist_eq:"Histogram equalization", hist_match:"Histogram matching", clahe:"CLAHE enhancement",
 blur:"Gaussian blur", median:"Median filter", gaussian_noise:"Gaussian noise", sampling:"Image sampling",
 quantize:"Color quantization", binary:"Binary threshold", rotate:"Rotation", flip_h:"Horizontal flip", flip_v:"Vertical flip",
 resize:"Resize image", crop:"Crop image", edge:"Canny edge detection", mean_filter:"Mean filter", bilateral:"Bilateral filter",
 sobel:"Sobel edge detection", prewitt:"Prewitt edge detection", roberts:"Roberts edge detection", adaptive_thresh:"Adaptive threshold",
 otsu:"Otsu thresholding", kmeans:"K-Means segmentation", erode:"Erosion", dilate:"Dilation", opening:"Morphological opening",
 closing:"Morphological closing", skeleton:"Skeletonization", fft_low:"FFT low-pass filter", fft_high:"FFT high-pass filter",
 jpeg:"JPEG compression", harris:"Harris corner detection", orb:"ORB feature detection", contours:"Contour detection",
 interpolate:"Image interpolation", connectivity:"Connected components"
};
function operationLabel(op,params={}){
 const label=OPERATION_LABELS[op]||String(op||"Edit").replaceAll("_"," ").replace(/\b\w/g,c=>c.toUpperCase());
 if(op==="brightness")return `${label} (${Number(params.value)>=0?"+":""}${params.value})`;
 if(op==="contrast"||op==="gamma"||op==="rotate")return `${label} (${params.value})`;
 if(op==="hist_match"&&referenceName)return `${label} · ${referenceName}`;
 return label;
}
function insightSnapshot(data){
 return data?.stats?{stats:data.stats,histogram:data.histogram||[],channel_histograms:data.channel_histograms||{}}:null;
}
function updateCanvasDimensions(stats){
 if(stats?.width&&stats?.height)$("imageDimensions").textContent=`${stats.width} × ${stats.height}`;
 else if(resultData){
  const image=new Image();
  image.onload=()=>{if(image.src===resultData)$("imageDimensions").textContent=`${image.naturalWidth} × ${image.naturalHeight}`;};
  image.src=resultData;
 }
}
function renderHistory(){
 const list=$("historyList");
 if(!list)return;
 const hasImage=editHistory.length>0&&historyIndex>=0;
 $("undoBtn").disabled=!hasImage||historyIndex<=0||isProcessing;
 $("redoBtn").disabled=!hasImage||historyIndex>=editHistory.length-1||isProcessing;
 $("historyPosition").textContent=hasImage?`STEP ${historyIndex+1} / ${editHistory.length}`:"NO IMAGE";
 list.replaceChildren();
 if(!hasImage){
  const empty=document.createElement("div");empty.className="history-empty";empty.textContent="Your image edits will appear here.";list.appendChild(empty);return;
 }
 editHistory.forEach((entry,index)=>{
  const button=document.createElement("button");
  button.type="button";button.className="history-item";
  if(index===historyIndex)button.classList.add("current");
  if(index>historyIndex)button.classList.add("future");
  button.disabled=isProcessing;
  button.setAttribute("aria-current",index===historyIndex?"step":"false");
  const marker=document.createElement("span");marker.className="history-marker";marker.textContent=index===0?"0":String(index);
  const copy=document.createElement("span");copy.className="history-copy";
  const title=document.createElement("strong");title.textContent=entry.label;
  const meta=document.createElement("small");meta.textContent=index===0?"Starting point":(index>historyIndex?"Available with Redo":`Edit ${index}`);
  copy.append(title,meta);
  const state=document.createElement("span");state.className="history-state";state.textContent=index===historyIndex?"CURRENT":index<historyIndex?"RESTORE":"REDO";
  button.append(marker,copy,state);
  button.addEventListener("click",()=>restoreHistory(index,true));
  list.appendChild(button);
 });
}
function pushHistoryStep(image,op,params,insights){
 // A new edit after Undo discards the redo branch.
 editHistory=editHistory.slice(0,historyIndex+1);
 if(editHistory.length>=MAX_HISTORY_ENTRIES)editHistory.splice(1,1); // Keep the original plus the latest 8 edits.
 editHistory.push({image,label:operationLabel(op,params),operation:op,params:{...params},createdAt:Date.now(),insights:insightSnapshot(insights)});
 historyIndex=editHistory.length-1;
 renderHistory();
}
// Keep comparison previews clean before an image exists or if a preview fails to load.
function setComparisonPreview(imageId, emptyId, source) {
 const image=$(imageId);
 const empty=$(emptyId);
 if(!image || !empty)return;
 image.hidden=true;
 empty.hidden=false;
 image.onload=()=>{image.hidden=false;empty.hidden=true;};
 image.onerror=()=>{image.hidden=true;empty.hidden=false;};
 if(!source){image.removeAttribute("src");return;}
 image.src=source;
 // Handle cached/already-decoded sources where the load event may have fired immediately.
 if(image.complete && image.naturalWidth>0){image.hidden=false;empty.hidden=true;}
}

function restoreHistory(index,showMessage=false){
 if(isProcessing||index<0||index>=editHistory.length)return;
 cancelLivePreview(false,"Committed history state restored. Adjust a control to preview another edit.");
 const entry=editHistory[index];
 historyIndex=index;resultData=entry.image;stateRevision++;
 $("imageStage").classList.add("has-image");
 $("imageStage").querySelector(".empty-state").hidden=true;
 $("resultImage").hidden=false;$("resultImage").src=resultData;
 setComparisonPreview("processedThumb","processedThumbEmpty",resultData);
 $("canvasState").textContent=index===0?"SOURCE RESTORED":"HISTORY RESTORED";
 if(entry.insights){updateStats(entry.insights.stats,entry.insights.histogram,entry.insights.channel_histograms);updateCanvasDimensions(entry.insights.stats);}
 else analyzeImage(resultData);
 renderHistory();
 if(showMessage)toast(`Restored: ${entry.label}`);
}
function undoHistory(){if(historyIndex>0)restoreHistory(historyIndex-1,true);}
function redoHistory(){if(historyIndex>=0&&historyIndex<editHistory.length-1)restoreHistory(historyIndex+1,true);}

const CONTROL_TYPES = new Set([
 "range", "factor", "levels", "threshold", "sigma", "kernel", "gamma",
 "angle", "block", "clusters", "iterations", "radius", "quality",
 "diameter", "scale", "resize", "crop", "reference"
]);

function setActiveOperation(op, activeRow=null){
 currentOp=op;
 const controls=$("controls");
 controls.querySelectorAll(".control-row").forEach(row=>{
  const isActive=row===activeRow || row.dataset.op===op;
  row.classList.toggle("active-control",isActive);
  const option=row.querySelector(".module-option");
  if(option){
   option.classList.toggle("selected",isActive);
   option.setAttribute("aria-pressed",String(isActive));
  }
 });
}

function createOptionButton(op,label,description=""){
 const detail=description ? `<small>${description}</small>` : `<small>Select this operation</small>`;
 return `<button type="button" class="module-option" data-op="${op}" aria-pressed="false">
  <span class="option-icon">✦</span>
  <span class="option-copy"><strong>${label}</strong>${detail}</span>
  <span class="option-check" aria-hidden="true">✓</span>
 </button>`;
}

function renderModule(section){
 cancelLivePreview(true,"Select an operation or adjust a control to preview it.");
 currentSection=section;
 const m=modules[section];
 $("crumbName").textContent=m.title;
 $("moduleTitle").textContent=m.title;
 $("moduleDescription").textContent=m.desc;
 document.querySelectorAll(".nav-item, .mobile-nav-item").forEach(b=>b.classList.toggle("active",b.dataset.section===section));
 const activeMobile=document.querySelector(".mobile-nav-item.active");
 if(activeMobile&&window.matchMedia("(max-width: 700px)").matches){
  activeMobile.scrollIntoView({behavior:"smooth",block:"nearest",inline:"center"});
 }
 $("welcome").style.display=section==="workspace"?"flex":"none";
 const c=$("controls");
 c.innerHTML="";

 if(m.controls==="quick"){
  c.innerHTML='<div class="quick-grid"><button type="button" class="quick-action" data-op="grayscale"><b>◐</b><span>Grayscale</span></button><button type="button" class="quick-action" data-op="negative"><b>◑</b><span>Negative</span></button><button type="button" class="quick-action" data-op="hist_eq"><b>▥</b><span>Equalize</span></button><button type="button" class="quick-action" data-op="edge"><b>⌁</b><span>Edge map</span></button></div>';
  wireQuick();
  return;
 }

 m.items.forEach(([op,label,kind])=>{
  const wrap=document.createElement("div");
  wrap.className="control-row";
  wrap.dataset.op=op;
  let html="";

  // Unknown third values in the Color Space Lab are option descriptions,
  // not input-control types. Render them as selectable operation cards.
  if(!kind || !CONTROL_TYPES.has(kind)){
   html=createOptionButton(op,label,kind||"");
  }else{
   html=`<label class="control-title"><span>${label}</span></label>`;
   if(kind==="range"){
    const val=op==="brightness"?20:1.3;
    html+=`<input type="range" min="${op==="brightness"?-100:0.2}" max="${op==="brightness"?100:3}" step="${op==="brightness"?1:0.1}" value="${val}" data-param="value"><label><span>Value</span><b class="range-value">${val}</b></label>`;
   }else if(kind==="factor"||kind==="levels"||kind==="threshold"||kind==="sigma"||kind==="kernel"||kind==="gamma"||kind==="angle"||kind==="block"||kind==="clusters"||kind==="iterations"||kind==="radius"||kind==="quality"||kind==="diameter"){
    const min=kind==="gamma"?0.2:kind==="kernel"?3:kind==="quality"?10:kind==="radius"?0.03:1;
    const max=kind==="factor"?16:kind==="kernel"?21:kind==="gamma"?3:kind==="angle"?360:kind==="sigma"?60:kind==="threshold"?255:kind==="levels"?32:kind==="block"?51:kind==="clusters"?8:kind==="iterations"?8:kind==="quality"?95:kind==="diameter"?15:0.3;
    const val=kind==="gamma"?1.4:kind==="kernel"?5:kind==="threshold"?127:kind==="levels"?8:kind==="sigma"?18:kind==="angle"?90:kind==="block"?11:kind==="clusters"?4:kind==="iterations"?1:kind==="quality"?35:kind==="diameter"?7:kind==="radius"?0.12:4;
    const step=(kind==="gamma"||kind==="radius")?0.01:1;
    html+=`<input type="range" min="${min}" max="${max}" step="${step}" value="${val}" data-param="value"><label><span>Value</span><b class="range-value">${val}</b></label>`;
   }else if(kind==="scale"){
    html+=`<label class="control-subtitle">Interpolation method</label><select id="interpolationMethod"><option value="nearest">Nearest Neighbour</option><option value="linear">Bilinear</option></select><input type="range" min="1.1" max="4" step="0.1" value="2" data-param="value"><label><span>Scale</span><b class="range-value">2</b></label>`;
   }else if(kind==="resize"){
    html+=`<label class="control-subtitle">Width (px)</label><input type="number" id="resizeW" min="1" max="3000" value="800"><label class="control-subtitle">Height (px)</label><input type="number" id="resizeH" min="1" max="3000" value="600">`;
   }else if(kind==="crop"){
    html+=`<div class="quick-grid crop-grid"><input type="number" id="cropX" placeholder="X" value="0"><input type="number" id="cropY" placeholder="Y" value="0"><input type="number" id="cropW" placeholder="Width" value="400"><input type="number" id="cropH" placeholder="Height" value="300"></div>`;
   }else if(kind==="reference"){
    html=createOptionButton(op,label,"Match the current image's lightness distribution to a reference image.");
    html+=`<div class="reference-uploader">
      <label class="control-subtitle" for="histReferenceInput">Reference image</label>
      <input id="histReferenceInput" type="file" accept="image/jpeg,image/png,image/webp" hidden>
      <label class="reference-picker" for="histReferenceInput"><span class="reference-picker-icon">＋</span><span><strong>Choose reference image</strong><small>JPG, PNG or WEBP · Maximum 20 MB</small></span></label>
      <div class="reference-preview" id="referencePreview" hidden>
        <img id="referenceThumb" alt="Reference image preview">
        <span class="reference-file-name" id="referenceFileName">Reference image selected</span>
        <button type="button" id="clearReference" aria-label="Remove reference image">×</button>
      </div>
      <p class="reference-help">PrismLab matches brightness (L channel) and keeps the source image's colors.</p>
    </div>`;
   }
  }
  wrap.innerHTML=html;
  if(op==="hist_match"&&referenceData){
   const preview=wrap.querySelector("#referencePreview");
   const thumb=wrap.querySelector("#referenceThumb");
   const name=wrap.querySelector("#referenceFileName");
   if(preview)preview.hidden=false;
   if(thumb)thumb.src=referenceData;
   if(name)name.textContent=referenceName||"Reference image selected";
  }
  c.appendChild(wrap);
 });

 // Operation cards activate on click. Input rows activate when their
 // slider, select or dimension field is used.
 c.querySelectorAll(".module-option[data-op]").forEach(button=>{
  button.addEventListener("click",()=>{setActiveOperation(button.dataset.op,button.closest(".control-row"));scheduleLivePreview();});
 });
 c.querySelectorAll(".control-row input, .control-row select").forEach(input=>{
  const activate=()=>setActiveOperation(input.closest(".control-row").dataset.op,input.closest(".control-row"));
  input.addEventListener("focus",activate);
  if(input.type==="range"){
   input.addEventListener("input",()=>{
    const valueLabel=input.parentElement.querySelector(".range-value");
    if(valueLabel)valueLabel.textContent=input.value;
    activate();
    scheduleLivePreview();
   });
  }else if(input.type==="number"){
   input.addEventListener("input",()=>{activate();scheduleLivePreview();});
  }else if(input.tagName==="SELECT"){
   input.addEventListener("change",()=>{activate();scheduleLivePreview();});
  }
 });

 const referenceInput=$("histReferenceInput");
 if(referenceInput){
  referenceInput.addEventListener("change",event=>{
   const file=event.target.files?.[0];
   if(!file)return;
   if(!file.type.startsWith("image/")){toast("Please select a valid reference image.");event.target.value="";return;}
   if(file.size>20*1024*1024){toast("Reference image must be 20 MB or smaller.");event.target.value="";return;}
   const reader=new FileReader();
   reader.onerror=()=>toast("The reference image could not be read.");
   reader.onload=()=>{
    referenceData=reader.result;
    referenceName=file.name;
    const preview=$("referencePreview");
    const thumb=$("referenceThumb");
    const name=$("referenceFileName");
    if(preview)preview.hidden=false;
    if(thumb)thumb.src=referenceData;
    if(name)name.textContent=referenceName;
    setActiveOperation("hist_match",referenceInput.closest(".control-row"));
    scheduleLivePreview();
    toast("Reference image loaded.");
   };
   reader.readAsDataURL(file);
  });
  $("clearReference")?.addEventListener("click",()=>{
   referenceData=null; referenceName=null; referenceInput.value="";
   cancelLivePreview(true,"Reference removed. Upload a reference image to preview matching.");
   const preview=$("referencePreview"); if(preview)preview.hidden=true;
   const thumb=$("referenceThumb"); if(thumb)thumb.removeAttribute("src");
   toast("Reference image removed.");
  });
 }

 const firstRow=c.querySelector(".control-row");
 if(firstRow)setActiveOperation(firstRow.dataset.op,firstRow);
}

function wireQuick(){
 const buttons=document.querySelectorAll("#controls .quick-action[data-op]");
 buttons.forEach(button=>button.addEventListener("click",()=>{
  buttons.forEach(item=>{
   const selected=item===button;
   item.classList.toggle("selected",selected);
   item.setAttribute("aria-pressed",String(selected));
  });
  currentOp=button.dataset.op;
  scheduleLivePreview();
 }));
 if(buttons.length){
  buttons[0].classList.add("selected");
  buttons[0].setAttribute("aria-pressed","true");
  currentOp=buttons[0].dataset.op;
 }
}
function buildMobileNav(){
 const nav=$("mobileNav");
 document.querySelectorAll(".sidebar .nav-item").forEach(source=>{
  const item=document.createElement("button");
  item.type="button"; item.className="mobile-nav-item";
  item.dataset.section=source.dataset.section;
  item.textContent=source.textContent.trim();
  item.setAttribute("aria-label",`Open ${item.textContent.replace(/^[^A-Za-z]+/,"").trim()}`);
  item.addEventListener("click",()=>renderModule(item.dataset.section));
  nav.appendChild(item);
 });
}
document.querySelectorAll(".sidebar .nav-item").forEach(b=>b.addEventListener("click",()=>renderModule(b.dataset.section)));
buildMobileNav();
$("fileInput").addEventListener("change",e=>{
 const f=e.target.files[0]; if(!f)return;
 if(!f.type.startsWith("image/")){toast("Please select a valid image file.");e.target.value="";return;}
 if(f.size>20*1024*1024){toast("Image must be 20 MB or smaller.");e.target.value="";return;}
 const reader=new FileReader();
 reader.onerror=()=>toast("The image could not be read. Please try another file.");
 reader.onload=()=>{
  cancelLivePreview(false,"Image loaded. Select an operation or adjust a control to preview it.");
  sourceData=reader.result;resultData=sourceData;imageSession++;stateRevision++;
  editHistory=[{image:sourceData,label:"Original image",operation:"original",params:{},createdAt:Date.now(),insights:null}];historyIndex=0;
  $("imageStage").classList.add("has-image");
  $("imageStage").querySelector(".empty-state").hidden=true;
  $("resultImage").src=resultData;$("resultImage").hidden=false;
  setComparisonPreview("originalThumb","originalThumbEmpty",sourceData);setComparisonPreview("processedThumb","processedThumbEmpty",resultData);
  $("imageName").textContent=f.name;$("canvasState").textContent="IMAGE LOADED";
  const im=new Image();
  im.onload=()=>{if(sourceData===reader.result){$("imageDimensions").textContent=im.naturalWidth+" × "+im.naturalHeight;}};
  im.onerror=()=>toast("The selected image could not be decoded.");
  im.src=sourceData;
  renderHistory();analyzeImage(sourceData);
  setPreviewStatus("Adjust a setting or select an operation to preview it. Apply saves the full-resolution result.","idle");
  toast("Image loaded successfully. History has been reset for this image.");
 };
 reader.readAsDataURL(f);
});
async function apply(){
 if(!sourceData||!resultData)return toast("Upload an image first.");
 if(!navigator.onLine)return toast("Connect to the internet to process images. Your workspace can still open offline.");
 if(isProcessing)return;
 if(currentOp==="hist_match"&&!referenceData)return toast("Choose a reference image before applying histogram matching.");
 const imageAtStart=resultData; // Apply always processes the committed image at full resolution.
 const sessionAtStart=imageSession;
 const revisionAtStart=stateRevision;
 const requestVersion=++insightsVersion;
 const {params}=collectOperationParams(currentOp);
 const operationAtStart=currentOp;
 cancelLivePreview(false,"Applying this operation at full resolution…");
 isProcessing=true;$("applyBtn").disabled=true;$("applyBtn").textContent="Processing…";renderHistory();
 try{
  const res=await fetch("/process",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({image:imageAtStart,operation:operationAtStart,params,referenceImage:operationAtStart==="hist_match"?referenceData:null})});
  const data=await res.json();
  if(!res.ok)throw Error(data.error||"Processing failed");
  // Ignore a response if the user uploaded another image or changed history while it was running.
  if(sessionAtStart!==imageSession||revisionAtStart!==stateRevision||imageAtStart!==resultData)return;
  resultData=data.image;stateRevision++;livePreviewData=null;
  showCanvasImage(resultData,"PROCESSING COMPLETE");
  updateCanvasDimensions(data.stats);
  const insights={stats:data.stats,histogram:data.histogram,channel_histograms:data.channel_histograms};
  pushHistoryStep(resultData,operationAtStart,params,insights);
  if(requestVersion===insightsVersion)updateStats(data.stats,data.histogram,data.channel_histograms);
  setPreviewStatus("Full-resolution result applied and saved to Processing History.","success");
  toast("Operation applied successfully. Added to history.");
 }catch(e){
  showCanvasImage(resultData,"CURRENT RESULT");
  setPreviewStatus("Processing failed. Your previous result has been restored.","error");
  toast(e.message||"Processing failed.");
 }finally{
  isProcessing=false;$("applyBtn").disabled=!navigator.onLine;$("applyBtn").innerHTML='Apply operation <span>→</span>';renderHistory();
  if(previewRequestedDuringProcessing){previewRequestedDuringProcessing=false;scheduleLivePreview();}
 }
}
function setStatsLoading(width=null,height=null){
 $("statWidth").textContent=width??"—";
 $("statHeight").textContent=height??"—";
 $("statMean").textContent="…";
 $("statStd").textContent="…";
 $("histBars").innerHTML="";
 ["redHistBars","greenHistBars","blueHistBars"].forEach(id=>$(id).innerHTML="");
 $("histPixelCount").textContent="Calculating intensity distribution…";
 $("rgbHistMeta").textContent="Calculating RGB channel distribution…";
}
function renderHistogram(elementId,bins,label){
 const target=$(elementId);
 const values=Array.isArray(bins)?bins:[];
 const max=Math.max(0,...values);
 target.innerHTML=values.map((value,index)=>{
  const start=index*8, end=Math.min(255,start+7);
  const height=max>0&&value>0?Math.max(2,(Number(value)/max)*100):0;
  return `<i style="height:${height}%" title="${label} ${start}–${end}: ${Number(value).toLocaleString()} pixels" aria-hidden="true"></i>`;
 }).join("");
 const total=values.reduce((sum,value)=>sum+Number(value||0),0);
 target.setAttribute("aria-label",values.length?`${label} histogram with 32 bins representing ${total.toLocaleString()} pixels`:`${label} histogram unavailable`);
 return {count:total,available:values.length===32};
}
function updateStats(s,h,channelHistograms={}){
 $("statWidth").textContent=s.width??"—";
 $("statHeight").textContent=s.height??"—";
 $("statMean").textContent=s.mean??"—";
 $("statStd").textContent=s.std??"—";
 const bins=Array.isArray(h)?h:[];
 const grayHistogram=renderHistogram("histBars",bins,"Intensity");
 $("histPixelCount").textContent=grayHistogram.available?`${grayHistogram.count.toLocaleString()} pixels analyzed · 32 intensity bins`:"Waiting for image data";
 const red=renderHistogram("redHistBars",channelHistograms?.red,"Red");
 const green=renderHistogram("greenHistBars",channelHistograms?.green,"Green");
 const blue=renderHistogram("blueHistBars",channelHistograms?.blue,"Blue");
 const rgbAvailable=red.available&&green.available&&blue.available;
 const pixelCount=Number(s.pixels||red.count||0).toLocaleString();
 $("rgbHistMeta").textContent=rgbAvailable?`${pixelCount} pixels per channel · 32 bins per channel`:"RGB channel data unavailable for this image";
}

async function analyzeImage(imageData){
 const requestVersion=++insightsVersion;
 const activeIndex=historyIndex;
 setStatsLoading();
 try{
  const res=await fetch("/analyze",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({image:imageData})});
  const data=await res.json();
  if(!res.ok)throw Error(data.error||"Image analysis failed");
  if(requestVersion!==insightsVersion||imageData!==resultData)return;
  const snapshot=insightSnapshot(data);
  if(activeIndex===historyIndex&&editHistory[activeIndex]?.image===imageData)editHistory[activeIndex].insights=snapshot;
  updateStats(data.stats,data.histogram,data.channel_histograms);updateCanvasDimensions(data.stats);
 }catch(error){
  if(requestVersion===insightsVersion){
   $("histPixelCount").textContent=navigator.onLine?"Image analysis unavailable":"Connect to the internet to analyze this image";
   toast(error.message||"Could not analyze the image.");
  }
 }
}
$("applyBtn").addEventListener("click",apply);
$("undoBtn").addEventListener("click",undoHistory);
$("redoBtn").addEventListener("click",redoHistory);
$("resetBtn").addEventListener("click",()=>{if(!sourceData)return toast("Upload an image first.");restoreHistory(0,true);});
document.addEventListener("keydown",event=>{
 const target=event.target;
 if(target&&(/INPUT|TEXTAREA|SELECT/.test(target.tagName)||target.isContentEditable))return;
 if(!(event.ctrlKey||event.metaKey)||event.altKey)return;
 const key=event.key.toLowerCase();
 if(key==="z"){event.preventDefault();if(event.shiftKey)redoHistory();else undoHistory();}
 else if(key==="y"){event.preventDefault();redoHistory();}
});
$("resetControls").addEventListener("click",()=>{cancelLivePreview(true,"Module settings reset. Select or adjust an operation to preview it.");renderModule(currentSection);toast("Module controls reset.")});
$("downloadBtn").addEventListener("click",()=>{if(!resultData)return toast("Upload an image first.");if(livePreviewData)return toast("Apply the live preview first to export the full-resolution result.");let a=document.createElement("a");a.href=resultData;a.download="prismlab-result.png";a.click();});
$("fitBtn").addEventListener("click",()=>{const image=$("resultImage");image.style.objectFit="contain";image.style.objectPosition="center";toast("Image fitted to canvas.")});
$("imageStage").addEventListener("dragover",e=>{e.preventDefault()});$("imageStage").addEventListener("drop",e=>{e.preventDefault();let f=e.dataTransfer.files[0];if(f){let dt=new DataTransfer();dt.items.add(f);$("fileInput").files=dt.files;$("fileInput").dispatchEvent(new Event("change"))}});
renderModule("workspace");

// PWA installation and offline awareness.
let deferredInstallPrompt = null;
const installButton = $("installBtn");
const networkNotice = $("networkNotice");

function isPrismLabStandalone() {
  return window.matchMedia("(display-mode: standalone)").matches ||
    window.matchMedia("(display-mode: fullscreen)").matches ||
    navigator.standalone === true;
}

function updateNetworkStatus() {
  const offline = !navigator.onLine;
  if (networkNotice) networkNotice.hidden = !offline;
  const applyButton = $("applyBtn");
  if (applyButton && !isProcessing) {
    applyButton.disabled = offline;
    applyButton.title = offline ? "Connect to the internet to process images." : "";
  }
}

function updateInstallVisibility() {
  if (!installButton) return;
  installButton.hidden = isPrismLabStandalone();
  installButton.classList.toggle("install-ready", Boolean(deferredInstallPrompt));
}

window.addEventListener("beforeinstallprompt", event => {
  event.preventDefault();
  deferredInstallPrompt = event;
  updateInstallVisibility();
});

window.addEventListener("appinstalled", () => {
  deferredInstallPrompt = null;
  updateInstallVisibility();
  toast("PrismLab installed successfully.");
});

if (installButton) {
  installButton.addEventListener("click", async () => {
    if (isPrismLabStandalone()) return;
    if (!deferredInstallPrompt) {
      toast("In Chrome, open ⋮ and choose Install app or Add to Home screen.");
      return;
    }
    deferredInstallPrompt.prompt();
    const choice = await deferredInstallPrompt.userChoice;
    deferredInstallPrompt = null;
    updateInstallVisibility();
    if (choice?.outcome === "accepted") toast("PrismLab installation started.");
  });
}

window.addEventListener("online", () => {
  updateNetworkStatus();
  toast("You're back online. PrismLab is ready to process images.");
});
window.addEventListener("offline", () => {
  updateNetworkStatus();
  toast("You're offline. Image processing needs an internet connection.");
});

updateNetworkStatus();
updateInstallVisibility();

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/service-worker.js", { scope: "/" })
      .catch(error => console.warn("PrismLab service worker registration failed:", error));
  });
}

