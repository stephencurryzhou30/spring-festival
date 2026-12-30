const canvas = document.querySelector('canvas')
const ctx = canvas.getContext('2d')
const base = document.createElement('canvas')
base.setAttribute('aria-hidden','true')
canvas.before(base)
let trails=document.createElement('canvas')
let oldTrails=document.createElement('canvas')
let ink=trails.getContext('2d')
let lastSwap=0
let trailTime=-1
const waterfront = new Image()
let w, h, ratio, controlsHeight, lighthouse, waterline, seaBottom, skyline
let frame = 0, time = 0, last = 0, nextLaunch = 0, cue = 0, manual = 0
let shells = [], ripples = []
let mobileRendering = false
const tau = 2 * Math.PI
const seaGlows=[makeSeaGlow('#ffd298'),makeSeaGlow('#b7c7ff')]
function random(seed) {
  let state=seed
  return () => ((state=(Math.imul(1664525,state)+1013904223)>>>0)/4294967296)
}
function halo(c,x,y,r,color) {
  const g=c.createRadialGradient(x,y,0,x,y,r)
  g.addColorStop(0,color);g.addColorStop(1,'transparent')
  c.fillStyle=g;c.fillRect(x-r,y-r,r*2,r*2)
}
function makeSeaGlow(color){
  const sprite=document.createElement('canvas')
  sprite.width=64;sprite.height=16
  const brush=sprite.getContext('2d')
  brush.translate(32,8);brush.scale(1,.22)
  halo(brush,0,0,32,color)
  return sprite
}
function paintWaterfront(){
  const c=base.getContext('2d')
  c.setTransform(base.width/w,0,0,base.height/h,0,0)
  c.imageSmoothingQuality='high'
  const portrait=w<h
  const dusk=c.createLinearGradient(0,0,0,h)
  dusk.addColorStop(0,'#0a1030');dusk.addColorStop(.63,'#57334d');dusk.addColorStop(1,'#101b32')
  c.fillStyle=dusk;c.fillRect(0,0,w,h)
  // Keep the entire coast visible in portrait, above the controls.
  const iw=waterfront.naturalWidth||1536, ih=waterfront.naturalHeight||1024
  const scale=portrait
    ?Math.min(w/iw,(h-controlsHeight)/ih)
    :Math.max(w/iw,h/ih)
  const width=iw*scale,height=ih*scale
  const x=(w-width)*(portrait ? .5 : .45)
  const y=portrait ? h-controlsHeight-height : Math.max((h-height)*.72,h*.26-height*.411)
  lighthouse={x:x+width*.425,y:y+height*.411}
  waterline=Math.min(h,y+height*.806)
  seaBottom=Math.min(h,y+height)
  // The launch site is on the far side of the headland. Trace its silhouette
  // in source-image coordinates so that the crop and the mask stay in sync.
  skyline=new Path2D()
  skyline.moveTo(0,0);skyline.lineTo(w,0)
  const ridge=[[1536,670],[1450,650],[1320,639],[1250,649],[1245,626],[1198,622],
    [1198,636],[1004,606],[905,622],[825,580],[767,564],[719,579],[718,557],
    [676,557],[670,460],[679,451],[677,434],[668,431],[667,405],[655,386],
    [639,406],[637,431],[627,436],[627,452],[636,461],[626,550],[551,541],
    [502,530],[400,548],[323,554],[300,579],[255,528],[210,523],[150,549],[90,522],[0,529]]
  for(const [u,v] of ridge)skyline.lineTo(x+u*scale,y+v*scale)
  skyline.closePath()
  if(!waterfront.naturalWidth)return
  if(portrait){
    // Soften the extended sky colors without stretching the coastal scenery.
    c.filter='blur(16px)'
    c.drawImage(waterfront,0,0,waterfront.naturalWidth,1,x-32,-32,width+64,y+64)
    c.filter='none'
    const sky=c.createLinearGradient(0,0,0,Math.max(1,y))
    sky.addColorStop(0,'#171a45');sky.addColorStop(1,'#171a4500')
    c.fillStyle=sky;c.fillRect(0,0,w,y)
    c.fillStyle='#101b32';c.fillRect(0,y+height,w,controlsHeight)
  }
  c.drawImage(waterfront,x,y,width,height)
  if(portrait){
    const fadeHeight=Math.min(56,height*.2)
    const sea=c.createLinearGradient(0,y+height-fadeHeight,0,y+height)
    sea.addColorStop(0,'#101b3200');sea.addColorStop(1,'#101b32')
    c.fillStyle=sea;c.fillRect(0,y+height-fadeHeight,w,fadeHeight)
  }
  const night=c.createLinearGradient(0,0,0,y+height*.545)
  night.addColorStop(0,'#010617be');night.addColorStop(.65,'#060b259d')
  night.addColorStop(1,'#04091918')
  c.fillStyle=night;c.fillRect(0,0,w,h)
  // Keep the lantern bright through the blue-hour exposure adjustment.
  c.save()
  c.globalCompositeOperation='lighter'
  halo(c,lighthouse.x,lighthouse.y,width*.026,'#ffad413c')
  halo(c,lighthouse.x,lighthouse.y,width*.012,'#ffd784d8')
  c.restore()
  const rand=random(707), depth=seaBottom-waterline
  ripples=Array.from({length:96},()=>{
    const warm=rand()<.76
    const columns=[.148,.425,.47,.88]
    const column=columns[Math.floor(rand()*columns.length)]
    const u=warm?column+(rand()-.5)*.085:rand()
    const v=rand()
    return {x:x+width*u,y:waterline+v*depth,
      length:(4+rand()*14)*(.62+v*.68),strength:(.035+rand()*.085)*Math.min(1,v*4),
      phase:rand()*tau,speed:.65+rand()*.9,warm}
  }).filter(ripple=>ripple.x>-20&&ripple.x<w+20)
}
const clamp = n => Math.max(0,Math.min(1,n))

