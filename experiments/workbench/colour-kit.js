// The hand-off kit: pictures of a model split into numbered regions, plus a
// prompt, so an AI assistant (or a friend) can say which colour each number
// should be. Everything here is plain data in, plain data out; kit-panel.js
// puts it on screen.

/**
 * The six pictures in a kit: where the camera sits, as a turn about the model and a height, in degrees.
 * The sides are numbered, not called front or back, because a model can sit on the plate facing any way.
 */
export const KIT_VIEWS=[
  {name:'Side 1',turn:-90,rise:18},{name:'Side 2',turn:0,rise:18},{name:'Side 3',turn:90,rise:18},
  {name:'Side 4',turn:180,rise:18},{name:'Top',turn:-90,rise:80},{name:'Underneath',turn:-90,rise:-80},
];

/** A clear, distinct colour for region `label` in the kit pictures. Region 0 is light grey. */
export function kitShade(label){
  if(label<=0)return [.82,.82,.82];
  const hue=(label*137.508+20)%360,s=.62,v=label%2?.92:.72,c=v*s,x=c*(1-Math.abs((hue/60)%2-1)),m=v-c;
  const [r,g,b]=hue<60?[c,x,0]:hue<120?[x,c,0]:hue<180?[0,c,x]:hue<240?[0,x,c]:hue<300?[x,0,c]:[c,0,x];
  return [r+m,g+m,b+m];
}

/**
 * Draw one picture of the triangles in `positions` (nine numbers each) with a
 * region per triangle in `labels` (-1 for none). Returns RGBA pixels and where
 * each visible region's number belongs, in pixels.
 */
export function renderView(positions,labels,{turn=0,rise=18,size=480,shade=kitShade}={}){
  const a=turn*Math.PI/180,e=rise*Math.PI/180,d=[Math.cos(e)*Math.cos(a),Math.cos(e)*Math.sin(a),Math.sin(e)],r=[-Math.sin(a),Math.cos(a),0];
  const u=[d[1]*r[2]-d[2]*r[1],d[2]*r[0]-d[0]*r[2],d[0]*r[1]-d[1]*r[0]];
  const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];
  for(let i=0;i<positions.length;i++){const k=i%3,v=positions[i];if(v<min[k])min[k]=v;if(v>max[k])max[k]=v;}
  const pixels=new Uint8ClampedArray(size*size*4).fill(255),depth=new Float32Array(size*size).fill(-Infinity),owner=new Int32Array(size*size).fill(-2);
  if(!positions.length)return {pixels,places:[],size};
  // Fit the picture to what this side of the model actually spans.
  const mid=min.map((v,k)=>(v+max[k])/2);let reach=1e-9;
  for(let i=0;i<positions.length;i+=3){const x=positions[i]-mid[0],y=positions[i+1]-mid[1],z=positions[i+2]-mid[2];reach=Math.max(reach,Math.abs(x*r[0]+y*r[1]+z*r[2]),Math.abs(x*u[0]+y*u[1]+z*u[2]));}
  const scale=size*.46/reach;
  const sx=new Float64Array(3),sy=new Float64Array(3),sz=new Float64Array(3);
  for(let t=0,i=0;i<positions.length;i+=9,t++){
    for(let c=0;c<3;c++){
      const x=positions[i+c*3]-mid[0],y=positions[i+c*3+1]-mid[1],z=positions[i+c*3+2]-mid[2];
      sx[c]=size/2+(x*r[0]+y*r[1]+z*r[2])*scale;sy[c]=size/2-(x*u[0]+y*u[1]+z*u[2])*scale;sz[c]=x*d[0]+y*d[1]+z*d[2];
    }
    const ux=positions[i+3]-positions[i],uy=positions[i+4]-positions[i+1],uz=positions[i+5]-positions[i+2],vx=positions[i+6]-positions[i],vy=positions[i+7]-positions[i+1],vz=positions[i+8]-positions[i+2];
    const nx=uy*vz-uz*vy,ny=uz*vx-ux*vz,nz=ux*vy-uy*vx,length=Math.hypot(nx,ny,nz);if(!length)continue;
    const light=.42+.58*Math.abs(nx*d[0]+ny*d[1]+nz*d[2])/length,label=labels[t]??-1,base=label<0?[.7,.7,.7]:shade(label);
    const area=(sx[1]-sx[0])*(sy[2]-sy[0])-(sx[2]-sx[0])*(sy[1]-sy[0]);if(Math.abs(area)<1e-9)continue;
    const x0=Math.max(0,Math.floor(Math.min(sx[0],sx[1],sx[2]))),x1=Math.min(size-1,Math.ceil(Math.max(sx[0],sx[1],sx[2])));
    const y0=Math.max(0,Math.floor(Math.min(sy[0],sy[1],sy[2]))),y1=Math.min(size-1,Math.ceil(Math.max(sy[0],sy[1],sy[2])));
    for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){
      const px=x+.5,py=y+.5;
      const w1=((px-sx[0])*(sy[2]-sy[0])-(sx[2]-sx[0])*(py-sy[0]))/area,w2=((sx[1]-sx[0])*(py-sy[0])-(px-sx[0])*(sy[1]-sy[0]))/area,w0=1-w1-w2;
      if(w0<-1e-6||w1<-1e-6||w2<-1e-6)continue;
      const z=w0*sz[0]+w1*sz[1]+w2*sz[2],at=y*size+x;
      if(z<=depth[at])continue;
      depth[at]=z;owner[at]=label;
      pixels[at*4]=base[0]*light*255;pixels[at*4+1]=base[1]*light*255;pixels[at*4+2]=base[2]*light*255;
    }
  }
  // Each number goes on the visible pixel of its region nearest that region's middle.
  const seen=new Map();
  for(let at=0;at<owner.length;at++)if(owner[at]>=0){const s=seen.get(owner[at])||{x:0,y:0,n:0};s.x+=at%size;s.y+=Math.floor(at/size);s.n++;seen.set(owner[at],s);}
  const smallest=size*size*.0006,best=new Map();
  for(const [label,s] of seen)if(s.n>=smallest)best.set(label,{mx:s.x/s.n,my:s.y/s.n,near:Infinity,x:0,y:0});
  for(let at=0;at<owner.length;at++){const b=best.get(owner[at]);if(!b)continue;const x=at%size,y=Math.floor(at/size),gap=(x-b.mx)**2+(y-b.my)**2;if(gap<b.near){b.near=gap;b.x=x;b.y=y;}}
  return {pixels,size,places:[...best].map(([label,b])=>({label,x:b.x,y:b.y})).sort((p,q)=>p.label-q.label)};
}

