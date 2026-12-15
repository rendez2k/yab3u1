// The on-screen half of the hand-off kit: reference photos, allowed colours,
// the kit download and pasting the answer back.
import {colourName} from '../../web/shared/assignment.js';
import {KIT_VIEWS,renderView,kitPrompt,photoPalette,snapToReels,readColours,readAnswer} from './colour-kit.js';
import {writeZip} from '../../web/zip.js';

const REEL_KEY='yab3u1-web-reels';
const safe=name=>String(name||'model').replace(/\.(3mf|stl)$/i,'').replace(/[^\w.-]+/g,'-').replace(/^-+|-+$/g,'')||'model';

/** One PNG with every view, each region's number drawn on it. */
async function sheet(positions,labels,regions){
  // Many regions need more room and smaller labels to stay apart.
  const crowded=regions>24,VIEW=crowded?640:480,font=crowded?13:15,tall=crowded?20:24;
  const columns=3,rows=Math.ceil(KIT_VIEWS.length/columns),caption=34,canvas=document.createElement('canvas');
  canvas.width=columns*VIEW;canvas.height=rows*(VIEW+caption);
  const g=canvas.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,canvas.width,canvas.height);
  const tile=document.createElement('canvas');tile.width=tile.height=VIEW;const t=tile.getContext('2d');
  KIT_VIEWS.forEach((view,k)=>{
    const {pixels,places}=renderView(positions,labels,{...view,size:VIEW}),ox=(k%columns)*VIEW,oy=Math.floor(k/columns)*(VIEW+caption);
    t.putImageData(new ImageData(pixels,VIEW,VIEW),0,0);g.drawImage(tile,ox,oy+caption);
    g.fillStyle='#111';g.font='600 20px system-ui,sans-serif';g.textAlign='center';g.textBaseline='middle';g.fillText(view.name,ox+VIEW/2,oy+caption/2+2);
    g.font=`700 ${font}px system-ui,sans-serif`;
    for(const {label,x,y} of places){
      const text=String(label+1),w=Math.max(tall,g.measureText(text).width+10),cx=ox+x,cy=oy+caption+y;
      g.beginPath();g.roundRect(cx-w/2,cy-tall/2,w,tall,tall/2);g.fillStyle='#fff';g.fill();g.lineWidth=2;g.strokeStyle='#111';g.stroke();
      g.fillStyle='#111';g.fillText(text,cx,cy+1);
    }
  });
  return new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error('The picture could not be made in this browser.')),'image/png'));
}

async function pixelsOf(file){
  const image=await createImageBitmap(file),side=72,canvas=document.createElement('canvas');canvas.width=canvas.height=side;
  const g=canvas.getContext('2d',{willReadFrequently:true});g.drawImage(image,0,0,side,side);image.close?.();
  return g.getImageData(0,0,side,side).data;
}

/**
 * `data()` gives {positions, labels, regions:[{number,size}], name} for the regions on
 * screen, or null; `number(pairs)` hands colours back to the shape tool.
 */