// Small luminous cores, a coloured fringe and a much wider scattering halo.
// Bake the falloff once so even tiny sparks have a soft subpixel footprint.
function light(color,stops){
  const sprite=document.createElement('canvas')
  sprite.width=sprite.height=96
  const brush=sprite.getContext('2d')
  const g=brush.createRadialGradient(48,48,0,48,48,48)
  for(const [at,alpha,tint=color] of stops)g.addColorStop(at,tint+alpha)
  brush.fillStyle=g;brush.fillRect(0,0,96,96)
  return sprite
}
function glow(sprite,x,y,r,intensity,ry=r){
  if(intensity<.004)return
  ctx.globalAlpha=Math.min(1,intensity)
  ctx.drawImage(sprite,x-r,y-ry,2*r,2*ry)
}
function flame(color,white){
  return {
    color,white,
    star:light(color,[[0,'ff',white],[.095,'ff',white],[.16,'ee'],[.25,'75'],[.45,'27'],[.7,'0c'],[1,'00']]),
    haze:light(color,[[0,'ff'],[.17,'a0'],[.37,'48'],[.64,'16'],[1,'00']])
  }
}
const gold=flame('#ff8a25','#fff6c5'), silver=flame('#ffe4ae','#ffffff')
const red=flame('#ff1022','#ffb085'), blue=flame('#418aff','#cfeaff')
const green=flame('#10f5a7','#c5ffef'), pink=flame('#ff427c','#ffe2e9')

// Turbulent, translucent smoke. Different patches of this cloud catch the
// flash, then drift downwind much more slowly than the burning stars.
function smokeTexture(){
  const size=160, rand=random(80), tile=document.createElement('canvas')
  tile.width=tile.height=size
  const brush=tile.getContext('2d')
  for(let n=5;n<=size;n*=2){
    const layer=document.createElement('canvas')
    layer.width=layer.height=n
    const c=layer.getContext('2d')
    for(let i=0;i<n*n;i++){
      c.fillStyle='rgba(255,255,255,'+rand()+')'
      c.fillRect(i%n,Math.floor(i/n),1,1)
    }
    brush.globalAlpha=n===5?1:.28
    brush.drawImage(layer,0,0,size,size)
  }
  const data=brush.getImageData(0,0,size,size)
  for(let i=0;i<size*size;i++){
    const r=Math.hypot(i%size/80-1,Math.floor(i/size)/80-1)
    data.data[4*i+3]=255*clamp((data.data[4*i+3]-154)/95)*clamp(1-r*r)**2
  }
  brush.putImageData(data,0,0)
  return tile
}
const smoke=smokeTexture()

