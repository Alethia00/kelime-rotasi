(() => {
  const number = value => Number.isFinite(Number(value)) ? new Intl.NumberFormat('tr-TR').format(Number(value)) : '0';
  const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
  const validDays = value => Array.isArray(value) ? value.slice(-7) : [];
  const modes = [
    ['flash', 'Kelime kartları', '▤'], ['writing', 'Boşluk doldurma', '✎'], ['quiz', 'Mini quiz', '◉'],
    ['match', 'Eşleştirme', '⊞'], ['exam', 'Sınav', '◎'], ['listen', 'Dinleme', '♫'],
    ['homework', 'Ödev', '▣'], ['duel', 'Düello', '↗']
  ];

  window.showFounder = function showFounder(container, model = {}) {
    if (!container) return;
    const days = validDays(model.days);
    const totals = model.totals || {};
    const maxDaily = Math.max(1, ...days.flatMap(day => [Number(day.active) || 0, Number(day.questions) || 0]));
    const totalMode = key => days.reduce((sum, day) => sum + (Number(day.modes?.[key]) || 0), 0);
    const dateLabel = value => {
      const date = new Date(`${value}T12:00:00`);
      return Number.isNaN(date.getTime()) ? '—' : new Intl.DateTimeFormat('tr-TR', { weekday: 'short' }).format(date).replace('.', '');
    };
    const dateLong = value => {
      const date = new Date(`${value}T12:00:00`);
      return Number.isNaN(date.getTime()) ? '' : new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'long' }).format(date);
    };
    const today = days.at(-1);
    const correctRate = Number(totals.questions) > 0 ? Math.round((Number(totals.correct) || 0) / Number(totals.questions) * 100) : null;
    const names = Array.isArray(model.activeNames) ? model.activeNames.filter(Boolean) : [];
    const chart = days.length ? days.map(day => {
      const active = Math.max(0, Number(day.active) || 0);
      const questions = Math.max(0, Number(day.questions) || 0);
      const activeHeight = Math.max(active ? 5 : 0, active / maxDaily * 100);
      const questionHeight = Math.max(questions ? 5 : 0, questions / maxDaily * 100);
      return `<div class="fd-chart-day" aria-label="${esc(dateLong(day.date))}: ${number(active)} aktif öğrenci, ${number(questions)} soru" title="${esc(dateLong(day.date))}: ${number(active)} aktif öğrenci · ${number(questions)} soru">
        <div class="fd-chart-bars"><i class="fd-bar fd-bar-active" style="--bar-height:${activeHeight}%"></i><i class="fd-bar fd-bar-questions" style="--bar-height:${questionHeight}%"></i></div>
        <span>${esc(dateLabel(day.date))}</span><small>${number(active)} · ${number(questions)}</small>
      </div>`;
    }).join('') : '<p class="fd-empty">Bu hafta için henüz günlük veri yok.</p>';
    const modeRows = modes.map(([key, label, icon]) => {
      const count = totalMode(key);
      const max = Math.max(1, ...modes.map(([name]) => totalMode(name)));
      return `<li><span class="fd-mode-icon" aria-hidden="true">${icon}</span><span class="fd-mode-name">${label}</span><span class="fd-mode-track" aria-hidden="true"><i style="--mode-width:${count / max * 100}%"></i></span><b>${number(count)}</b></li>`;
    }).join('');
    const liveNames = names.length
      ? `<ul class="fd-live-names">${names.slice(0, 6).map(name => `<li>${esc(name)}</li>`).join('')}</ul>${names.length > 6 ? `<small class="fd-more-names">+${number(names.length - 6)} kişi</small>` : ''}`
      : '<p class="fd-muted fd-name-empty">Şu an gönüllü isim paylaşımı yok.</p>';
    const status = model.loading
      ? '<div class="fd-state" role="status"><span class="fd-spinner" aria-hidden="true"></span><span>Canlı veriler yükleniyor…</span></div>'
      : model.error
        ? `<div class="fd-state fd-state-error" role="alert"><span aria-hidden="true">!</span><span>${esc(model.error)}</span></div>`
        : '';
    const disabled = model.loading || Boolean(model.error);

    container.innerHTML = `<section class="fd-dashboard" aria-labelledby="fd-title" aria-busy="${disabled ? 'true' : 'false'}">
      <header class="fd-header">
        <div><div class="fd-kicker"><span class="fd-kicker-dot" aria-hidden="true"></span> KELİME ROTASI <span class="fd-kicker-sep">/</span> KURUCU GÖRÜNÜMÜ</div>
          <h1 id="fd-title">Öğrenme, <em>canlı.</em></h1><p class="fd-lede">Topluluğun nabzı ve çalışma alışkanlıkları tek bakışta.</p>
        </div><div class="fd-header-date"><span class="fd-live-pip" aria-hidden="true"></span><span>${today ? esc(dateLong(today.date)) : 'Son 7 gün'}</span><small>Güncel görünüm</small></div>
      </header>
      ${status}
      <div class="fd-overview" aria-label="Topluluk özeti">
        <article class="fd-overview-card fd-members-card"><div class="fd-card-top"><span>TOPLULUK</span><span class="fd-card-glyph" aria-hidden="true">↗</span></div><strong>${disabled ? '—' : number(model.registered)}</strong><p>Kayıtlı profil</p><small>Güncellemeden beri giriş yapan hesaplar</small></article>
        <article class="fd-overview-card fd-online-card"><div class="fd-card-top"><span>ŞU AN</span><span class="fd-online-status"><i aria-hidden="true"></i> CANLI</span></div><strong>${disabled ? '—' : number(model.online)}</strong><p>Çevrimiçi öğrenci</p><small>Bağlantısı açık, oturum açmış kullanıcı</small>${!disabled ? `<div class="fd-live-peek">${names.slice(0, 4).map((_, index) => `<i aria-hidden="true" style="--avatar-index:${index}"></i>`).join('')}<span>${names.length ? 'Gönüllü isimler aşağıda' : 'Takma ad paylaşılmadı'}</span></div>` : ''}</article>
        <article class="fd-overview-card fd-week-card"><div class="fd-card-top"><span>SON 7 GÜN</span><span class="fd-card-glyph" aria-hidden="true">◷</span></div><strong>${disabled ? '—' : number(model.weeklyActive)}</strong><p>Haftalık aktif öğrenci</p><small>Son 7 günde etkinlik gösteren hesaplar</small></article>
      </div>

      <div class="fd-main-grid">
        <section class="fd-panel fd-activity" aria-labelledby="fd-activity-title">
          <div class="fd-panel-heading"><div><span class="fd-section-label">RİTİM</span><h2 id="fd-activity-title">Haftalık hareket</h2></div><span class="fd-period">SON 7 GÜN</span></div>
          <div class="fd-chart-legend"><span><i class="fd-legend-active"></i> Aktif öğrenci</span><span><i class="fd-legend-question"></i> Soru</span></div>
          <div class="fd-chart" role="img" aria-label="Son 7 gündeki günlük aktif öğrenci ve soru sayıları">${disabled ? '<p class="fd-empty">Veri bekleniyor.</p>' : chart}</div>
          <footer class="fd-chart-foot"><span>${days.length ? `${esc(dateLong(days[0].date))} — ${esc(dateLong(days.at(-1).date))}` : 'Henüz ölçüm yok'}</span><span><b>${disabled ? '—' : number(model.players)}</b> toplam oyuncu</span></footer>
        </section>
        <section class="fd-panel fd-momentum" aria-labelledby="fd-momentum-title">
          <div class="fd-panel-heading"><div><span class="fd-section-label">ÖĞRENME</span><h2 id="fd-momentum-title">Biriken emek</h2></div><span class="fd-spark" aria-hidden="true">✳</span></div>
          <p class="fd-panel-intro">Takip başladığından beri</p>
          <div class="fd-momentum-metrics">
            <div><span class="fd-metric-icon fd-icon-violet" aria-hidden="true">✎</span><strong>${disabled ? '—' : number(totals.questions)}</strong><small>Yanıtlanan soru</small></div>
            <div><span class="fd-metric-icon fd-icon-mint" aria-hidden="true">✓</span><strong>${disabled ? '—' : (correctRate === null ? '—' : `%${number(correctRate)}`)}</strong><small>Doğru yanıt oranı</small></div>
            <div><span class="fd-metric-icon fd-icon-amber" aria-hidden="true">▤</span><strong>${disabled ? '—' : number(totals.words)}</strong><small>Kart değerlendirmesi</small></div>
            <div><span class="fd-metric-icon fd-icon-rose" aria-hidden="true">↗</span><strong>${disabled ? '—' : number(totals.duels)}</strong><small>Tamamlanan düello</small></div>
          </div>
          <p class="fd-footnote">Kart sayısı, öğrencilerin yaptığı kart değerlendirmelerini gösterir.</p>
        </section>
        <section class="fd-panel fd-modes" aria-labelledby="fd-modes-title">
          <div class="fd-panel-heading"><div><span class="fd-section-label">KEŞİF</span><h2 id="fd-modes-title">Çalışma tercihleri</h2></div><span class="fd-panel-note">7 GÜNLÜK</span></div>
          <ul class="fd-mode-list">${disabled ? '<li class="fd-empty">Veri bekleniyor.</li>' : modeRows}</ul>
        </section>
        <section class="fd-panel fd-presence" aria-labelledby="fd-presence-title">
          <div class="fd-panel-heading"><div><span class="fd-section-label">TOPLULUK</span><h2 id="fd-presence-title">Şu an burada</h2></div><span class="fd-presence-count"><i aria-hidden="true"></i>${disabled ? '—' : number(model.online)} çevrimiçi</span></div>
          <p class="fd-presence-copy">Oturumu açık öğrenciler. İsimler yalnızca gönüllü paylaşımda görünür.</p>
          ${disabled ? '<p class="fd-muted">Canlı durum bekleniyor.</p>' : liveNames}
          <div class="fd-presence-bottom"><span class="fd-avatar-stack" aria-hidden="true"><i>✦</i><i>↗</i><i>◉</i></span><span>Her çalışma küçük bir iz bırakır.</span></div>
        </section>
      </div>
      <p class="fd-disclaimer"><span aria-hidden="true">ⓘ</span> Sayılar bu güncellemeden itibaren giriş yapan hesapları kapsar. Misafirler sayılmaz. Birden fazla sekme açan kişi bir kez sayılır.</p>
    </section>`;
  };
})();