const hexOf=rgb=>'#'+rgb.map(v=>Math.max(0,Math.min(255,Math.round(v))).toString(16).padStart(2,'0')).join('').toUpperCase();
const rgbOf=hex=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16));
function lab(hex){
  const [r,g,b]=rgbOf(hex).map(v=>{v/=255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4;});
  const f=t=>t>.008856?Math.cbrt(t):7.787*t+16/116,x=f((.4124*r+.3576*g+.1805*b)/.95047),y=f(.2126*r+.7152*g+.0722*b),z=f((.0193*r+.1192*g+.9505*b)/1.08883);
  return [116*y-16,500*(x-y),200*(y-z)];
}
/** How different two colours look; under about 10 is close. */
export function colourGap(a,b){const p=lab(a),q=lab(b);return Math.hypot(p[0]-q[0],p[1]-q[1],p[2]-q[2]);}

/**
 * The main colours of a picture, most common first, as '#RRGGBB'. `rgba` is its
 * pixels. With `width`, the colour that fills most of the picture's outer frame
 * is taken to be the backdrop and left out.
 */
export function photoPalette(rgba,count=6,{width=0}={}){
  // Sort pixels into coarse boxes of similar colour, then merge boxes that look alike.
  const boxes=new Map(),height=width?rgba.length/4/width:0,frame=Math.max(1,Math.round(width*.05));let total=0,rim=0;
  for(let i=0;i<rgba.length;i+=4){
    if(rgba[i+3]<128)continue;
    const key=(rgba[i]>>4)<<8|(rgba[i+1]>>4)<<4|rgba[i+2]>>4,b=boxes.get(key)||[0,0,0,0,0];
    b[0]+=rgba[i];b[1]+=rgba[i+1];b[2]+=rgba[i+2];b[3]++;total++;
    if(width){const x=(i/4)%width,y=Math.floor(i/4/width);if(x<frame||y<frame||x>=width-frame||y>=height-frame){b[4]++;rim++;}}
    boxes.set(key,b);
  }
  const picked=[];
  for(const b of [...boxes.values()].sort((p,q)=>q[3]-p[3])){
    const hex=hexOf([b[0]/b[3],b[1]/b[3],b[2]/b[3]]),same=picked.find(p=>colourGap(p.hex,hex)<14);
    if(same){same.share+=b[3]/total;same.rim+=b[4];}else picked.push({hex,share:b[3]/total,rim:b[4]});
  }
  // A backdrop fills the frame; a model that only touches the edge does not.
  const back=rim?picked.filter(p=>p.rim/rim>=.4):[],kept=picked.filter(p=>!back.includes(p)&&p.share>=.015);
  return (kept.length?kept:picked.filter(p=>p.share>=.015)).sort((p,q)=>q.share-p.share).slice(0,count).map(p=>p.hex);
}

