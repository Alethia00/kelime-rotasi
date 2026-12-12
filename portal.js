'use strict';
(() => {
 const root = $('portal'), study = $('study'), tabs = $('tabs');
 const icons = {
 social:'M15 20v-2a6 6 0 0 0-12 0v2 M13 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0 M16 4a4 4 0 0 1 0 7 M17 14q5 1 5 6',
 home:'M3 10 12 3l9 7v11h-6v-7H9v7H3Z',
 route:'M7 18h9a4 4 0 0 0 0-8H9a3 3 0 0 1 0-6h7 M20 4a2 2 0 1 1-4 0 2 2 0 1 1 4 0 M7 18a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
 library:'M3 4h4v16H3z M10 4v16 M14 5l4-1 4 15-4 1z',
 stats:'M4 20v-7h4v7z M10 20V4h4v16z M16 20V9h4v11z',
 flash:'M3 8h16v13H3z M6 4h16v13 M8 14h6',
 writing:'m4 16 13-13 4 4-13 13-5 1z M14 6l4 4 M13 21h8',
 listen:'M3 16v-5a9 9 0 0 1 18 0v5 M3 13h4v7H5a2 2 0 0 1-2-2z M21 13h-4v7h2a2 2 0 0 0 2-2z',
 match:'M3 3h7v7H3z M14 14h7v7h-7z M3 14h7v7H3z M17 3v7 M14 6.5h7',
 quiz:'M14 2 4 14h7l-1 8 10-12h-7z',
 exam:'M8 5H4v16h16V5h-4 M8 3h8v4H8z M8 14l3 3 5-6',
 arrow:'M4 12h16m-6-6 6 6-6 6'
 };
 const icon = key => `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${icons[key]}"/></svg>`;
 const nav = {home:'Ana sayfa',route:'Rotam',library:'Kütüphane',stats:'İlerlemem',social:'Sınıfım'};
 const modes = {flash:['Kartlar','Çevir ve hatırla'],writing:['Yazma','Boşluğu doldur'],listen:['Dinleme','Duyduğunu bul'],match:['Eşleştir','Çiftleri yakala'],quiz:['Mini quiz','Kendini dene'],exam:['Sınav','Süreni seç']};
 tabs.innerHTML = Object.entries(nav).map(([key,label])=>`<button data-page="${key}">${icon(key)}${label}</button>`).join('');
 document.querySelectorAll('.modes button').forEach(btn=>btn.innerHTML=icon(btn.dataset.mode)+modes[btn.dataset.mode][0]);
 const palettes = {light:['Orman','#32614e'],dark:['Gece ormanı','#162d26'],midnight:['Gece mavisi','#8874db'],amoled:['AMOLED','#000'],mocha:['Mocha','#996446']};
 const dialog = $('themes');
 function paintThemes(){
  dialog.querySelector('div').innerHTML=Object.entries(palettes).map(([key,[label,color]])=>`<button data-color="${key}" aria-pressed="${state.theme===key}"><i style="background:${color}"></i>${label}${state.theme===key?' ✓':''}</button>`).join('');
 }
 paintThemes();
 dialog.onclick=e=>{
  const key=e.target.closest('[data-color]')?.dataset.color;
  if(!key)return;
  state.theme=key; applyPreferences(); savePreferences(); paintThemes(); dialog.close();
 };
 const resumeKey='rota.daily.v1';
 const byId=new Map(data.map(item=>[item.id,item]));
 function resume(){
  const r=read(resumeKey);
  return r.day===scoreDay() && Array.isArray(r.ids) && r.ids.every(id=>byId.has(id)) && r.index<r.ids.length ? r:null;
 }
 function isDaily(){return daily && !listScope && state.mode==='flash' && state.units.size===8 && !state.lesson && !state.tier && !state.reviewOnly;}
 window.rememberRound=()=>{
  if(!isDaily())return;
  const {deck,index,ratings}=state.flash;
  save(resumeKey,{day:scoreDay(),ids:deck.map(item=>item.id),index,ratings:[...ratings]});
 };
 function home(){
  const r=resume(), count=window.todayCount(), goal=10;
  const due=data.filter(x=>progress[x.id]?.due<=Date.now()).length;
  root.innerHTML=`<section class="journey">
   <div class="hero-copy"><b>GÜNLÜK ROTA</b>
   <h1>${r?'Kaldığın yerden':count>=goal?'Hedef tamam!':'Bugünün rotası'}</h1>
   <p>${r?`Turunda ${r.ids.length-r.index} kart kaldı.`:due?`${due} kelimenin tekrar zamanı geldi.`:count>=goal?'Bir tur daha çalışabilirsin.':'10 kartla kısa bir tur yap.'}</p>
   <div class="goal"><progress max="10" value="${Math.min(count,goal)}"></progress>${count} / 10 kelime</div>
   <button data-start="daily">${r?'Devam et':count?'Yeni tura başla':'Tura başla'} ${icon('arrow')}</button></div>
   <img src="./assets/valley.svg" alt=""></section>
   <div class="section-head"><h2>Çalışma modları</h2><button data-page="route">Ünite seç ${icon('arrow')}</button></div>
   <div class="tiles">${Object.entries(modes).map(([key,[title,sub]])=>`<button data-start="${key}"><i>${icon(key)}</i><span>${title}<small>${sub}</small></span>${icon('arrow')}</button>`).join('')}</div>`;
 }
 function route(){
  root.innerHTML='<h1>Rotam</h1><p>Bir ünite seçerek çalışmaya başla.</p><div class="stops">'+allUnits.map(n=>{
   const items=data.filter(x=>lessonsFor(x).some(l=>Number(l[0])===n));
   const known=items.filter(x=>progress[x.id]?.status==='known').length;
   return `<button data-unit-start="${n}"><b>${known===items.length?'✓':n}</b><span>${unitNames[n-1]}<progress value="${known}" max="${items.length}"></progress></span><small>${known} / ${items.length}</small>${icon('arrow')}</button>`;
  }).join('')+'</div>';
 }
 function page(key){
  stopVoice(); window.stopPractice(); clearInterval(matchTimer); clearTimeout(matchFeedback);
  root.hidden=key==='study'; study.hidden=!root.hidden;
  window.closeCommunity?.();
  root.replaceChildren();
  if(key==='privacy'||key==='founder'){
   const section=document.createElement('div');
   root.append(section);
   if(key==='privacy')window.openPrivacy(section);
   else window.openFounder(section);
  }
  if(key==='social'){
   const view=document.createElement('div');
   root.append(view);
   window.openCommunity?.(view);
  }
  tabs.querySelectorAll('button').forEach(b=>b.setAttribute('aria-current',b.dataset.page===key?'page':'false'));
  if(key==='home')home();
  if(key==='route')route();
  if(key==='library')window.showLibrary(root);
  if(key==='stats')window.showStats(root);
  window.scrollTo(0,0);
 }
 function start(mode,unit,items){
  page('study');
  listScope=items||null;
  daily=!items;
  state.units=new Set(unit?[unit]:allUnits);
  state.lesson='';state.tier=0;state.reviewOnly=false;
  $('review-only').checked=false;$('tier').value='';
  state.mode=mode==='daily'?'flash':mode;
  document.querySelectorAll('.modes button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.mode===state.mode)));
  renderFilters();resetSession();
  const r=mode==='daily'&&resume();
  if(r){
   beginRound(r.ids.map(id=>byId.get(id)));
   state.flash.index=r.index;state.flash.ratings=new Map(r.ratings);renderFlash();
  }
 }
 window.studyList=items=>start('flash',null,items);
 function navigate(e){
  const b=e.target.closest('button');if(!b)return;
  if(b.dataset.page)page(b.dataset.page);
  if(b.dataset.start)start(b.dataset.start);
  if(b.dataset.unitStart)start('flash',Number(b.dataset.unitStart));
 }
 window.goToPage=page;
 $('privacy-link').onclick=()=>page('privacy');
 tabs.onclick=navigate;root.addEventListener('click',navigate);
 window.refreshHome=()=>{if(root.querySelector('.journey'))home()};
 page('home');
})();
