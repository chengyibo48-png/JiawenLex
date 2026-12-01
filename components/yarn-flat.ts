import { anchors, calendarX, campusStations, folioCardPoint, folioTabs, frameCamera, mix, recapAnchors, rowCenters, sceneWeights, smooth, transfer, transitionHandle,
  yarnColors, yarnCurves, type Point, type Project, type YarnFrame, type YarnRenderer } from "./yarn-shapes";

export function flatYarn(canvas: HTMLCanvasElement, dark: boolean, projectOverlay: Project): YarnRenderer {
  const ctx = canvas.getContext("2d");
  let target: YarnFrame | undefined, hitBoxes: { id: typeof campusStations[number]["id"]; x: number; y: number; height: number; width: number }[] = [];
  function paint(frame: YarnFrame) {
    if (!ctx || !canvas.clientWidth || !canvas.clientHeight) return;
    const w=canvas.clientWidth,h=canvas.clientHeight,dpr=Math.min(devicePixelRatio||1,1.35);
    if(canvas.width!==Math.round(w*dpr)||canvas.height!==Math.round(h*dpr)){
      canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);
    }
    ctx.setTransform(dpr,0,0,dpr,0,0);
    const light = ctx.createRadialGradient(w*.36,h*.29,10,w*.44,h*.41,w*.67);
    light.addColorStop(0,dark?"#4b4a43":"#e9d7b7");
    light.addColorStop(1,dark?"#252e31":"#a38a6e");
    ctx.fillStyle=light;ctx.fillRect(0,0,w,h);
    target = frame;
    const {half,target:cameraHeight,x:focusX,z:focusZ,close}=frameCamera(frame,w/h),scale=h/(2*half),{yaw,pitch}=frame.camera;
    const a=Math.cos(yaw),b=Math.sin(yaw),c=Math.cos(pitch),d=Math.sin(pitch);
    const project=([x,y,z]:Point) => {
      const dx=x-focusX,dz=z-focusZ;
      return [w/2+scale*(dx*a-dz*b),h/2-scale*((y-cameraHeight)*c-d*(dx*b+dz*a))];
    };
    const {progress:p,selected}=frame,[start,week,review]=sceneWeights(p);
    function line(points: Point[], stroke: string, width: number, close=false) {
      ctx!.beginPath();points.forEach((point,i)=>{
        const [x,y]=project(point);
        if(i)ctx!.lineTo(x,y);else ctx!.moveTo(x,y);
      });
      if(close)ctx!.closePath();ctx!.strokeStyle=stroke;ctx!.lineWidth=width;ctx!.stroke();
    }
    function plate(x:number,y:number,z:number,width:number,depth:number,color:string,border:string) {
      const dx=width/2,dz=depth/2,r=.09;
      line([[x-dx+r,y,z-dz],[x+dx-r,y,z-dz],[x+dx,y,z-dz+r],[x+dx,y,z+dz-r],
        [x+dx-r,y,z+dz],[x-dx+r,y,z+dz],[x-dx,y,z+dz-r],[x-dx,y,z-dz+r]],border,1.35,true);
      ctx!.fillStyle=color;ctx!.fill();
    }
    function face(points:Point[],color:string,edge="#6c655a") {
      line(points,edge,Math.max(.6,scale*.012),true);ctx!.fillStyle=color;ctx!.fill();
    }
    function box(x:number,y:number,z:number,width:number,height:number,depth:number,colors:string[]) {
      const a=x-width/2,b=x+width/2,c=z-depth/2,d=z+depth/2,top=y+height;
      face([[a,y,d],[b,y,d],[b,top,d],[a,top,d]],colors[0]);
      const side=frame.camera.yaw>=0?b:a;
      face([[side,y,d],[side,y,c],[side,top,c],[side,top,d]],colors[1]);
      face([[a,top,d],[b,top,d],[b,top,c],[a,top,c]],colors[2]);
    }
    ctx.lineCap="round";ctx.lineJoin="round";
    const local=smooth(.42,.91,close);
    ctx.globalAlpha=1-local;
    ctx.save();ctx.shadowBlur=26;ctx.shadowColor="#000a";ctx.shadowOffsetY=13;
    plate(0,-.15-.62*local,0,8.83,4.68,"#213a57","#6e7280");ctx.restore();
    plate(0,-.06-.62*local,0,8.69,4.55,"#aa8e60","#d0ae78");
    plate(0,.058-.62*local,0,8.55,4.41,dark?"#41566b":"#e7e5da",dark?"#7691a2":"#fff9eb");
    const station=campusStations.find(item=>item.id===frame.room);
    if(station&&local>.02){
      ctx.globalAlpha=local;const [x,,z]=station.point;
      plate(x,-.09,z,3.16,2.66,"#273e55","#c9aa79");
      plate(x,.036,z,2.99,2.49,dark?"#405a6d":"#9bafb1","#c1a37b");
    }
    ctx.globalAlpha=1;
    hitBoxes=[];
    if(week+review>.01){
      ctx.globalAlpha=Math.max(week,review);
      rowCenters.forEach((z,i)=>plate(-.03,.15,z,7.97,.76,dark?i%2?"#506681":"#5c7188":i%2?"#e7e2d9":"#f8f1e3",yarnColors[i]));
      ctx.globalAlpha=week;
      for(let i=0;i<8;i++){const x=calendarX(i)-.49;line([[x,.161,-1.89],[x,.161,1.89]],dark?"#9ab1bc":"#afa99d",.8);}
      if(frame.todayColumn>=0){ctx.globalAlpha=week*.38;plate(calendarX(frame.todayColumn),.182,0,.91,3.83,"#efc694","#ddb280");}
    }
    ctx.globalAlpha=1;
    if(close<.78 && p>.48)yarnCurves.forEach((stages,i)=>{
      const group=Math.floor(i/7),weekday=i%7,[a,b]=transfer(i,p);
      const path=stages[0].map((point,k)=>point.map((value,dim)=>mix(mix(value,stages[1][k][dim],a),stages[2][k][dim],b))as Point);
      const present=Boolean(frame.activity[group]&(1<<weekday));
      ctx.globalAlpha=review>.5?1:selected<0||selected===i?1:.56;
      ctx.globalAlpha*=smooth(.70,.98,a);
      if(frame.states[i]<0&&review<.5)ctx.globalAlpha*=.52;
      line(path,review>.5&&!present?dark?"#53677a":"#c7cbcc":yarnColors[group],Math.max(2.2,scale*(selected===i?.13:.075)));
      if(review>.01){const [x, ,z]=anchors[i];ctx.globalAlpha=review;
        line([[x-.36,.21,z+.16],[x+.36,.21,z+.16]],(frame.prior[group]&(1<<weekday))?"#71849a":"#b6b3ad",Math.max(2.2,scale*.078));
      }
    });
    ctx.globalAlpha=1;
    if(start>.045 && frame.room){
      const tones=["#507d96","#a96854","#886e95","#4e7f78","#996b66"];
      [...campusStations].sort((a,b)=>a.point[2]-b.point[2]).forEach(site=>{
        const i=campusStations.findIndex(item=>item.id===site.id),[x,,z]=site.point;
        const selected=frame.room===site.id,y=.13-.58*(1-start)-(selected?0:close*.7);
        if(!selected)return;
        ctx!.globalAlpha=selected?start:start*(1-close);
        if(selected&&close>.53){
          plate(x,.17,z,1.92,1.58,"#b79871","#796c60");
          box(x,.17,z-.72,1.90,1.06,.11,["#ddc1a1","#a28a74","#f4deba"]);
          box(x-.89,.17,z-.11,.12,1.06,1.18,["#c5a987","#9a8271","#ead4ab"]);
          box(x+.15,.29,z+.16,.94,.19,.52,["#ad7750","#875f45","#d09e69"]);
          const y=.50+.09*frame.instrument;
          if(site.id==="listening"||site.id==="speaking") {
            box(x+.12,y,z+.12,.66,.08,.37,["#314357","#273448","#617483"]);
            const [px,py]=project([x+.07,y+.19,z+.15]);ctx!.fillStyle=site.id==="speaking"?"#d5ad66":"#708997";
            ctx!.beginPath();ctx!.ellipse(px,py,scale*.13,scale*.11,0,0,Math.PI*2);ctx!.fill();
          }else if(site.id==="vocabulary")box(x+.13,y,z+.12,.63,.19,.37,["#825e49","#6b534b","#e0b283"]);
          else plate(x+.12,y,z+.13,.63,.35,"#ffefd1","#a98f75");
          const [px,py]=project([x+.15,y+.10,z+.12]);hitBoxes.push({id:site.id,x:px,y:py,width:scale*.85,height:scale*.53});
        }else {
          const wall=dark?"#ac9d90":"#e7cba7",he=.75*(1-.58*smooth(.1,.55,close));
          box(x,y,z,1.37,.09,1.18,["#92836e","#776c60","#ceaa80"]);
          box(x,y+.08,z,1.22,he,1.06,[wall,"#a89179","#f1d9b8"]);
          box(x,y+he+.08,z,1.33,.16,1.17,[tones[i],"#4f4b58",tones[i]]);
          for(const dx of [-.39,.38])face([[x+dx-.09,y+.27,z+.54],[x+dx+.09,y+.27,z+.54],[x+dx+.09,y+.52,z+.54],[x+dx-.09,y+.52,z+.54]],"#71899b");
          face([[x-.13,y+.10,z+.55],[x+.13,y+.10,z+.55],[x+.13,y+.45,z+.55],[x-.13,y+.45,z+.55]],"#75584d");
          const [px,py]=project([x+.24,y+.58,z+.55]);const mark=frame.stationStates[i];
          ctx!.fillStyle=mark===3?"#f29c69":mark===2?"#8bd2ad":mark===1?"#ffcf74":"#a2947f";
          ctx!.beginPath();ctx!.arc(px,py,Math.max(2,scale*.039),0,Math.PI*2);ctx!.fill();
          const [hx,hy]=project([x,y+.5,z]);hitBoxes.push({id:site.id,x:hx,y:hy,width:scale*1.35,height:scale*1.03});
        }
      });
      ctx.globalAlpha=1;
    }
    if(p<.83 && close<.54) {
      const unfold=smooth(.015,.83,p), away=smooth(.13,.54,close);
      const angle=2.18*unfold+.12*away;
      const hingeY=.32-.68*smooth(.76,1,unfold)-.48*away, hingeZ=-1.41;
      box(0,.087-.36*unfold-.40*away,0,6.72,.09,3.15,["#223c4b","#162d3b","#3e5760"]);
      for (let i=0;i<7;i++) plate((i%3-1)*.025,.162+i*.023-.36*unfold-.40*away,0,6.46,2.98,i%3===1?"#bba578":"#e5d6ae","#a98f69");
      for (const [i, tab] of folioTabs.entries()) plate(tab[0],.31-.39*unfold-.40*away,tab[2],.96,.52,yarnColors[i]??"#88654d","#64584a");
      const onLid=(x:number,z:number,y=0):Point=>[x,hingeY+Math.sin(angle)*z+y,hingeZ+Math.cos(angle)*z];
      const thickness=.077, width=3.35, end=2.94;
      face([onLid(-width,end),onLid(width,end),onLid(width,end,thickness),onLid(-width,end,thickness)],"#192e3a");
      face([onLid(-width,.01,thickness),onLid(width,.01,thickness),onLid(width,end,thickness),onLid(-width,end,thickness)],"#304f61","#182d39");
      line([onLid(-3.09,.19,.082),onLid(3.09,.19,.082),onLid(3.09,end-.19,.082),onLid(-3.09,end-.19,.082)],"#be9d61",Math.max(1,scale*.018),true);
      if(p<.20) {
        const [lx,ly]=project(onLid(-2.59,1.67,.088));
        ctx.font="600 "+Math.max(12,scale*.39)+"px Georgia";ctx.fillStyle="#e7c78c";ctx.fillText("JiawenLex",lx,ly);
      }
    }
    const archive=p>1.012&&frame.archived>=0;
    const cardIndex=archive?frame.archived:frame.recommendation;
    if(close<.37 && (p<1.012 ? cardIndex>=0 : archive)) {
      const [x,y,z]=folioCardPoint(cardIndex,p);
      const size=mix(1.32,.67,smooth(.67,.99,p));
      const [sx,sy]=project([x+.08,mix(.458,.194,smooth(.17,.62,p)),z+.07]);
      const depth=Math.max(5,scale*size*.42), shading=ctx.createRadialGradient(sx,sy,0,sx,sy,depth);
      shading.addColorStop(0,"#39281276");shading.addColorStop(1,"#39281200");
      ctx.fillStyle=shading;ctx.fillRect(sx-depth,sy-depth,depth*2,depth*2);
      box(x,y,z,size,.049,size*.50,["#b69b6d","#aa8964","#ffe9b7"]);
      if(archive || frame.states[cardIndex]>=2) {
        const [cx,cy]=project([x+size*.27,y+.055,z]);ctx.fillStyle="#567f66";
        ctx.beginPath();ctx.arc(cx,cy,Math.max(3,scale*.071),0,Math.PI*2);ctx.fill();
      }
    }
    function overlay(index:number,point:Point,shown:boolean){
      const [x,y]=project(point);projectOverlay(index,x,y,shown&&x>3&&y>3&&x<w-3&&y<h-3);
    }
    anchors.forEach((point,i)=>overlay(i,point,week>.59));
    recapAnchors.forEach((point,i)=>overlay(i+30,point,review>.59));
    folioTabs.forEach((point,i)=>overlay(50+i,point,start>.71&&close<.25));
    const card=folioCardPoint(frame.recommendation,p);
    overlay(55,[card[0],card[1]+.17,card[2]],start>.92&&close<.25&&frame.recommendation>=0);
    rowCenters.forEach((z,i)=>overlay(i+38,[-3.74,.27,z],week>.59));
    for(let i=0;i<7;i++)overlay(42+i,[calendarX(i),.21,-2.07],week>.59||review>.59);
    overlay(29,transitionHandle(p),p<1.84&&close<.2);
  }
  return { paint, pick(clientX,clientY){
    if(!target||target.progress>.04)return null;
    const rect=canvas.getBoundingClientRect(),x=clientX-rect.left,y=clientY-rect.top;
    return [...hitBoxes].reverse().find(item=>Math.abs(x-item.x)<item.width/2&&Math.abs(y-item.y)<item.height/2)?.id??null;
  }, dispose(){ctx?.clearRect(0,0,canvas.width,canvas.height);} };
}