/** Each colour swapped for the closest of `reels` ('#RRGGBB' strings), without repeats. */
export function snapToReels(colours,reels){
  if(!reels.length)return [...new Set(colours.map(c=>c.toUpperCase()))];
  return [...new Set(colours.map(c=>reels.slice().sort((a,b)=>colourGap(c,a)-colourGap(c,b))[0].toUpperCase()))];
}

/** Read a typed list of colours: '#RRGGBB' or 'RRGGBB', separated by anything. */
export function readColours(text){return [...new Set([...String(text||'').matchAll(/#?([0-9a-f]{6})\b/gi)].map(m=>'#'+m[1].toUpperCase()))];}

/** The words that go with the pictures. */
export function kitPrompt({name='this model',regions=[],colours=[],names={},photos=0,views=KIT_VIEWS.map(v=>v.name)}={}){
  const called=c=>{const n=String(names[c]||names[String(c).toUpperCase()]||'').replace(/[\r\n:#]+/g,' ').trim().slice(0,40);return n?`${c} (${n})`:c;};
  const lines=[
    `I am colouring a 3D model for multi-colour printing: ${name}.`,
    '',
    `The attached picture "regions.png" shows it from ${views.length} sides (${views.join(', ')}). The model has been divided into ${regions.length} numbered regions. Each region has its own flat colour in the picture so you can tell them apart, and its number is printed on it; those colours are only labels, not the colours to print.`,
    '',
    photos?`I have also attached ${photos===1?'a photo':`${photos} photos`} of the same model already printed or painted in the colours I want. Match each region to the colour it has in ${photos===1?'that photo':'those photos'}.`:'Choose colours that suit what each region is (for example flames red and orange, eyes white, claws dark).',
    '',
    colours.length?`Use only these filament colours: ${colours.map(called).join(', ')}.${Object.keys(names).length?' The names are only to help you choose; answer with the hex codes.':''}`:'Give every colour as a hex code like #D92D25, and use as few different colours as you can (four or fewer is best).',
    '',
    'Regions and their sizes (width × depth × height in mm):',
    ...regions.map(r=>`${r.number}: ${r.size.map(n=>Number(n).toFixed(0)).join(' × ')}`),
    '',
    'Reply with one line per region and nothing else, in exactly this form:',
    '1: #RRGGBB',
    '2: #RRGGBB',
    '',
    'Give a colour for every region number. If you cannot see a region well enough to tell, give it the colour of the region around it.',
  ];
  return lines.join('\n');
}

/**
 * Read an answer of the form "3: #D92D25" into [number, colour] pairs. Lines
 * that are not a region and a colour are skipped; a later line for the same
 * region wins. With `allowed` colours, each answer moves to the closest of them.
 */
export function readAnswer(text,{regions=Infinity,allowed=[]}={}){
  const found=new Map();let skipped=0;
  for(const line of String(text||'').split(/\r?\n/)){
    if(!line.trim())continue;
    const m=/^\W*(?:region\s*)?(\d{1,3})\b[^#\n]*?#?([0-9a-f]{6})\b/i.exec(line),n=m?Number(m[1]):0;
    if(!m||n<1||n>regions){skipped++;continue;}
    const hex='#'+m[2].toUpperCase();found.set(n,allowed.length?snapToReels([hex],allowed)[0]:hex);
  }
  return {pairs:[...found].sort((a,b)=>a[0]-b[0]),skipped};
}
