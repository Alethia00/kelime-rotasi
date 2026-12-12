'use strict';

(() => {
  const root = () => document.getElementById('activity');
  const shuffle = (list) => {
    const out = [...list];
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  };
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const norm = (v) => String(v ?? '').normalize('NFKC').toLowerCase().replace(/[’‘]/g,"'").replace(/[‐‑–—]/g,'-').replace(/[.!?,]+$/,'').trim().replace(/\s+/g,' ');
  let session = null;
  let timer = null;
  let audio = null;
  let utterance = null;
  function stopPractice() {
    clearTimeout(timer); clearInterval(timer); timer = null;
    if (audio) { audio.pause(); audio = null; }
    window.speechSynthesis?.cancel();
    utterance = null;
    const host = root();
    if (host) { host.onclick = null; host.onsubmit = null; }
    session = null;
  }
  function speak(item, done) {
    if (audio) audio.pause();
    const country = document.getElementById('accent')?.value?.slice(-2) || 'GB';
    const clip = audio = new Audio(`./audio/${country}/word/${encodeURIComponent(item.id)}.mp3`);
    audio.onended = () => { audio = null; done?.(); };
    audio.onerror = () => {
      if (audio !== clip) return;
      audio = null;
      if (!window.speechSynthesis) { done?.(); return; }
      utterance = new SpeechSynthesisUtterance(item.word);
      utterance.lang = document.getElementById('accent')?.value || 'en-GB';
      utterance.onend = () => { utterance = null; done?.(); };
      utterance.onerror = () => { utterance = null; done?.(); };
      window.speechSynthesis.speak(utterance);
    };
    clip.play().catch(() => clip.onerror?.());
  }
  function speakTurkish(item, done) {
    if (!window.speechSynthesis) { done?.(); return; }
    utterance = new SpeechSynthesisUtterance(item.tr);
    utterance.lang = 'tr-TR';
    utterance.onend = () => { utterance = null; done?.(); };
    utterance.onerror = () => { utterance = null; done?.(); };
    window.speechSynthesis.speak(utterance);
  }
  function setup(mode, items) {
    const host = root();
    host.onsubmit = null;
    host.innerHTML = mode === 'listen' ? `<section class="panel practice-setup"><h2>Dinleme çalışması</h2><p>Çalışma biçimini seç.</p><div class="practice-choices"><button class="primary" data-kind="choice">Dinle ve seç</button><button class="quiet" data-kind="dictation">Dinle ve yaz</button><button class="quiet" data-kind="hands">Eller serbest</button></div></section>` :
      `<section class="panel practice-setup"><h2>Sınav</h2><p>Kelime sayısını seç. Süre sınırı isteğe bağlıdır.</p><div class="practice-options"><label>Soru sayısı<select id="exam-count">${[...new Set([10,20,50,100].map(n=>Math.min(n,items.length)))].map(n=>'<option>'+n+'</option>').join('')}</select></label><label class="practice-check"><input id="exam-timed" type="checkbox"> Süre sınırı (soru başına 15 sn)</label></div><button class="primary" data-kind="exam-start">Sınava başla</button></section>`;
    host.onclick = (event) => {
      const button = event.target.closest('[data-kind]');
      if (!button) return;
      if (mode === 'listen' && button.dataset.kind === 'hands') {
        session = { mode, kind:'hands', deck: shuffle(items), index:0, results:[], items };
        render();
      } else if (mode === 'listen') {
        session = { mode, kind:button.dataset.kind, deck:shuffle(items).slice(0,10), index:0, results:[], items };
        render();
      } else {
        const count = Number(document.getElementById('exam-count').value);
        const deck = shuffle(items).slice(0, count);
        session = { mode, kind:'exam', deck, index:0, results:[], items, timed:document.getElementById('exam-timed').checked, seconds:15 };
        render();
      }
    };
  }
  function optionsFor(item) {
    return Study.quizQuestion(item, session.items, VOCAB, 'tr').options;
  }
  function render() {
    clearInterval(timer); timer = null;
    const s=session, host=root(), item=s.deck[s.index];
    if (!item) return finish();
    const total=s.deck.length;
    if (s.kind==='hands') {
      host.innerHTML=`<section class="panel practice-panel"><div class="panel-head"><span>${s.index+1} / ${total}</span><button class="quiet" data-act="stop">Bitir</button></div><div class="practice-word"><span>Dinle ve hatırla</span><h2>${esc(item.word)}</h2><p>${esc(item.tr)}</p></div><div class="practice-actions"><button class="quiet" data-act="replay">♫ Yeniden dinle</button></div></section>`;
      const advance = () => {
        if (session !== s || s.deck[s.index] !== item) return;
        clearTimeout(timer);
        timer = setTimeout(() => { if (session === s) { s.index += 1; render(); } }, 900);
      };
      speak(item, () => speakTurkish(item, advance));
      // A fallback keeps the sequence moving if the browser reports neither audio nor speech completion.
      timer = setTimeout(() => { if (session === s && s.index < s.deck.length) { window.speechSynthesis?.cancel(); s.index += 1; render(); } }, 14000);
      host.onclick = (e) => {
        const b=e.target.closest('[data-act]'); if(!b)return;
        if(b.dataset.act==='stop') finish();
        if(b.dataset.act==='replay') { clearTimeout(timer); timer=null; window.speechSynthesis?.cancel(); speak(item, () => speakTurkish(item, advance)); timer=setTimeout(()=>{if(session===s){window.speechSynthesis?.cancel();s.index++;render();}},14000); }
      };
      return;
    }
    const exam=s.kind==='exam', writing=s.kind==='dictation';
    const prompt=exam ? `<h2>Bu kelimenin Türkçe karşılığı nedir?</h2><p class="practice-word">${esc(item.word)}</p>` : writing ? `<h2>Dinlediğin İngilizce kelimeyi yaz.</h2><button class="quiet practice-replay" data-act="replay">♫ Kelimeyi dinle</button>` : `<h2>Dinlediğin kelimenin Türkçe karşılığı nedir?</h2><button class="quiet practice-replay" data-act="replay">♫ Kelimeyi dinle</button>`;
    const answer = writing ? `<form data-form="answer"><label class="sr-only" for="practice-answer">İngilizce kelime</label><input class="answer-field" id="practice-answer" autocomplete="off" placeholder="İngilizce kelimeyi yaz" required><div class="exercise-actions"><button class="primary">Kontrol et</button></div></form>` : `<div class="practice-options-list">${optionsFor(item).map(o=>`<button class="quiz-option" data-answer="${esc(o.id)}">${esc(o.tr)}</button>`).join('')}</div>`;
    host.innerHTML=`<section class="panel practice-panel"><div class="panel-head"><div class="meter"><progress value="${s.index+1}" max="${total}"></progress><span>${s.index+1} / ${total}</span></div><span id="practice-clock"></span></div><div class="prompt">${prompt}</div><div id="practice-feedback" aria-live="polite"></div>${answer}</section>`;
    host.onclick=(e)=>{const b=e.target.closest('[data-act],[data-answer]');if(!b)return;if(b.dataset.act==='stop'){finish();return;}if(b.dataset.act==='replay'){speak(item);return;}if(b.dataset.answer) answerResult(b.dataset.answer===item.id);};
    host.onsubmit=(e)=>{if(e.target.matches('[data-form="answer"]')){e.preventDefault();answerResult(norm(e.target.querySelector('input').value)===norm(item.word));}};
    if (!exam) speak(item);
    if(exam&&s.timed){s.seconds=15;const clock=host.querySelector('#practice-clock');clock.textContent=`00:${String(s.seconds).padStart(2,'0')}`;timer=setInterval(()=>{s.seconds--;if(!clock.isConnected){clearInterval(timer);return;}clock.textContent=`00:${String(Math.max(0,s.seconds)).padStart(2,'0')}`;if(s.seconds<=0)answerResult(false);},1000);}
  }
  function answerResult(correct) {
    const s=session; if(!s || s.locked) return; s.locked=true; clearInterval(timer);timer=null;
    const item=s.deck[s.index]; s.results.push({item,correct}); window.recordMetric?.(s.mode === 'exam' ? 'exam' : 'listen', correct); window.mark?.(item,correct);
    root().querySelectorAll('button,input').forEach(control => { control.disabled = true; });
    const feedback=root().querySelector('#practice-feedback');
    if(feedback){feedback.className=`writing-feedback ${correct?'success':'error'}`;feedback.innerHTML=`<strong>${correct?'Doğru!':'Yanlış.'}</strong> ${correct?'':`Doğru cevap: ${esc(item.tr)} · ${esc(item.word)}`}<div class="exercise-actions"><button class="primary" data-act="advance">${s.index+1===s.deck.length?'Sonucu gör':'Devam et'}</button></div>`;}
    root().onclick=(e)=>{if(e.target.closest('[data-act="advance"]')){s.index++;s.locked=false;render();}};
  }
  function finish() {
    clearInterval(timer);timer=null;
    if (audio) { audio.pause(); audio = null; }
    window.speechSynthesis?.cancel(); utterance = null;
    const s=session; if(!s)return; session=null;
    if(s.kind==='hands') { root().innerHTML=`<section class="panel empty"><h2>Dinleme tamamlandı</h2><p>${Math.min(s.index+1,s.deck.length)} kelime dinledin.</p><button class="primary" data-act="again">Yeniden başla</button></section>`; root().onclick=()=>setup('listen',s.items); return; }
    const wrong=s.results.filter(x=>!x.correct);
    const correct=s.results.length-wrong.length, score=s.results.length ? Math.round(correct/s.results.length*100) : 0;
    root().innerHTML=`<section class="panel empty practice-results"><h2>${s.mode==='exam'?'Sınav tamamlandı':'Dinleme tamamlandı'}</h2><p><strong class="score">${score} / 100</strong> puan · ${correct} / ${s.results.length} doğru</p><p>${wrong.length} yanlış</p>${wrong.length?`<details class="quiz-mistakes"><summary>Yanlış cevapları gör</summary><ul>${wrong.map(x=>`<li><strong>${esc(x.item.word)}</strong> — ${esc(x.item.tr)}</li>`).join('')}</ul></details>`:''}<button class="primary" data-act="again">Yeni oturum</button></section>`;
    root().onclick=e=>{ if(e.target.closest('[data-act=again]')) setup(s.mode,s.items); };
  }
  window.startPractice=(mode,items)=>{stopPractice();const usable=Array.isArray(items)?items.filter(x=>x?.id&&x?.word&&x?.tr):[];if(!usable.length){root().innerHTML='<section class="panel empty"><h2>Kelime bulunamadı</h2><p>Çalışma kapsamını değiştir ve yeniden dene.</p></section>';return;}setup(mode,usable);};
  window.stopPractice=stopPractice;
})();