// Tail is the lifetime of the material shed by a burning star, in seconds.
const brocade={count:156,tip:gold,life:2.36,tail:1.12,gravity:.23,heart:silver,glitter:true}
const ruby={count:135,tip:red,life:1.66,tail:.56,gravity:.18,heart:gold}
const willow={count:114,tip:gold,life:3.45,tail:1.42,gravity:.32,heart:blue}
const peony={count:175,tip:blue,life:1.62,tail:.32,gravity:.17,heart:pink}
const palm={count:12,tip:gold,life:2.35,tail:1.2,gravity:.28,split:true}
const strobe={count:139,tip:silver,life:2.2,tail:.43,gravity:.19,heart:red,blink:true}
const jade={count:122,tip:green,life:1.76,tail:.6,gravity:.2,heart:gold}
const sequence=[willow,peony,brocade,ruby,palm,jade,strobe,brocade]
const hz=36
const goldenAngle=Math.PI*(3-Math.sqrt(5))

// Sample the flight once in world time. The shutter, falling embers and
// secondary breaks all use the same trajectory, even on a slow frame.
function makeStar(shell,rand,dx,dy,z,style,scale,origin){
  const {radius}=shell
  const tip=style.tip, hot=tip===gold||tip===silver
  const life=style.life*(.73+rand()*.48)
  const tail=style.tail*(.65+rand()*.6)
  const start=origin?origin.t:rand()*.038
  const drag=1.22+rand()*.79, g=style.gravity*(.78+rand()*.44)
  const wind=.01+rand()*.04, curve=(rand()-.5)*.091
  const phase=rand()*tau, speed=8+rand()*15
  const size=(.61+rand()*.75)*(1+.21*z)*shell.weight*scale
  const count=Math.ceil(life*hz)+2
  const x=new Float32Array(count), y=new Float32Array(count)
  for(let i=0;i<count;i++){
    const t=i/hz
    // Strong initial drag, then the terminal fall and a small crosswind.
    // A sharp initial break on phones, followed by the original settling time.
    const spreadTime=mobileRendering ? t+.26*(1-Math.exp(-8*t)) : t
    const reach=1.08*(1-1/(1+drag*spreadTime)**2)
    const projection=reach/(1-z*.105*reach)
    const sway=curve*t*reach+.0035*Math.sin(phase+t*speed)*reach
    x[i]=(origin?.x??shell.x)+radius*(dx*projection+wind*t*reach-dy*sway)
    y[i]=(origin?.y??shell.y)+radius*(dy*projection+dx*sway+g*t*t/(2+.29*t)-.045*reach)
  }
  const star={x,y,life,tail,start,tip,hot,size,phase,speed,blink:style.blink,glitter:style.glitter}
  shell.stars.push(star)
  return star
}
function populate(shell,rand){
  const {style,radius}=shell
  const density=.58+.42*clamp(radius/205)
  // Distribute stars across a sphere, including the ones coming towards
  // the viewer. Jitter the packing and the powder load of each star.
  function sphere(kind,count,spread,scatter,weight){
    const spin=rand()*tau
    for(let i=0;i<count;i++){
      const z=2*(i+rand())/count-1
      const angle=spin+i*goldenAngle+(rand()-.5)*.32
      const speed=spread*(1-scatter*rand())*Math.sqrt(1-z*z)
      makeStar(shell,rand,Math.cos(angle)*speed,Math.sin(angle)*speed,z,kind,weight)
    }
  }
  if(style.split){
    // A dozen heavy comets shed fine streamers, then split into small bouquets.
    for(let i=0;i<style.count;i++){
      const a=tau*(i+rand()*.42)/style.count, speed=.65+rand()*.33
      const dx=Math.cos(a)*speed, dy=Math.sin(a)*speed, z=rand()-.5
      const parent=makeStar(shell,rand,dx,dy,z,style,1.45)
      for(let j=0;j<(mobileRendering ? 3 : 6);j++)makeStar(shell,rand,dx+rand()*.08-.04,dy+rand()*.08-.04,z,style,.68)
      const k=Math.floor((.64+rand()*.39)*hz)
      const origin={x:parent.x[k],y:parent.y[k],t:parent.start+k/hz}
      for(let j=0;j<(mobileRendering ? 8 : 15);j++){
        const a=rand()*tau, s=.05+rand()*.12
        makeStar(shell,rand,Math.cos(a)*s,Math.sin(a)*s+.06,0,
          {tip:silver,life:1,tail:.27,gravity:.21,blink:true},.73,origin)
      }
    }
  }else{
    sphere(style,Math.round(style.count*density),1,style.tip===gold ? .32 : .15,1)
    sphere({tip:style.heart,life:1.22,tail:.46,gravity:.2},Math.round(57*density),.47,.35,.85)
  }
  // A brief hot burst under the longer-lived outer shell.
  sphere({tip:gold,life:.72,tail:.32,gravity:.23},Math.round(68*density),.72,.78,.7)
}

