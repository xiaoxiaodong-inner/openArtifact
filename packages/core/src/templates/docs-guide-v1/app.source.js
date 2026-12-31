(()=>{"use strict";
const D=document,E=D.documentElement,M=()=>Object.create(null),$=i=>D.getElementById(i),$$=(s,r=D)=>[...r.querySelectorAll(s)];
const on=(e,v,f)=>e&&e.addEventListener(v,f),sa=(e,k,v)=>e&&e.setAttribute(k,String(v)),ta=(e,k,v)=>e&&e.toggleAttribute(k,!!v),tg=(e,c,v)=>e&&e.classList.toggle(c,!!v);
const go=(e,b)=>e?.scrollIntoView({behavior:"smooth",...(b?{block:b}:{})});
const K="click",H="hidden",AC="aria-checked",AE="aria-expanded",BG="btn btn--ghost btn--sm",mem={th:"system",ac:"",cp:M(),cl:M()},mc=M(),chs=M(),ord=[];
let G,L,rt={p:"",a:""},obs,sIdx=[],syncT=0,en=0;
const ACC="|墨黑|Ink|#111,cobalt|钴蓝|Cobalt|#1d4ed8,emerald|松绿|Emerald|#15803d,amber|琥珀|Amber|#b45309,rose|绯红|Rose|#be123c,violet|紫罗兰|Violet|#6d28d9".split(",").map(x=>x.split("|"));
const ZH="复制|✓ 已复制|← 上一章|下一章 →|本章自检点|✓ 已确认|交付自检进度|暂不可交付|自检全部通过|复制待办事项|✓ 已复制|重置|✓ 本组已完成|会话内自检，刷新不保留。|章节|小节|FAQ|术语|BEFORE|AFTER|加载失败|按 ⌘K 检索".split("|");
const EN="Copy|✓ Copied|← Prev|Next →|Checkpoint|✓ Done|Checklist|Not ready|All passed|Copy todo|✓ Copied|Reset|✓ Done|Session-only.|Chapter|Section|FAQ|Term|BEFORE|AFTER|Load failed|Press ⌘K".split("|");
const nav=$("site-nav"),main=$("main"),body=$("site-body"),toc=$("toc-list"),tocW=$("site-toc"),scrim=$("nav-scrim"),mBtn=$("btn-menu");
const esc=s=>String(s??"").replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
const href=u=>/^(javascript|vbscript|data):/i.test((u=String(u||"").trim()).replace(/&amp;/g,"&"))?"#":u;
const slug=(s,m)=>{let b=String(s||"").toLowerCase().trim().replace(/[^\p{L}\p{N}_\-\s]/gu,"").replace(/\s+/g,"-").replace(/-+/g,"-")||"s",id=b,n=2;while(m[id])id=b+"-"+n++;return m[id]=1,id};
const pipes=b=>b.split("\n").map(l=>l.trim()).filter(Boolean).map(l=>l.replace(/^[-*]\s+/,"").split("|").map(x=>x.trim()));
const h=(t,c,b,a="")=>`<${t}${c?` class="${c}"`:""}${a}>${b}</${t}>`,dv=(c,b,a="")=>h("div",c,b,a),sp=(c,b,a="")=>h("span",c,b,a),bt=(c,b,a="")=>h("button",c,b,' type="button"'+a);

const inl=r=>{const c=[];return esc(String(r||"").replace(/`([^`]+)`/g,(_,x)=>`\0${c.push(`<code>${esc(x)}</code>`)-1}\0`)).replace(/!\[([^\]]*)\]\(([^)]+)\)/g,(_,a,u)=>`<img src="${href(u)}" alt="${a}">`).replace(/\[([^\]]+)\]\(([^)]+)\)/g,(_,t,u)=>`<a href="${href(u)}">${t}</a>`).replace(/\*\*(.+?)\*\*/g,"<strong>$1</strong>").replace(/~~(.+?)~~/g,"<del>$1</del>").replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g,"$1<em>$2</em>").replace(/\0(\d+)\0/g,(_,i)=>c[+i])};

function scHtml(k,arg,b,m){
if("info warning danger success".includes(k))return dv("banner banner--"+k,(arg?h("p","banner__title",inl(arg)):"")+md(b,m));
if(k==="kpi"){const rs=pipes(b);return dv("kpi-grid",rs.map(p=>dv("kpi-card",sp("kpi-card__val",inl(p[0]))+sp("kpi-card__label",inl(p[1]))+(p[2]?sp("kpi-card__sub",inl(p[2])):""))).join(""),` style="--kpi-cols:${Math.min(4,Math.max(2,rs.length||2))}"`)}
if(k==="flow")return dv("fm",dv("fm__main fm__main--conn",pipes(b).map((r,i,a)=>{const q=r.length>=3,d=q?r[2]:r[1];return dv("fm__box",sp("fm__kicker",esc(q?r[0]:String(i+1).padStart(2,"0")))+h("p","fm__title",inl(q?r[1]:r[0]))+(d?h("p","fm__desc",inl(d)):""),r[3]&&/accent/i.test(r[3])?" data-accent":"")+(i<a.length-1?'<div class="fm__conn"><span class="fm__track"><span class="fm__dot"></span><span class="fm__head">▸</span></span></div>':"")}).join("")));
if(k==="compare"){const q=b.split(/^---\s*$/m),sd=(tx,fb)=>{const ls=(tx||"").trim().split("\n"),hd=/^#{2,4}\s+/.test(ls[0]||"")?ls.shift().replace(/^#{2,4}\s+/,"").trim():fb;return dv("ba-card__head",inl(hd))+dv("ba-card__body",md(ls.join("\n"),m))};return dv("ba-grid",dv("ba-card ba-card--before",sd(q[0],L[18]))+dv("ba-card ba-card--after",sd(q[1],L[19])))}
if(k==="tabs"){const ck=b.split(/^===\s+(.+)$/m),it=[];for(let i=1;i<ck.length;i+=2)it.push([ck[i].trim(),(ck[i+1]||"").trim()]);return it.length?dv("tabs",dv("tabs__bar",it.map((x,i)=>bt("tabs__btn",esc(x[0]),` role=tab data-tab=${i} aria-selected=${!i}`)).join("")," role=tablist")+it.map((x,i)=>dv("tabs__panel",md(x[1],m),` role=tabpanel data-panel=${i}${i?" hidden":""}`)).join("")," data-tabs"):md(b,m)}
return md(b,m);
}

function md(src,m=M()){
const ls=String(src||"").replace(/\r\n?/g,"\n").split("\n"),out=[],F=/^(`{3,}|~{3,})\s*(.*)$/;
const isH=l=>/^<(details|summary|div|section|figure|table|ul|ol|dl|aside|nav|header|footer|article|svg|blockquote|pre|hr|p|h[1-6])\b/i.test(l.trim());
const scO=t=>/^:::(info|warning|danger|success|compare|tabs|flow|kpi)(?:\s+(.*))?$/.exec(t),isT=i=>ls[i].includes("|")&&i+1<ls.length&&/^\s*\|?[\s:|-]+\|[\s:|-]+$/.test(ls[i+1]);
for(let i=0;i<ls.length;){
const l=ls[i],t=l.trim();if(!t){i++;continue}
let x=F.exec(t);
if(x){const b=[];i++;while(i<ls.length&&ls[i].trim()!==x[1])b.push(ls[i++]);i++;out.push(dv("code-block",dv("code-block__head",sp("",esc(x[2].trim()||"text"))+bt(BG+" js-copy",L[0]))+`<pre><code>${esc(b.join("\n"))}</code></pre>`));continue}
if(x=scO(t)){const b=[];let d=1,f="";i++;while(i<ls.length&&d>0){const ct=ls[i].trim(),cf=F.exec(ct);if(cf)f=f===cf[1]?"":f||cf[1];else if(!f){if(scO(ct))d++;else if(ct===":::"&&!--d){i++;break}}b.push(ls[i++])}out.push(scHtml(x[1],(x[2]||"").trim(),b.join("\n"),m));continue}
if(isH(l)){const tag=/^<([a-z0-9-]+)/i.exec(t)[1].toLowerCase(),b=[l];i++;if(!t.toLowerCase().endsWith("</"+tag+">")&&!/\/>$/.test(t)&&tag!=="hr"){let d=1,oR=new RegExp(`<${tag}(\\s|>)`,"gi"),cR=new RegExp(`</${tag}>`, "gi");while(i<ls.length&&d>0){const c=ls[i++];d+=(c.match(oR)||[]).length-(c.match(cR)||[]).length;b.push(c)}}out.push(b.join("\n"));continue}
if(x=/^(#{1,6})\s+(.+)$/.exec(t)){let tx=x[2].trim(),im=/\s+\{#([A-Za-z0-9_\-]+)\}\s*$/.exec(tx),id=im?(tx=tx.slice(0,im.index).trim(),m[im[1]]=1,im[1]):slug(tx,m);out.push(h("h"+x[1].length,"",inl(tx),` id="${esc(id)}"`));i++;continue}
if(/^([-*_])\1{2,}$/.test(t)){out.push("<hr>");i++;continue}
if(isT(i)){const sR=r=>r.trim().replace(/^\||\|$/g,"").split("|").map(c=>c.trim()),hd=sR(l),rs=[];i+=2;while(i<ls.length&&ls[i].trim()&&ls[i].includes("|"))rs.push(sR(ls[i++]));out.push(dv("table-wrap",`<table><thead><tr>${hd.map(c=>h("th","",inl(c))).join("")}</tr></thead><tbody>${rs.map(r=>h("tr","",hd.map((_,j)=>h("td","",inl(r[j]||""))).join(""))).join("")}</tbody></table>`));continue}
if(/^>\s?/.test(t)){const b=[];while(i<ls.length&&/^>\s?/.test(ls[i].trim()))b.push(ls[i++].trim().replace(/^>\s?/,""));out.push(h("blockquote","",md(b.join("\n"),m)));continue}
if(/^([-*+]|\d+\.)\s+/.test(t)){const o=/^\d+\./.test(t),re=o?/^\s*\d+\.\s+(.*)$/:/^\s*[-*+]\s+(.*)$/,it=[];while(i<ls.length&&re.test(ls[i]))it.push(h("li","",inl(re.exec(ls[i++])[1])));out.push(h(o?"ol":"ul","",it.join("")));continue}
const pb=[];while(i<ls.length){const cl=ls[i],ct=cl.trim();if(!ct||/^(`{3,}|~{3,}|:::|#{1,6}\s|>\s?|[-*+]\s|\d+\.\s|([-*_])\2{2,}$)/.test(ct)||isH(cl)||isT(i))break;pb.push(ct);i++}
out.push(h("p","",inl(pb.join(" "))));
}
return out.join("\n");
}

function initLook(){
const sysD=matchMedia("(prefers-color-scheme: dark)"),syncI=r=>{ta($("icon-sun"),H,r==="dark");ta($("icon-moon"),H,r!=="dark")};
const apply=()=>{const r=mem.th==="system"?(sysD.matches?"dark":"light"):mem.th;syncT=1;sa(E,"data-theme",r);mem.ac?sa(E,"data-accent",mem.ac):E.removeAttribute("data-accent");syncT=0;syncI(r);ta($("look-dot"),H,!mem.ac);$$("#theme-seg button").forEach(b=>sa(b,AC,b.dataset.themeVal===mem.th));$("accent-name").textContent=(ACC.find(x=>x[0]===mem.ac)||ACC[0])[en?2:1];$$("#accent-swatches button").forEach(b=>sa(b,AC,b.dataset.accentVal===mem.ac))};
const qt=new URLSearchParams(location.search).get("theme"),pre=E.getAttribute("data-theme"),sw=$("accent-swatches"),lb=$("btn-look"),lp=$("look-pop");
if(qt==="light"||qt==="dark")mem.th=qt;else if(pre==="light"||pre==="dark")mem.th=pre;
sw.innerHTML=ACC.map(a=>bt("swatch","",` role="radio" data-accent-val="${a[0]}" aria-label="${a[en?2:1]}" title="${a[en?2:1]}" style="--sw:${a[3]}"`)).join("");
$$("button",sw).forEach(b=>on(b,K,()=>{mem.ac=b.dataset.accentVal;apply()}));
$$("#theme-seg button").forEach(b=>on(b,K,()=>{mem.th=b.dataset.themeVal;apply()}));
on(lb,K,e=>{e.stopPropagation();lp.hidden=!lp.hidden;sa(lb,AE,!lp.hidden)});
on(D,K,e=>{if(!lp.hidden&&!lp.contains(e.target)&&e.target!==lb){lp.hidden=true;sa(lb,AE,false)}});
sysD.addEventListener?.("change",apply);
new MutationObserver(()=>{if(!syncT){const dt=E.getAttribute("data-theme");if(dt==="dark"||dt==="light"){mem.th=dt;syncI(dt);$$("#theme-seg button").forEach(b=>sa(b,AC,b.dataset.themeVal===mem.th))}}}).observe(E,{attributes:true,attributeFilter:["data-theme"]});
apply();
}

const closeNav=()=>{tg(nav,"is-open",0);tg(scrim,"is-open",0);sa(mBtn,AE,false)};
on(mBtn,K,()=>{const o=!nav.classList.contains("is-open");tg(nav,"is-open",o);tg(scrim,"is-open",o);sa(mBtn,AE,o)});
on(scrim,K,closeNav);
const copyTxt=(tx,b,ok)=>{const dn=()=>{let p=b.textContent;b.textContent=ok;setTimeout(()=>b.textContent=p,1400)},fb=()=>{let t=D.createElement("textarea");t.value=tx;t.style.cssText="position:fixed;opacity:0";D.body.append(t);t.select();try{D.execCommand("copy");dn()}catch{}t.remove()};navigator.clipboard?.writeText(tx).then(dn,fb)||fb()};
const headHtml=(ch,r,pct)=>h("header","step-head",dv("step-head__eyebrow",sp("",esc(ch.eyebrow||""))+(r?sp("",esc(r)):""))+(pct!=null?dv("step-progress",dv("step-progress__fill","",` style="width:${pct}%"`)):"")+h("h1","",esc(ch.title))+(ch.lead?h("p","step-head__lead",esc(ch.lead)):"")+(ch.badges?dv("step-head__meta",ch.badges.map(b=>sp("badge",esc(b))).join("")):""));

function wireCl(ch){
const f=[],ck='<svg viewBox="0 0 16 16"><path d="M3 8.5L6.5 12L13 4.5"/></svg>',C="calm";
ch.groups.forEach((g,gi)=>g.items.forEach((it,ii)=>f.push({...it,gi,ii})));
const N=f.length,bars=f.map((it,i)=>bt(C+"__cell"+(!it.ii&&i?" is-gstart":""),"",` data-cj="${esc(it.no)}" title="${esc(it.no+" "+it.text)}"`)).join("");
const grps=ch.groups.map((g,gi)=>h("h2",C+"-group-h",sp("",esc(g.title))+sp(C+"-done-tag",L[12],` data-gd="${gi}"`),` id="group-${gi}" data-toc-title="${esc(g.title)}"`)+h("ul",C+"-list",g.items.map(it=>h("li",C+"-item",sp(C+"-item__no",esc(it.no))+sp("",sp(C+"-item__text",esc(it.text))+(it.hint?sp(C+"-item__hint",esc(it.hint)):""))+sp(C+"-item__box",ck,' aria-hidden="true"'),` id="dod-${esc(it.no)}" data-ci="${esc(it.no)}" data-g="${gi}" tabindex="0" role="checkbox" aria-checked="false"`)).join(""))).join("");
return[headHtml(ch,en?`${N} gates`:`${N} 项门禁`,null)+dv("prose-wrap",h("section",C,dv(C+"__top",h("p",C+"__label",L[6])+sp("badge badge--warning",L[7],' id="calm-gate"')+dv(C+"__actions",bt(BG,L[9],' id="calm-copy-todo"')+bt(BG,L[11],' id="calm-reset" hidden'))+dv(C+"__count-wrap",h("p",C+"__score","0",' id="calm-score"')+sp(C+"__unit",en?`/ ${N}`:`/ ${N} 项`)))+dv(C+"__bar",bars,' id="calm-bar"')+dv(C+"__foot",h("p",C+"__verdict","",' id="calm-verdict"'))+h("p",C+"__caveat",esc(ch.caveat||L[13])),' id="calm-box" data-band="none"')+h("article","prose",grps)),()=>{
const box=$("calm-box"),sc=$("calm-score"),gt=$("calm-gate"),vd=$("calm-verdict"),rs=$("calm-reset"),cp=$("calm-copy-todo"),its=$$("[data-ci]"),cls=$$("[data-cj]"),st=mem.cl[ch.id]||(mem.cl[ch.id]=M());
const sync=()=>{let d=0,gc=ch.groups.map(g=>[g.items.length,0]);its.forEach((e,i)=>{const o=!!st[e.dataset.ci],gi=+e.dataset.g;tg(e,"is-on",o);sa(e,AC,o);tg(cls[i],"is-on",o);if(o){d++;gc[gi][1]++}});gc.forEach((c,gi)=>{const fg=c[0]>0&&c[1]===c[0];tg(D.querySelector(`[data-gd="${gi}"]`),"is-on",fg);its.forEach((e,i)=>{if(+e.dataset.g===gi)tg(cls[i],"is-gdone",fg)})});const full=N>0&&d===N;sc.textContent=d;ta(rs,H,!d);ta(cp,H,full);tg(box,"is-full",full);box.dataset.band=full?"full":d?"mid":"none";gt.textContent=full?L[8]:L[7];gt.className="badge badge--"+(full?"success":"warning");vd.textContent=en?`${d}/${N}`:full?`已完成 ${N} / ${N} 项 — 自检全部通过。`:d?`已完成 ${d} / ${N} 项，仍有 ${N-d} 项未完成。`: `逐项核对下方 ${N} 条门禁。`};
on(cp,K,()=>{const r=[];ch.groups.forEach(g=>g.items.forEach(it=>{if(!st[it.no])r.push(`- [ ] ${it.no}. ${it.text}`)}));if(r.length)copyTxt(r.join("\n"),cp,L[10])});
its.forEach(e=>{const fn=()=>{st[e.dataset.ci]=!st[e.dataset.ci];sync()};on(e,K,fn);on(e,"keydown",k=>{if(k.key===" "||k.key==="Enter"){k.preventDefault();fn()}})});
cls.forEach(c=>on(c,K,()=>go($("dod-"+c.dataset.cj),"center")));
on(rs,K,()=>{for(const k of Object.keys(st))delete st[k];sync()});sync();
}];
}

const loadMd=async p=>p in mc?mc[p]:(mc[p]=await(async()=>{const r=await fetch(p);if(!r.ok)throw new Error(r.status);return r.text()})());
async function renderPage(){
if(!ord.length)return;
const[p,a]=(location.hash||"").replace(/^#\/?/,"").split("#");rt={p:chs[p]?p:ord[0],a:a||""};
const ch=chs[rt.p];closeNav();tg(body,"is-wide",ch.wide);
nav.innerHTML=G.nav.map(g=>h("section","nav-group",h("h2","nav-group__label",esc(g.group))+g.items.map(it=>h("a","nav-item"+(it.highlight?" nav-item--highlight":""),sp("nav-item__num",esc(it.num||"•"))+sp("",esc(it.title))+(it.highlight?sp("nav-ping","",' aria-hidden="true"'):""),` href="#/${esc(it.id)}"${it.id===ch.id?' aria-current="page"':""}`)).join(""))).join("");
const i=ord.indexOf(ch.id),pv=ord[i-1]&&chs[ord[i-1]],nx=ord[i+1]&&chs[ord[i+1]];
const pn=ch.wide?"":h("nav","prevnext",(pv?h("a","",h("small","",L[2])+h("strong","",esc(pv.title)),` href="#/${esc(pv.id)}" data-dir="prev"`):"")+(nx?h("a","",h("small","",L[3])+h("strong","",esc(nx.title)),` href="#/${esc(nx.id)}" data-dir="next"`):""));
const cpH=ch.checkpoint?.length?h("section","checkpoint",h("p","checkpoint__title",sp("",L[4])+sp("badge","0 / "+ch.checkpoint.length," data-cpc"))+h("ul","",ch.checkpoint.map((t,j)=>h("li","",h("label","",`<input type="checkbox" data-i="${j}">`+sp("",esc(t))))).join(""))+h("p","checkpoint__done",L[5]," data-cpd hidden"),` data-cp="${esc(ch.id)}"`):"";
const ft=h("footer","site-foot",`${esc(G.footer||G.title)} · ${L[21]}`);
let afterCl;
if(ch.type==="checklist"){const[chH,fn]=wireCl(ch);main.innerHTML=chH+pn+ft;afterCl=fn}
else{let src="";try{src=await loadMd(ch.file)}catch(_){src="> "+L[20]}const st=ord.filter(id=>!chs[id].wide&&chs[id].type!=="checklist"),si=ch.wide?0:st.indexOf(ch.id)+1;main.innerHTML=(ch.wide?"":headHtml(ch,si?(en?`Ch ${si}/${st.length}`:`第 ${si}/${st.length} 章`):"",si?Math.round(si/st.length*100):null))+h("article","prose",md(src),` data-source-file="${esc(ch.file)}"`)+dv("prose-wrap",cpH)+pn+ft}
obs?.disconnect();obs=null;const hs=$$(".prose h2[id], .prose h3[id]",main);
if(!hs.length||ch.wide)tocW.hidden=true;else{tocW.hidden=false;toc.innerHTML=hs.map(x=>h("li","",h("a",x.tagName==="H3"?"toc--h3":"",esc(x.dataset.tocTitle||x.textContent.trim()),` href="#/${esc(rt.p)}#${esc(x.id)}" data-tid="${esc(x.id)}"`))).join("");const ls=$$("a",toc);ls.forEach(x=>on(x,K,e=>{e.preventDefault();go($(x.dataset.tid))}));if("IntersectionObserver"in window){obs=new IntersectionObserver(es=>{for(const z of es)if(z.isIntersecting){ls.forEach(x=>tg(x,"is-active",x.dataset.tid===z.target.id));break}},{rootMargin:"-76px 0px -70% 0px",threshold:0});hs.forEach(x=>obs.observe(x))}}
$$(".js-copy",main).forEach(b=>on(b,K,()=>{const p=b.closest(".code-block")?.querySelector("pre");if(p)copyTxt(p.textContent,b,L[1])}));
$$("[data-tabs]",main).forEach(w=>{const bs=$$("[role='tab']",w),ps=$$("[role='tabpanel']",w);bs.forEach(b=>on(b,K,()=>{const t=b.dataset.tab;bs.forEach(x=>sa(x,"aria-selected",x===b));ps.forEach(p=>{p.hidden=p.dataset.panel!==t})}))});
const cp=main.querySelector("[data-cp]");
if(cp){const sv=mem.cp[ch.id]||(mem.cp[ch.id]=M()),bs=$$("input",cp),ce=cp.querySelector("[data-cpc]"),de=cp.querySelector("[data-cpd]"),sc=()=>{const n=bs.filter(b=>b.checked).length;ce.textContent=`${n} / ${bs.length}`;de.hidden=n!==bs.length};bs.forEach(b=>{b.checked=!!sv[b.dataset.i];on(b,"change",()=>{sv[b.dataset.i]=b.checked;sc()})});sc()}
afterCl?.();if(rt.a){const t=$(rt.a);if(t){t.scrollIntoView();return}}scrollTo({top:0,behavior:"auto"});
}

const hl=(t,kw)=>{const s=String(t??"");if(!kw)return esc(s);const r=new RegExp(`(${kw.replace(/[.*+?^${}()|[\]\\]/g,"\\$&")})`,"ig");return s.split(r).map((p,i)=>i%2?`<mark class="search-hl">${esc(p)}</mark>`:esc(p)).join("")};
function initSearch(){
const bd=$("search-backdrop"),inp=$("search-input"),res=$("search-results"),S="search-item";let sel=0;
const score=(e,kw)=>{let s=e.tl===kw?120:e.tl.startsWith(kw)?90:e.tl.includes(kw)?70:0;if(e.k==="term"&&e.tl.includes(kw))s+=18;if(e.k==="sec"&&e.tl.includes(kw))s+=12;if(e.k==="faq"&&e.tl.includes(kw))s+=10;return s+(e.ml.includes(kw)?20:0)+(e.bl.includes(kw)?8:0)};
const draw=q=>{const kw=(q||"").trim().toLowerCase(),hits=kw?sIdx.map((e,i)=>({e,i,s:score(e,kw)})).filter(x=>x.s>0).sort((a,b)=>(b.s-a.s)||(a.i-b.i)).slice(0,14).map(x=>x.e):sIdx.filter(e=>e.k==="ch").slice(0,10);sel=0;if(!hits.length){res.innerHTML=dv("search-empty",esc(en?`No results for "${q}"`:`未找到 “${q}”`));return}res.innerHTML=hits.map((x,i)=>h("a",S+(i?"":" is-selected"),sp(S+"__top",sp(S+"__title",hl(x.t,kw))+sp(S+"__kind",esc(x.kind)))+sp(S+"__meta",hl(x.m,kw)),` href="${esc(x.h)}"`)).join("");$$("a",res).forEach(a=>on(a,K,close))};
const open=()=>{bd.hidden=false;inp.value="";draw("");setTimeout(()=>inp.focus(),10)},close=()=>{bd.hidden=true};
on($("btn-search"),K,open);on($("search-close"),K,close);on(bd,K,e=>{if(e.target===bd)close()});on(inp,"input",()=>draw(inp.value));
on(inp,"keydown",e=>{const it=$$("."+S,res);if(!it.length)return;if(e.key==="ArrowDown"||e.key==="ArrowUp"){e.preventDefault();sel=(sel+(e.key==="ArrowDown"?1:it.length-1))%it.length;it.forEach((x,i)=>tg(x,"is-selected",i===sel));it[sel].scrollIntoView({block:"nearest"})}else if(e.key==="Enter"){e.preventDefault();it[sel].click()}});
on(D,"keydown",e=>{if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==="k"){e.preventDefault();bd.hidden?open():close()}else if(e.key==="Escape"&&!bd.hidden)close()});
return async()=>{const es=[],add=(kind,k,t,m,b,hr)=>es.push({kind,k,t,m,tl:t.toLowerCase(),ml:m.toLowerCase(),bl:b.toLowerCase(),h:hr});for(const id of ord){const ch=chs[id];add(L[14],"ch",ch.title,ch.eyebrow||ch.lead||L[14],String(ch.keywords||""),`#/${id}`);if(ch.type==="checklist")ch.groups.forEach((g,gi)=>add(L[15],"sec",g.title,ch.title,g.items.map(x=>x.text).join(" "),`#/${id}#group-${gi}`));else if(ch.file)try{const tmp=D.createElement("div");tmp.innerHTML=md(await loadMd(ch.file));$$("h2[id], h3[id]",tmp).forEach(x=>add(L[15],"sec",x.textContent.trim(),ch.title,"",`#/${id}#${x.id}`));$$("details > summary",tmp).forEach(s=>add(L[16],"faq",s.textContent.trim(),ch.title,s.parentElement?.textContent||"",`#/${id}`))}catch(_){}}for(const[term,desc]of Object.entries(G.glossary||{}))add(L[17],"term",term,String(desc),"",`#/${ord[0]}`);sIdx=es};
}

(async()=>{
try{const r=await fetch("guide.json");if(!r.ok)throw new Error(r.status);G=await r.json()}catch(_){main.innerHTML="<p>Failed to load guide.json</p>";return}
en=G.lang==="en"||(!G.lang&&!/[\u4e00-\u9fff]/.test(String(G.title||"")))?1:0;L=en?EN:ZH;E.lang=en?"en":"zh-CN";if(G.title)D.title=G.title;
$("brand-mark").textContent=G.brand?.mark||"DG";$("brand-name").textContent=G.brand?.name||G.title||"Guide";
const bb=$("brand-badge");bb.textContent=G.brand?.badge||"";bb.hidden=!G.brand?.badge;
for(const g of G.nav)for(const it of g.items){chs[it.id]=it;ord.push(it.id)}
if(ord[0])$("brand-link").href="#/"+ord[0];
initLook();const indexSearch=initSearch();on(window,"hashchange",renderPage);await renderPage();await indexSearch();
})();
})();
