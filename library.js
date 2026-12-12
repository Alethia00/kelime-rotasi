'use strict';

(() => {
  const favKey = 'kelime-rotasi.library.favorites';
  const listsKey = 'kelime-rotasi.library.lists';
  const units = Study.unitNames;
  let root;
  let limit = 60;
  let query = '';
  let unit = '';
  let lesson = '';
  let tier = '';
  let view = 'all';
  let selected = new Set();
  let activeList = '';

  const read = (key, fallback) => {
    try { const value = JSON.parse(localStorage.getItem(scopedKey(key))); return value ?? fallback; }
    catch { return fallback; }
  };
  const write = (key, value) => { try { localStorage.setItem(scopedKey(key), JSON.stringify(value)); } catch {} };
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const favorites = () => new Set(read(favKey, []));
  const lists = () => read(listsKey, {});
  const availableLessons = () => [...new Set(VOCAB.filter(x => !unit || x.unit === Number(unit)).map(x => x.lesson))].sort();

  function play(item, button) {
    const audio = new Audio(`./audio/${state.accent.slice(-2)}/word/${encodeURIComponent(item.id)}.mp3`);
    button.classList.add('is-playing');
    const done = () => button.classList.remove('is-playing');
    audio.onended = done;
    audio.onerror = () => {
      const utterance = new SpeechSynthesisUtterance(item.word);
      utterance.lang = state.accent; utterance.onend = done; utterance.onerror = done;
      window.speechSynthesis?.speak(utterance);
      if (!window.speechSynthesis) done();
    };
    audio.play().catch(() => audio.onerror?.());
  }

  function visibleItems() {
    const fav = favorites(), allLists = lists();
    const listIds = activeList ? new Set(allLists[activeList] || []) : null;
    const needle = query.trim().toLocaleLowerCase('tr');
    return VOCAB.filter(item => {
      if (unit && item.unit !== Number(unit)) return false;
      if (lesson && item.lesson !== lesson) return false;
      if (tier && item.tier !== Number(tier)) return false;
      if (view === 'favorites' && !fav.has(item.id)) return false;
      if (listIds && !listIds.has(item.id)) return false;
      if (needle && ![item.word,item.tr,item.phrase,item.phraseTr,item.example].some(s => String(s || '').toLocaleLowerCase('tr').includes(needle))) return false;
      return true;
    });
  }

  function render() {
    if (!root) return;
    const fav = favorites(), listMap = lists(), items = visibleItems();
    const lessons = availableLessons();
    root.innerHTML = `<section class="library" aria-label="Kelime kütüphanesi">
      <header class="library-head"><div><p class="library-eyebrow">KELİME ARŞİVİ</p><h2>Kütüphane<span>.</span></h2><p class="library-sub">Ara, seç ve kendi çalışma listeni oluştur.</p></div>
        <button type="button" class="library-study" data-lib="study" ${selected.size ? '' : 'disabled'}>Seçilenleri çalış <span>→</span></button></header>
      <div class="library-toolbar"><label class="library-search"><span aria-hidden="true">⌕</span><input type="search" data-lib="search" placeholder="Kelime, anlam veya örnek ara…" value="${esc(query)}" aria-label="Kelime ara"></label>
        <select data-lib="unit" aria-label="Ünite"><option value="">Tüm üniteler</option>${units.map((name,i)=>`<option value="${i+1}" ${unit===String(i+1)?'selected':''}>Ünite ${i+1} · ${esc(name)}</option>`).join('')}</select>
        <select data-lib="lesson" aria-label="Ders"><option value="">Tüm dersler</option>${lessons.map(x=>`<option ${lesson===x?'selected':''}>${esc(x)}</option>`).join('')}</select>
        <select data-lib="tier" aria-label="Seviye"><option value="">Tüm seviyeler</option>${Study.tierNames.map((name,i)=>`<option value="${i+1}" ${tier===String(i+1)?'selected':''}>${i+1} · ${esc(name)}</option>`).join('')}</select></div>
      <div class="library-tabs"><button data-lib="view" data-view="all" aria-pressed="${view==='all'&&!activeList}">Tüm kelimeler</button><button data-lib="view" data-view="favorites" aria-pressed="${view==='favorites'}">♡ Favoriler <small>${fav.size}</small></button>
        <label class="library-list-label">Listeler <select data-lib="list"><option value="">Liste seç…</option>${Object.keys(listMap).map(name=>`<option ${activeList===name?'selected':''}>${esc(name)}</option>`).join('')}</select></label><button class="library-new-list" data-lib="new-list">＋ Yeni liste</button></div>
      <div class="library-bulk"><label><input type="checkbox" data-lib="select-page" ${items.length&&items.slice(0,limit).every(x=>selected.has(x.id))?'checked':''}> Bu sayfadaki tümü</label><span>${items.length.toLocaleString('tr')} kelime · ${selected.size} seçili</span>${activeList?`<button data-lib="add-list" ${selected.size?'':'disabled'}>Seçilenleri listeye ekle</button>`:''}</div>
      <div class="library-grid">${items.slice(0,limit).map(item=>`<article class="library-card"><div class="library-card-top"><label class="library-check"><input type="checkbox" data-lib="select" data-id="${esc(item.id)}" ${selected.has(item.id)?'checked':''} aria-label="${esc(item.word)} seç"></label><span>Ünite ${item.unit} · ${esc(item.lesson)}</span><button class="library-fav ${fav.has(item.id)?'active':''}" data-lib="favorite" data-id="${esc(item.id)}" aria-label="${fav.has(item.id)?'Favorilerden çıkar':'Favorilere ekle'}" aria-pressed="${fav.has(item.id)}">${fav.has(item.id)?'♥':'♡'}</button></div>
          <h3 lang="en">${esc(item.word)}</h3><p class="library-meaning">${esc(item.tr)}</p><button class="library-pronounce" data-lib="speak" data-id="${esc(item.id)}">◖ Dinle</button><div class="library-example"><span>${esc(item.phrase)}</span><small>${esc(item.phraseTr)}</small><span lang="en">${esc(item.example)}</span></div></article>`).join('')}${items.length>limit?`<button class="quiet" data-lib="more">Daha fazla göster →</button>`:''}${!items.length?'<div class="library-empty"><strong>Sonuç bulunamadı</strong><p>Aramayı veya filtreleri değiştir.</p></div>':''}</div>
      <footer class="library-foot">${VOCAB.length.toLocaleString('tr')} kelimelik arşiv <span>·</span> ${items.length>limit?limit+" kart gösteriliyor":`${items.length} kart gösteriliyor`}</footer>
    </section>`;
  }

  window.showLibrary = container => { root = container; limit=60; selected.clear(); query=''; unit=''; lesson=''; tier=''; view='all'; activeList=''; render(); };
  document.addEventListener('input', event => { if (event.target.matches('[data-lib="search"]')) { query=event.target.value; render(); const input=root?.querySelector('[data-lib="search"]'); input?.focus(); input?.setSelectionRange(query.length,query.length); } });
  document.addEventListener('change', event => {
    const el=event.target; if (!root?.contains(el) || !el.matches('[data-lib]')) return;
    if(el.matches('[data-lib="unit"]')) { unit=el.value; lesson=''; }
    else if(el.matches('[data-lib="lesson"]')) lesson=el.value;
    else if(el.matches('[data-lib="tier"]')) tier=el.value;
    else if(el.matches('[data-lib="list"]')) { activeList=el.value; view='all'; }
    else if(el.matches('[data-lib="select"]')) el.checked?selected.add(el.dataset.id):selected.delete(el.dataset.id);
    else if(el.matches('[data-lib="select-page"]')) visibleItems().slice(0,limit).forEach(item=>el.checked?selected.add(item.id):selected.delete(item.id));
    render();
  });
  document.addEventListener('click', event => {
    const button=event.target.closest('[data-lib]'); if(!button||!root?.contains(button)) return;
    const id=button.dataset.id, item=VOCAB.find(x=>x.id===id);
    switch(button.dataset.lib){
      case 'more': limit += 60; render(); break;
      case 'favorite': { const f=favorites(); f.has(id)?f.delete(id):f.add(id); write(favKey,[...f]); render(); break; }
      case 'speak': if(item) play(item,button); break;
      case 'view': view=button.dataset.view; activeList=''; render(); break;
      case 'new-list': { const name=prompt('Yeni listenin adı?')?.trim(); if(name){const all=lists(); if(Object.hasOwn(Object.prototype,name)) return; if(!Object.hasOwn(all,name)) all[name]=[...selected]; write(listsKey,all); activeList=name; view='all'; render();} break; }
      case 'add-list': if(activeList){const all=lists(), ids=new Set(all[activeList]||[]); selected.forEach(x=>ids.add(x)); all[activeList]=[...ids]; write(listsKey,all); render();} break;
      case 'study': { const cards=VOCAB.filter(x=>selected.has(x.id)); if(cards.length) window.studyList(cards); break; }
    }
  });
})();