function drawStar(shell,star,t,step){
  const {x,y,life,tail,start,tip,size,phase,speed,hot}=star
  const age=t-start
  if(age<0||age>life+tail)return
  const end=Math.min(age,life)*hz, last=Math.floor(end)
  const u=end-last, px=x[last]+(x[last+1]-x[last])*u, py=y[last]+(y[last+1]-y[last])*u
  const burn=clamp((life-age)/(.22*life))
  // Limit additive overexposure while hundreds of stars still overlap.
  const ignition=.09+.91*clamp(age*2.55)**1.6
  const afterglow=clamp(1-(age-life)/tail)
  const intensity=ignition*afterglow**2*(.18+burn*.82)
  const flutter=.78+.22*Math.cos(phase+speed*age)
  const blink=star.blink&&age>.45?Math.max(.04,Math.cos(phase+age*speed*1.6)):1
  const cooling=hot ? clamp(age/life*1.5-.35) : 0
  const width=size*(.74+.26*flutter)
  const span=tail*hz, first=Math.max(0,Math.ceil(age*hz-span))
  // Short shutter streak at the tip, longer trails cooling to copper.
  function streak(duration,color,alpha,thickness){
    const from=Math.max(.025*hz,age*hz-duration*span)
    if(from>=end||alpha*intensity<.025)return
    const i=Math.floor(from), f=from-i
    ctx.beginPath()
    ctx.moveTo(x[i]+(x[i+1]-x[i])*f,y[i]+(y[i+1]-y[i])*f)
    for(let j=i+1;j<=last;j+=2)ctx.lineTo(x[j],y[j])
    ctx.lineTo(px,py)
    ctx.lineWidth=width*thickness
    ctx.strokeStyle=color
    ctx.globalAlpha=Math.min(1,alpha*intensity)
    ctx.stroke()
  }
  const light=(hot ? 1 : .66)*(.74+.26*Math.cos(phase))
  streak(1,'#ff6821',.27*light,.78)
  streak(.56,hot?'#ffab49':tip.color,.52*light,1)
  if(!mobileRendering)streak(.22,tip.color,.2*blink,3.6)
  streak(.145,tip.white,(.83-.44*cooling)*flutter*blink,1.08)
  // Eject a scatter of cooling sparks at different velocities along the
  // path. The same speck keeps its identity as it drifts and flickers.
  const sparks=shell.sparks, offset=Math.floor(phase*151)
  for(let i=Math.ceil(first/step)*step;i<=last;i+=step){
    const k=offset+i
    const delay=age-i/hz
    const heat=1-delay/tail
    const spark=sparks[k]
    if(spark>heat*(hot?1.55:.54))continue
    const spread=shell.radius*delay
    const sx=x[i]+spread*(sparks[k+1]-.36)*.078
    const sy=y[i]+spread*((sparks[k+2]-.5)*.085+.045*delay)
    const twinkle=.5+.5*Math.sin(sparks[k+3]*tau+delay*23)
    const strength=ignition*(.17+twinkle)*heat*clamp((life-i/hz)*4)
    // Some fragments flare silver a second time after leaving the trail.
    const glint=star.glitter&&spark<.33 ? clamp(1-Math.abs(delay-.16-spark*2)*13) : 0
    glow(glint>0?silver.star:gold.star,sx,sy,(1.35+spark*2+twinkle+glint*3.5)*size,strength+glint)
  }
  if(!burn)return
  const power=ignition*burn*blink*flutter*(1-.39*cooling)
  const r=width*(.64+.36*burn)
  glow(tip.star,px,py,(hot?5.85:8.1)*r,power)
  glow(tip.haze,px,py,18*r,power*(hot ? .14 : .39))
}