export function mountKit({root,data,number,changed=()=>{}}){
  root.innerHTML='<details class="colour-kit"><summary>Ask an AI for the colours</summary><p class="hint">Makes a picture of the numbered regions and a ready-written request. Give both to an AI assistant, with a photo of the model in the colours you want, then paste its answer back here. Nothing is sent anywhere by this page.</p><label class="studio-field">Photos of the finished model · up to 2, optional<input type="file" accept="image/*" multiple data-kit-photos></label><div class="kit-thumbs" data-kit-thumbs></div><label class="studio-field">Colours it may use · leave empty for any<input type="text" data-kit-colours placeholder="#D92D25, #FF9114" autocomplete="off" spellcheck="false"></label><div class="kit-row"><button type="button" data-kit-reels>Use my saved reels</button><button type="button" data-kit-pick disabled>Pick from the photos</button></div><div class="kit-chips" data-kit-chips aria-hidden="true"></div><div class="kit-row"><button type="button" data-kit-download>Download kit</button><button type="button" data-kit-copy>Copy the request</button></div><label class="studio-field">Paste the answer<textarea rows="5" data-kit-answer placeholder="1: #FF9114&#10;2: #D92D25" spellcheck="false"></textarea></label><div class="kit-row"><button type="button" data-kit-fill>Fill in the colours</button></div><p class="hint" data-kit-note role="status"></p></details>';
  const q=s=>root.querySelector(s),note=text=>{q('[data-kit-note]').textContent=text;};
  let photos=[],urls=[],dead=false,busy=false;
  const allowed=()=>readColours(q('[data-kit-colours]').value);
  const chips=()=>{const host=q('[data-kit-chips]');host.replaceChildren(...allowed().map(c=>{const s=document.createElement('span');s.style.background=c;s.title=`${c} · ${called(c)}`;return s;}));};
  // A reel keeps the name it was saved with; any other colour gets a plain colour word.
  const reelNames=new Map(),called=c=>reelNames.get(c.toUpperCase())||colourName(c);
  const request=()=>{const d=data();if(!d)return null;const colours=allowed();return kitPrompt({name:safe(d.name).replace(/-/g,' '),regions:d.regions,colours,names:Object.fromEntries(colours.map(c=>[c,called(c)])),photos:photos.length});};
  function showPhotos(){
    for(const u of urls)URL.revokeObjectURL(u);urls=photos.map(f=>URL.createObjectURL(f));
    q('[data-kit-thumbs]').replaceChildren(...urls.map((u,i)=>{const img=document.createElement('img');img.src=u;img.alt=`Reference photo ${i+1}`;return img;}));
    q('[data-kit-pick]').disabled=!photos.length;
  }
  async function onChange(e){
    if(dead||!e.target.matches('[data-kit-photos]'))return;
    const files=[...e.target.files].filter(f=>/^image\//.test(f.type));
    photos=files.slice(0,2);showPhotos();
    note(files.length>2?'Only the first two photos are used.':photos.length?`${photos.length===1?'1 photo':'2 photos'} will go in the kit.`:'');
  }
  async function onClick(e){
    const b=e.target.closest('button');if(!b||dead||busy)return;
    if(b.matches('[data-kit-reels]')){
      let reels=[];try{const saved=(JSON.parse(localStorage.getItem(REEL_KEY)||'[]')||[]).filter(r=>/^#[0-9a-f]{6}$/i.test(r?.color||''));reels=saved.map(r=>r.color);for(const r of saved)if(typeof r.name==='string'&&r.name.trim())reelNames.set(r.color.toUpperCase(),r.name.trim());}catch{reels=[];}
      if(!reels.length){note('No saved reels were found in this browser. Set your loaded reels in Full Spectrum, or type the colours here.');return;}
      q('[data-kit-colours]').value=[...new Set(reels.map(c=>c.toUpperCase()))].join(', ');chips();note(`${allowed().length} reel colours from Full Spectrum.`);
    }
    if(b.matches('[data-kit-pick]')&&photos.length){
      busy=true;
      try{
        const found=[];for(const f of photos)found.push(...photoPalette(await pixelsOf(f),5,{width:72}));
        const have=allowed(),picked=have.length?snapToReels(found,have):snapToReels(found,[]).slice(0,8);
        q('[data-kit-colours]').value=picked.join(', ');chips();
        note(have.length?`Kept the ${picked.length} of your colours that appear in the photos. A plain backdrop is left out; check the list all the same.`:`Picked ${picked.length} main colours from the photos. A plain backdrop is left out; remove anything else that is not the model.`);
      }catch{note('That photo could not be read. Try a JPEG or PNG.');}
      finally{busy=false;}
    }
    if(b.matches('[data-kit-copy]')){
      const text=request();if(!text){note('Detect regions first.');return;}
      try{await navigator.clipboard.writeText(text);note('Request copied. Paste it into the assistant along with regions.png and your photos.');}
      catch{note('Copying was blocked by the browser. Download the kit instead; the request is in request.txt.');}
    }
    if(b.matches('[data-kit-download]')){
      const d=data(),text=request();if(!d||!text){note('Detect regions first.');return;}
      busy=true;note('Drawing the numbered views…');
      try{
        await new Promise(r=>setTimeout(r,30));
        const png=new Uint8Array(await(await sheet(d.positions,d.labels,d.regions.length)).arrayBuffer()),files=[{name:'regions.png',data:png},{name:'request.txt',data:new TextEncoder().encode(text)}];
        for(const [i,f] of photos.entries())files.push({name:`photo-${i+1}.${(/\.(\w{2,5})$/.exec(f.name)?.[1]||'jpg').toLowerCase()}`,data:new Uint8Array(await f.arrayBuffer())});
        const zip=await writeZip(files,{compress:false}),url=URL.createObjectURL(new Blob([zip],{type:'application/zip'})),a=document.createElement('a');
        a.href=url;a.download=`${safe(d.name)}-colour-kit.zip`;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);
        note(`Kit downloaded: regions.png, request.txt${photos.length?` and ${photos.length===1?'your photo':'your 2 photos'}`:''}. Give them to the assistant, then paste its answer below.`);
      }catch(error){note(error.message||'The kit could not be made.');}
      finally{busy=false;}
    }
    if(b.matches('[data-kit-fill]')){
      const d=data();if(!d){note('Detect regions first.');return;}
      const {pairs,skipped}=readAnswer(q('[data-kit-answer]').value,{regions:d.regions.length,allowed:allowed()});
      if(!pairs.length){note('No lines like "3: #D92D25" were found in that answer.');return;}
      const set=number(pairs),missing=d.regions.length-new Set(pairs.map(p=>p[0])).size;
      note(`${set} of ${d.regions.length} regions coloured${allowed().length?', moved to the nearest colour in your list':''}.${missing?` ${missing} had no answer and keep their paint.`:''}${skipped?` ${skipped} ${skipped===1?'line was':'lines were'} not understood.`:''} Check the model, then Apply colours.`);
      changed();
    }
  }
  const onInput=e=>{if(!dead&&e.target.matches('[data-kit-colours]'))chips();};
  root.addEventListener('change',onChange);root.addEventListener('click',onClick);root.addEventListener('input',onInput);
  return {destroy(){dead=true;for(const u of urls)URL.revokeObjectURL(u);root.removeEventListener('change',onChange);root.removeEventListener('click',onClick);root.removeEventListener('input',onInput);root.replaceChildren();}};
}
