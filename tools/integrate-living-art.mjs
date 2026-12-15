/**
 * Splice living-art-patch.js into public/index.html and drop superseded title code.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const idxPath = join(root, "public", "index.html");
const patchPath =
  process.env.LA_PATCH ||
  "/home/ubuntu/.cursor/projects/agent-repos-crown-survivors/uploads/living-art-patch_dcea.js";

let html = readFileSync(idxPath, "utf8");
let patch = readFileSync(patchPath, "utf8");

const md5 = createHash("md5").update(patch).digest("hex");
if (md5 !== "ea9e20705a1f2d300eb00612c268ead0") {
  throw new Error(`patch md5 mismatch: ${md5}`);
}

patch = patch.replace(/^\/\/ ===== LIVING KEY ART TITLE PATCH.*\n/, "");

// Integrated drawTitle — no wrapper on a legacy stub.
patch = patch.replace(
  /const LA_TITLE0=drawTitle;\s*\n/,
  "",
);
patch = patch.replace(/^drawTitle=function\(\)/m, "function drawTitle()");

// Logo flush under top bar (portrait + landscape).
patch = patch.replace(
  /const logoTop=util\.utilBot\+10\*U,logoBot=logoTop\+lm\.h,deckTop=logoBot\+18\*U/,
  "const logoTop=util.utilBot+2*U,logoBot=logoTop+lm.h,deckTop=logoBot+12*U",
);
patch = patch.replace(
  /const logoTop=util\.utilBot\+8\*U,logoBot=logoTop\+lm\.h;/,
  "const logoTop=util.utilBot+2*U,logoBot=logoTop+lm.h;",
);

// Seasonal row height matches laDrawDeck (44px).
patch = patch.replace(
  /function laDeckH\(E\)\{return 14\*U\+50\*U\+10\*U\+44\*U\+10\*U\+76\*U\+\(E\?54\*U:0\)\+14\*U\}/,
  "function laDeckH(E){const row4=E?44*U+10*U:0;return 14*U+50*U+10*U+44*U+10*U+76*U+row4+14*U}",
);

// Adaptive quality state (after LA= declaration line).
patch = patch.replace(
  /const LA=\{imgs:\{\},ready:false,failed:false,layers:null,t0:null,lastNow:0,frames:0,intro:true,err:null\};\s*\nwindow\.__la=LA;/,
  `const LA={imgs:{},ready:false,failed:false,layers:null,t0:null,lastNow:0,frames:0,intro:true,err:null};
LA.qual={level:0,forced:null,measuring:true,samples:[],median:null,phase:0};
LA._hidT=null;
window.__la=LA;`,
);

const lbUtilFn = `
function laTitleUtil(){const util={topY:SAT+10*U,utilBot:SAT+38*U};
 if(LB_API&&lbIn()){const u=LBS.user,chipY=util.utilBot+4*U,chipH=24*U,bw=56*U,cw=Math.min(W-24*U-bw-8*U,W*.52);
  rr(12*U,chipY,cw,chipH,8*U,'rgba(32,20,10,.84)','#2b1d12',2);avatar(12*U+14*U,chipY+chipH/2,9*U,u.avatar);txt(fitTxt(uLbl(u),cw-36*U,10),12*U+28*U,chipY+chipH/2,10,pal.paper,'left',false);button('SIGN OUT',W-12*U-bw,chipY,bw,chipH,lbSignOut,'#6a4a3a',8);util.utilBot=chipY+chipH+4*U}
 return util}
function laQualLevel(){const Q=LA.qual;return Q.forced!==null&&Q.forced!==undefined?Q.forced:Q.level}
function laQualRecord(ms){const Q=LA.qual;if(Q.forced!==null&&Q.forced!==undefined||!Q.measuring)return;Q.samples.push(ms);if(Q.samples.length<60)return;const s=Q.samples.slice().sort((a,b)=>a-b);Q.median=s[30];Q.samples=[];if(Q.median>20&&Q.level<2){Q.level++;Q.phase++;Q.cache=null;Q.measuring=true}else Q.measuring=false}
`;

patch = patch.replace(/function laPosterFrame\(/, `${lbUtilFn}\nfunction laPosterFrame(`);

// Use dynamic util + frame timing + quality gates in drawTitle.
patch = patch.replace(
  /function drawTitle\(\)\{\s*\n if\(\(LA\.ready\|LA\.failed\)/,
  `function drawTitle(){
 const _laT0=performance.now();
 if((LA.ready||LA.failed)`,
);

patch = patch.replace(
  /const E=evLive\(\),util0=tavernUtilBar;const LY=LA\.layers;\s*\n \/\/ util bar metrics without drawing\s*\n const util=\{topY:SAT\+10\*U,utilBot:SAT\+38\*U\};/,
  `const E=evLive(),util=laTitleUtil();const LY=LA.layers;const Ql=laQualLevel();
 if(document.hidden){if(LA._hidT===null)LA._hidT=performance.now()/1000;if(LA._hidT!==false)LA._hidT=LA._hidT}else LA._hidT=null;`,
);

patch = patch.replace(
  /const now=performance\.now\(\)\/1000;if\(LA\.t0===null\)LA\.t0=now;const tReal=now-LA\.t0;/,
  `const now=LA._hidT!==null&&LA._hidT!==false?LA._hidT:performance.now()/1000;if(LA.t0===null)LA.t0=now;const tReal=now-LA.t0;`,
);

// Parallax + intro zoom + effects by quality level
patch = patch.replace(
  /const driftX=Math\.sin\(t\*\.23\)\*7,driftY=Math\.sin\(t\*\.17\+\.8\)\*3;\s*\n const zoom=1\.012\+\.012\*Math\.sin\(t\*\.11\);\s*\n const introZoom=1\+\.10\*\(1-laEaseOut\(laClamp\(t\/1\.6,0,1\)\)\);\s*\n const Z=zoom\*introZoom;/,
  `const driftX=Ql>=2?0:Math.sin(t*.23)*7,driftY=Ql>=2?0:Math.sin(t*.17+.8)*3;
 const zoom=Ql>=2?1:1.012+.012*Math.sin(t*.11);
 const introZoom=Ql>=1?1:1+.10*(1-laEaseOut(laClamp(t/1.6,0,1)));
 const Z=zoom*introZoom;`,
);

patch = patch.replace(
  /laBlit\(C,C\.back,driftX\*\.25\*k,driftY\*\.25\*k\);\s*\n laShimmerBuf\(C,V,t\);/,
  "laBlit(C,C.back,driftX*.25*k,driftY*.25*k);\n if(Ql<1)laShimmerBuf(C,V,t);",
);

patch = patch.replace(
  /laEmbersBuf\(C,V,t,false,introBoost\);/,
  "if(Ql<2||!Ql)laEmbersBuf(C,V,t,false,introBoost); else if(Ql===2)laEmbersBuf(C,V,t,true,0);",
);

patch = patch.replace(
  /laShaftsBuf\(C,V,t,introBoost\);\s*\n laEmbersBuf\(C,V,t,true,introBoost\);/,
  `if(Ql<2){laShaftsBuf(C,V,t,introBoost);laEmbersBuf(C,V,t,true,introBoost);}else laEmbersBuf(C,V,t,true,0);`,
);

// Half embers at quality 1 — filter in laEmbersBuf call via boost hack: use slice in laEmbers - simpler to pass half at draw level
// Patch laEmbersBuf at end - we'll add wrapper after insert

patch = patch.replace(
  /titleLayout=\{goldTop:util\.topY,goldBottom:util\.utilBot,deckTop:L\.deckTop,deckBottom:L\.deckBot,stageTop:L\.logoTop,stageBot:L\.deckTop-10\*U\};\s*\n\};/,
  `titleLayout={goldTop:util.topY,goldBottom:util.utilBot,deckTop:L.deckTop,deckBottom:L.deckBot,stageTop:L.logoTop,stageBot:L.deckTop-10*U};
 laQualRecord(performance.now()-_laT0);
};`,
);

patch = patch.replace(
  /const E=evLive\(\),util=\{topY:SAT\+10\*U,utilBot:SAT\+38\*U\};const L=laLayout\(E,util\);/,
  "const E=evLive(),util=laTitleUtil();const L=laLayout(E,util);",
);

const oldBlock =
  /const TAVERN_PH=\{[^]*?function drawTavernStage\([^]*?return\{logoBottom,stageBot,hy\}\}\s*\nfunction drawTitle\(\)\{[^]*?stageBot:deck\.deckTop-10\*U\}\}\s*\n/;
if (!oldBlock.test(html)) {
  throw new Error("old title block not found");
}
html = html.replace(oldBlock, "");

const marker = "\n})();\n</script></body></html>";
if (!html.includes(marker)) throw new Error("IIFE end marker missing");
html = html.replace(marker, `\n${patch}\n})();\n</script></body></html>`);

// Half embers for Ql===1
html = html.replace(
  "function laEmbersBuf(C,V,t,f,b){laOnBuf(C,()=>laEmbers(V,t,f,b))}",
  "function laEmbersBuf(C,V,t,f,b){laOnBuf(C,()=>{const q=laQualLevel();if(q===1&&!f){for(let i=0;i<LA.parts.length;i+=2){const p=LA.parts[i],ox=p._ox??p.x;p._ox=ox;p.x=ox+99999}}laEmbers(V,t,f,b);if(q===1&&!f){for(const p of LA.parts)if(p._ox!==undefined){p.x=p._ox;delete p._ox}}})}",
);

writeFileSync(idxPath, html);
console.log("OK — integrated living art", { idxBytes: html.length, patchMd5: md5 });