// Keep the previous exposure and add only the newest segment of each star.
// The two ink colours share paths, so a whole shell takes a handful of strokes.
function exposeTrails(now,dt){
  ink.setTransform(1,0,0,1,0,0)
  ink.globalCompositeOperation='destination-out'
  ink.fillStyle='rgba(0,0,0,'+(1-Math.exp(-dt*4.6))+')'
  ink.fillRect(0,0,trails.width,trails.height)
  ink.setTransform(ratio,0,0,ratio,0,0)
  ink.globalCompositeOperation='lighter'
  for(const shell of shells){
    const t=now-shell.born-shell.flight
    if(t<=0||t>shell.style.life*1.3+.8)continue
    const paths=new Map()
    for(const s of shell.stars){
      const age=t-s.start
      if(age<=0||age>s.life)continue
      const end=age*hz, k=Math.floor(end), f=end-k
      const px=s.x[k]+(s.x[k+1]-s.x[k])*f, py=s.y[k]+(s.y[k+1]-s.y[k])*f
      const prev=Math.max(0,(age-dt)*hz), j=Math.floor(prev), u=prev-j
      const fade=clamp((s.life-age)*4)
      if(fade<.1 || (s.blink&&age>.5&&Math.cos(s.phase+age*s.speed)<-.3))continue
      let path=paths.get(s.tip)
      if(!path){path=new Path2D();paths.set(s.tip,path)}
      path.moveTo(s.x[j]+(s.x[j+1]-s.x[j])*u,s.y[j]+(s.y[j+1]-s.y[j])*u)
      path.lineTo(px,py)
      if(now===time){
        const pulse=.74+.26*Math.sin(age*s.speed+s.phase)
        glow(s.tip.star,px,py,s.size*(s.hot?6:8),fade*pulse)
        if(s.hot&&age>.25&&Math.sin(age*12+s.phase)>.3){
          const n=Math.max(0,k-3-Math.floor(s.phase))
          glow(gold.star,s.x[n]+Math.sin(s.phase)*1.4,s.y[n]+2,s.size*3.6,fade*pulse)
        }
      }
    }
    for(const [tip,path] of paths){
      ink.strokeStyle=tip.color;ink.lineWidth=1.9*shell.weight;ink.globalAlpha=.32;ink.stroke(path)
      ink.strokeStyle=tip.white;ink.lineWidth=.76*shell.weight;ink.globalAlpha=.86;ink.stroke(path)
    }
    ink.globalAlpha=1
  }
}
function drawLaunch(shell,age){
  const {x,y,launchX,launchY,flight,weight,sparks}=shell
  const u=age/flight
  // The rocket slows near its apex, shedding a short-lived plume.
  for(let i=Math.max(0,Math.ceil((u-.47)*110));i<=Math.min(110,Math.floor(u*110));i++){
    const f=i/110, lag=u-f
    const px=launchX+(x-launchX)*f
    const py=launchY+(y-launchY)*f*(1.86-.86*f)
    const heat=clamp(1-lag*2.2)
    glow(gold.star,px+(sparks[i]-.5)*lag*28,py+lag*lag*78,weight*(1.5+sparks[i+2]*3),heat*heat)
    if(i%4===0)glow(smoke,px+lag*12,py,5+lag*18,heat*.17)
  }
  if(u>=1)return
  const px=launchX+(x-launchX)*u, py=launchY+(y-launchY)*u*(1.86-.86*u)
  const dy=(launchY-y)*.045*(1.86-1.72*u),dx=(x-launchX)*.045
  const trail=ctx.createLinearGradient(px-dx,py+dy,px,py)
  trail.addColorStop(0,'#ff882200');trail.addColorStop(.65,'#ffad45aa');trail.addColorStop(1,'#fffddd')
  ctx.strokeStyle=trail;ctx.lineWidth=1.6*weight;ctx.globalAlpha=1
  ctx.beginPath();ctx.moveTo(px-dx,py+dy);ctx.lineTo(px,py);ctx.stroke()
  glow(gold.star,px,py,10*weight,1)
  glow(gold.haze,px,py,29*weight,.32)
}

function drawShell(shell,step){
  const {x,y,radius,style,flight,born,sparks}=shell
  const age=time-born, t=age-flight
  if(age<0)return
  if(t<.48)drawLaunch(shell,age)
  if(t<=0)return
  const flash=Math.exp(-t*12), light=Math.exp(-t*1.65)
  const scatter=light*clamp(t*4)
  const tip=style.tip
  const r=radius*(1-Math.exp(-t*3))
  glow(tip.haze,x,y,radius*2.1,.37*flash+.25*light)
  glow(gold.haze,x,y,radius*.68,.52*flash+.3*light)
  glow(gold.haze,x,y,radius*.16,.72*light)
  glow(silver.star,x,y,radius*.49,flash)
  for(let i=0;i<24;i+=mobileRendering ? 2 : 1){
    const a=sparks[i]*tau, distance=r*(.12+.74*sparks[i+20])
    const px=x+Math.cos(a)*distance+.046*radius*t,py=y+Math.sin(a)*distance-.027*radius*t
    const size=radius*(.15+.22*sparks[i+7]+t*.087)
    glow(smoke,px,py,size,.15*scatter+.052*clamp(1-t/4.3),size*.8)
    glow(tip.haze,px,py,size*1.3,.12*scatter)
  }
  if(!mobileRendering)for(const star of shell.stars)drawStar(shell,star,t,step)
}

function reflect(shell){
  const t=time-shell.born-shell.flight, depth=seaBottom-waterline
  if(t<0||depth<=0)return
  const {x,radius,sparks,style}=shell
  const light=.42*Math.exp(-t*6)+.58*clamp(1-t/style.life)**1.4
  if(light<.01)return
  glow(style.tip.haze,x,waterline+depth*.42,radius*.84,.39*light,depth*.75)
  for(let i=0;i<100;i+=mobileRendering ? 2 : 1){
    const v=sparks[i+1], shimmer=Math.sin(time*3+sparks[i+3]*tau)
    const px=x+radius*((sparks[i]+sparks[i+2]-1)*.46+.022*shimmer)
    const length=radius*(.04+.18*sparks[i+4])*(.7+.6*v)
    glow(style.tip.haze,px,waterline+depth*v,length,light*(.38+.33*shimmer),1.6+v*2.4)
  }
}

function addShell(x,y,style,size=1,{delay=0,seed=Math.random()*4294967296,openingAge,manualLaunch=false}={}){
  const rand=random(seed)
  const radius=Math.min(w*(w<h ? .4 : .3),waterline*.418,h*.35)*size
  const flight=mobileRendering ? (manualLaunch ? .44 : .64+rand()*.18)
    : (manualLaunch ? .78 : .92+rand()*.33)
  const born=openingAge===undefined ? time+delay : time-openingAge-flight
  const shell={x,y,radius,style,flight,born,weight:.48+.6*clamp(radius/225),
    launchX:x+(rand()-.5)*radius*.72,launchY:waterline,
    sparks:Float32Array.from({length:1200},rand),stars:[]}
  populate(shell,rand)
  shell.expires=shell.born+flight+Math.max(4.3,...shell.stars.map(s=>s.start+s.life+s.tail))
  shells.push(shell)
  if(shells.length>8)shells.shift()
}
function resize(){
  const rect=canvas.getBoundingClientRect()
  const nextControlsHeight=document.querySelector('.sky-controls').getBoundingClientRect().height
  if(w===rect.width && h===rect.height && controlsHeight===nextControlsHeight)return
  controlsHeight=nextControlsHeight
  w=rect.width;h=rect.height
  mobileRendering=Math.min(w,h)<=600 || matchMedia('(pointer: coarse)').matches
  // Keep fine sparks sharp on phones without scaling a desktop canvas to 4K twice.
  ratio=Math.min(devicePixelRatio||1,mobileRendering ? 1.35 : 2,Math.max(1,Math.sqrt(2600000/(w*h))))
  canvas.width=Math.round(w*ratio);canvas.height=Math.round(h*ratio)
  const photoRatio=mobileRendering ? Math.min(devicePixelRatio||1,4,Math.sqrt(8000000/(w*h))) : ratio
  base.width=Math.round(w*photoRatio);base.height=Math.round(h*photoRatio)
  base.style.display=mobileRendering ? 'block' : 'none'
  canvas.style.mixBlendMode=mobileRendering ? 'screen' : 'normal'
  trails.width=mobileRendering?canvas.width:1;trails.height=mobileRendering?canvas.height:1
  oldTrails.width=trails.width;oldTrails.height=trails.height
  lastSwap=time
  trailTime=-1
  paintWaterfront()
  shells=[]
  if(w<h){
    addShell(.59*w,.302*waterline,brocade,.98,{openingAge:.92,seed:509})
    addShell(.28*w,.602*waterline,ruby,.69,{openingAge:.54,seed:713})
  }else{
    addShell(.695*w,.35*waterline,brocade,.98,{openingAge:.85,seed:509})
    addShell(.236*w,.311*waterline,ruby,.72,{openingAge:.59,seed:713})
    addShell(.45*w,.199*waterline,strobe,.35,{openingAge:1.32,seed:118})
  }
  nextLaunch=time+.32;paint()
}

function launch(){
  const cycle=Math.floor(cue/sequence.length)
  const style=sequence[(cue+cycle)%sequence.length]
  const left=cue%2===0, portrait=w<h, wide=w>h*1.2
  const x=portrait ? (left ? .41 : .59) : (left ? .26 : .716)
  const y=portrait ? (left ? .34 : .53) : .36
  const jitter=()=>(Math.random()-.5)*.09
  const size=.8+Math.random()*.19
  addShell((x+jitter())*w,(y+jitter())*waterline,style,size)
  // Vary the depth, spacing and rhythm. A low pair occasionally frames a
  // high break, leaving enough time for the gold rain to clear afterwards.
  if(cue%4===1){
    addShell((wide ? .16 : .25)*w,(portrait ? .235 : .42)*waterline,ruby,.52,{delay:.24})
    if(wide)addShell(.41*w,.19*waterline,strobe,.34,{delay:.49})
  }else if(cue%4===3){
    addShell((portrait ? .49 : .32)*w,.31*waterline,brocade,.71,{delay:.44})
  }
  nextLaunch=time+(cue%2===0?1.05:1.69)+Math.random()*.42
  cue++
}
function drawLighthouseBeam(){
  if(!lighthouse)return
  const {x,y}=lighthouse
  const sweep=Math.sin(time*.4), length=sweep*w*.46
  const beam=ctx.createLinearGradient(x,y,x+length+.01,y)
  beam.addColorStop(0,'#ffe5ac53');beam.addColorStop(1,'#ffe5ac00')
  ctx.globalAlpha=.21*Math.abs(sweep)
  ctx.fillStyle=beam
  ctx.beginPath();ctx.moveTo(x,y-1);ctx.lineTo(x+length,y-h*.021)
  ctx.lineTo(x+length,y+h*.011);ctx.lineTo(x,y+1);ctx.fill()
  ctx.globalAlpha=1
}
function drawSea(){
  for(const ripple of ripples){
    const angle=ripple.phase+time*ripple.speed
    const swell=(1+Math.sin(angle))*.5
    const x=ripple.x+Math.cos(angle)*1.25
    const y=ripple.y+Math.sin(angle*.8)*.65
    const width=ripple.length*(.78+swell*.45)
    ctx.globalAlpha=ripple.strength*swell*swell
    ctx.drawImage(seaGlows[ripple.warm?0:1],x-width*.5,y,width,2.5)
  }
  ctx.globalAlpha=1
}
function paint(){
  ctx.setTransform(1,0,0,1,0,0);ctx.globalAlpha=1;ctx.globalCompositeOperation='source-over'
  if(mobileRendering)ctx.clearRect(0,0,canvas.width,canvas.height)
  else ctx.drawImage(base,0,0)
  ctx.scale(ratio,ratio)
  ctx.globalCompositeOperation='lighter'
  drawSea()
  for(const shell of shells)reflect(shell)
  drawLighthouseBeam()
  ctx.save()
  ctx.clip(skyline)
  ctx.lineCap=ctx.lineJoin='round'
  // On rapid repeat taps thin the shed sparks, preserving each star's motion.
  const active=shells.filter(s=>time>s.born+s.flight&&time<s.born+s.flight+s.style.life).length
  const sparkStep=mobileRendering ? (active>2 ? 5 : 3) : (active>3 ? 2 : 1)
  for(const shell of shells)drawShell(shell,sparkStep)
  if(mobileRendering){
    // Discard faint pixels that stop decaying at 8-bit alpha precision.
    if(time-lastSwap>=1.35){
      const spare=oldTrails
      oldTrails=trails;trails=spare
      ink=trails.getContext('2d')
      ink.setTransform(1,0,0,1,0,0)
      ink.clearRect(0,0,trails.width,trails.height)
      lastSwap=time
    }
    if(trailTime<0){
      for(let i=8;i>0;i--)exposeTrails(time-i*.055,.055)
      trailTime=time-.055
    }
    exposeTrails(time,Math.max(0,time-trailTime))
    trailTime=time
    ctx.globalAlpha=Math.exp(-4.6*(time-lastSwap))
    if(ctx.globalAlpha>.01)ctx.drawImage(oldTrails,0,0,w,h)
    ctx.globalAlpha=1
    ctx.drawImage(trails,0,0,w,h)
  }
  ctx.restore()
  ctx.globalAlpha=1;ctx.globalCompositeOperation='source-over'
}
function tick(now){
  frame=0
  if(document.hidden)return
  if(now-last>=1000/60-1){
    time+=Math.min(.08,(now-last)/1000);last=now
    shells=shells.filter(s=>time<s.expires)
    if(time>=nextLaunch)launch()
    paint()
  }
  frame=requestAnimationFrame(tick)
}
function resume(){
  if(!frame&&!document.hidden){last=performance.now();frame=requestAnimationFrame(tick)}
}
export function burst(x=w*(.23+Math.random()*.54),y=waterline*(.31+Math.random()*.12)){
  // Honour taps anywhere in the sky. Launch above the horizon for land/sea taps.
  if(!ctx.isPointInPath(skyline,x*ratio,y*ratio))y=waterline*(w<h ? .59 : .37)
  addShell(x,y,sequence[manual++%sequence.length],1,{manualLaunch:true})
  nextLaunch=Math.max(time+1,nextLaunch)
}
document.addEventListener('visibilitychange',resume)
new ResizeObserver(resize).observe(canvas)
new ResizeObserver(resize).observe(document.querySelector('.sky-controls'))
resize()
waterfront.addEventListener('load',()=>{paintWaterfront();paint()})
waterfront.src=new URL('./yantai-night.webp',import.meta.url)
resume()
