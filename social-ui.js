(() => {
  const esc = (value) =>
    String(value ?? '').replace(
      /[&<>"']/g,
      (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
    );
  const initials = (name) =>
    String(name || '?')
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((x) => x[0] || '')
      .join('')
      .toLocaleUpperCase('tr') || '?';
  const number = (value) => Number(value || 0).toLocaleString('tr-TR');

  window.renderSocial = function renderSocial(container, model = {}, action = () => {}) {
    window.capturePanels?.(container);
    const drafts = [...container.querySelectorAll('[data-social-form] input[data-edited]')].map((input) => ({
      name: input.name,
      value: input.value,
      checked: input.checked,
      form: input.form.dataset.socialForm,
    }));
    const m = {
      loggedIn: false,
      sync: 'idle',
      nick: '',
      league: false,
      leaders: [],
      rooms: [],
      error: '',
      busy: false,
      ...model,
    };
    const syncLabels = {
      synced: 'Güncel',
      syncing: 'Eşitleniyor',
      offline: 'Çevrim dışı',
      error: 'Eşitlenemedi',
      idle: 'Hazır',
    };
    const syncLabel = syncLabels[m.sync] || String(m.sync || 'Hazır');
    const syncClass =
      m.sync === 'synced' ? 'is-ok' : m.sync === 'offline' || m.sync === 'error' ? 'is-warn' : '';

    const account = m.loggedIn
      ? `
      <section class="social-card social-account" aria-labelledby="social-account-title">
        <div class="social-card-head"><div><span class="social-eyebrow">HESABIN</span><h2 id="social-account-title">${m.canCreate ? 'Yönetici profili' : 'Profilim'}</h2></div><span class="social-sync ${syncClass}" aria-live="polite"><i aria-hidden="true"></i>${esc(syncLabel)}</span></div>
        <p class="social-muted">Kart ilerlemen ve puanların otomatik eşitlenir. En güncel kayıtları hemen almak ve bu cihazdaki değişiklikleri kaydetmek için “İlerlemeyi eşitle” düğmesini kullan.</p>
        <form class="social-form social-profile" data-social-form="profile">
          <label>Takma ad<input name="nick" maxlength="24" value="${esc(m.nick)}" autocomplete="nickname" required></label>
          <label class="social-check"><input type="checkbox" name="league" ${m.league ? 'checked' : ''}><span><strong>Haftalık ilk 20’ye katıl</strong><small>Katılım isteğe bağlı. Sıralamada yalnızca takma adın ve puanın görünür.</small></span></label>
          <div class="social-actions">
          ${m.canCreate ? '<button class="social-button" type="button" data-page="founder">Kurucu paneli</button>' : ''}
          <button class="social-button social-button-quiet" type="button" data-page="privacy">Verilerim ve gizlilik</button><button class="social-button" type="submit" ${m.busy ? 'disabled' : ''}>${m.busy ? 'İşleniyor…' : 'Profili kaydet'}</button><button class="social-button social-button-quiet" type="button" data-social-action="refresh" ${m.busy ? 'disabled' : ''}>İlerlemeyi eşitle</button><button class="social-link" type="button" data-social-action="logout">Çıkış yap</button></div>
          ${m.notice ? `<p class="social-success" role="status">✓ ${esc(m.notice)}</p>` : ''}
        </form>
      </section>`
      : `
      <section class="social-card social-account" aria-labelledby="social-account-title">
        <div class="social-card-head"><div><span class="social-eyebrow">KİŞİSEL ALANIN</span><h2 id="social-account-title">Rotanı yanında taşı</h2></div><span class="social-sync"><i aria-hidden="true"></i>Hesap bağlı değil</span></div>
        <p class="social-muted">Google ile giriş yap. Kelime ilerlemen ve puanların hesabına kaydedilir. Mevcut hesaplarda kayıtlı takma ad ve lig tercihi korunur.</p>
        <form class="social-form" data-social-form="login">
          <label>Takma ad (isteğe bağlı)<input name="nick" maxlength="24" placeholder="Örn. MaviMartı" autocomplete="nickname"></label>
          <label class="social-check"><input type="checkbox" name="league"><span><strong>Haftalık ilk 20’ye katıl</strong><small>İsteğe bağlı. Sıralamada yalnızca takma adın ve puanın görünür.</small></span></label>
          <label class="social-check"><input name="importGuest" type="checkbox"><span>Bu tarayıcıdaki misafir kart ilerlemesini hesabıma ekle</span></label>
          <p class="social-muted">Giriş yaptığında kullanım istatistiklerin ve çevrim içi durumun kaydedilir. <button class="social-link" type="button" data-page="privacy">Gizlilik ve veri kullanımı</button></p>
          <button class="social-button" type="submit" ${m.busy ? 'disabled' : ''}>Google ile giriş yap <span aria-hidden="true">→</span></button>
        </form>
      </section>`;

    const leaderboard = m.league
      ? `
      <section class="social-card" aria-labelledby="social-leaders-title">
        <div class="social-card-head"><div><span class="social-eyebrow">HAFTALIK</span><h2 id="social-leaders-title">İlk 20</h2></div><span class="social-pill">${m.leaders.length} oyuncu</span></div>
        ${
          m.leaders.length
            ? `<ol class="social-leaders">${m.leaders
                .slice(0, 20)
                .map(
                  (person, i) =>
                    `<li class="${person.me ? 'is-you' : ''}"><span class="social-rank">${i + 1}</span><span class="social-avatar" aria-hidden="true">${esc(initials(person.nick))}</span><strong>${esc(person.nick)}${person.me ? '<small>Sen</small>' : ''}</strong><span class="social-score">${number(person.score)} <small>puan</small></span></li>`,
                )
                .join('')}</ol>`
            : '<p class="social-empty">Haftalık sıralama henüz oluşmadı. Katıldığında burada görüneceksin.</p>'
        }
        <p class="social-note">Pazartesi yeni hafta başlar. Mini quiz ve ipucusuz yazma puanların sayılır.</p>
      </section>`
      : '';

    const rooms = m.rooms
      .map((room) => {
        const members = Array.isArray(room.members)
          ? [...room.members].sort((a, b) => Number(b.score || 0) - Number(a.score || 0))
          : [];
        const challenge = room.challenge;
        const contest = challenge
          ? challenge.played
            ? `<div class="social-results"><div class="social-subhead"><strong>Son düello</strong><span>${challenge.results?.length || 0} sonuç</span></div>${(
                challenge.results || []
              )
                .slice(0, 5)
                .map(
                  (result, i) =>
                    `<div class="social-result"><span class="social-rank">${i + 1}</span><strong>${esc(result.nick)}</strong><span>${number(result.score)} puan</span><small>${number(result.seconds)} sn</small></div>`,
                )
                .join('')}</div>`
            : `<div class="social-challenge social-challenge-ready"><span class="social-challenge-icon" aria-hidden="true">10</span><div><strong>10 soruluk düello hazır</strong><small>Önce doğru sayısı, eşitlikte süre belirler.</small></div><button class="social-button" type="button" data-social-action="play" data-id="${esc(room.id)}" ${m.busy ? 'disabled' : ''}>Oyna</button></div>`
          : !room.owner
            ? '<p class="social-note">Düelloyu sınıf sahibi başlatabilir.</p>'
            : `<div class="social-challenge"><span class="social-challenge-icon" aria-hidden="true">✦</span><div><strong>Birbirinize meydan okuyun</strong><small>Sınıf üyeleri için 10 soruluk ortak tur.</small></div><button class="social-button social-button-quiet" type="button" data-social-action="challenge" data-id="${esc(room.id)}" ${m.busy ? 'disabled' : ''}>Düello başlat</button></div>`;
        return `<article class="social-room"><div class="social-room-head"><div><span class="social-eyebrow">ÖZEL SINIF</span><h3>${esc(room.name)}</h3></div><span class="social-code-label">KATILIM KODU <b>${esc(room.code || '—')}</b><button type="button" data-copy="${esc(room.code)}">Kodu kopyala</button></span></div>
        <div class="social-subhead"><strong>Sınıf arkadaşları</strong><span>${members.length} üye</span></div>
        ${members.length ? `<ul class="social-members">${members.map((person, i) => `<li><span class="social-avatar" aria-hidden="true">${esc(initials(person.nick))}</span><strong>${esc(person.nick)}</strong><span class="social-score">${number(person.score)} <small>puan</small></span></li>`).join('')}</ul>` : '<p class="social-empty">Bu sınıfta henüz üye yok.</p>'}
        ${window.classPanel?.(room) || ''}
        ${contest}${room.owner && challenge?.played ? `<button class="social-button social-button-quiet" data-social-action="challenge" data-id="${esc(room.id)}">Yeni düello başlat</button>` : ''}${room.owner ? '<p class="social-note">Sınıf yöneticisi sensin.</p>' : `<button class="social-link social-leave" type="button" data-social-action="leave" data-id="${esc(room.id)}" ${m.busy ? 'disabled' : ''}>Sınıftan ayrıl</button>`}</article>`;
      })
      .join('');

    const community = m.loggedIn
      ? `
      ${leaderboard}
      <section class="social-card social-classes" aria-labelledby="social-classes-title">
        <div class="social-card-head"><div><span class="social-eyebrow">ARKADAŞLARINLA</span><h2 id="social-classes-title">Özel sınıflar</h2></div><span class="social-pill">${m.rooms.length} sınıf</span></div>
        <p class="social-muted">Kodu bilen herkes katılabilir. Sınıf kodunu yalnızca arkadaşlarınla paylaş.</p>
        <div class="social-room-grid">${rooms || `<div class="social-empty social-empty-wide"><span aria-hidden="true">⌂</span><strong>Henüz bir sınıfta değilsin</strong><small>${m.canCreate ? 'Sınıf kurduğunda yönetim paneli burada açılacak.' : 'Yöneticinin verdiği kodla sınıfa katıl.'}</small></div>`}</div>
        <div class="social-join-grid">
          ${m.canCreate ? `<form class="social-create" data-social-form="create"><h3>Yeni sınıf kur</h3><p>Ödev, duyuru ve haftalık raporlar için bir sınıf oluştur.</p><label class="sr-only" for="social-room-name">Sınıf adı</label><div class="social-inline"><input id="social-room-name" name="name" maxlength="32" placeholder="Sınıf adı" required><button class="social-button" type="submit" ${m.busy ? 'disabled' : ''}>Kur <span aria-hidden="true">+</span></button></div></form>` : ''}
          <form class="social-join" data-social-form="join"><h3>Kodla katıl</h3><p>Sınıf sahibinden kodu iste.</p><label class="sr-only" for="social-room-code">Katılım kodu</label><div class="social-inline"><input id="social-room-code" name="code" maxlength="16" placeholder="Katılım kodu" autocomplete="off" required><button class="social-button social-button-quiet" type="submit" ${m.busy ? 'disabled' : ''}>Katıl <span aria-hidden="true">→</span></button></div></form>
        </div>
      </section>`
      : `<section class="social-card social-locked"><span aria-hidden="true">✦</span><div><h2>Sınıfına katıl</h2><p>Giriş yaptığında kodla sınıfa katılabilir, arkadaşlarınla 10 soruluk düellolar yapabilirsin.</p></div></section>`;

    container.innerHTML = `<div class="social-page"><header class="social-hero"><div><span class="social-eyebrow">KELİME ROTASI · TOPLULUK</span><h1>Birlikte <span>öğren.</span></h1><p>İlerlemeni kaydet, sınıfına katıl ve arkadaşlarınla yarış.</p></div><div class="social-hero-art" aria-hidden="true"><span>✦</span><b>abc</b><i>↗</i></div></header>${m.error ? `<p class="social-error" role="alert">${esc(m.error)}</p>` : ''}<div class="social-grid">${account}<div class="social-side">${community}</div></div><p class="social-privacy">Sınıfta takma adın, puanın ve düello sonuçların görünür. Kodu yalnızca sınıfınla paylaş. Favoriler ve listeler bu cihazda kalır. Giriş yapınca kullanım sayıları hesabına kaydedilir.</p></div>`;

    for (const d of drafts) {
      const input = container.querySelector('[data-social-form="' + d.form + '"] [name="' + d.name + '"]');
      if (
        !input ||
        (m.notice &&
          m.notice !== container.dataset.notice &&
          { profile: 'Profilin kaydedildi.', create: 'Sınıf kuruldu.', join: 'Sınıfa katıldın.' }[d.form] ===
            m.notice)
      )
        continue;
      input.value = d.value;
      input.checked = d.checked;
      input.dataset.edited = 'true';
    }
    window.bindPanels?.(container, action);
    container.dataset.notice = m.notice || '';
    if (m.error) container.querySelector('[role=alert]')?.scrollIntoView({ block: 'nearest' });
    container.oninput = (e) => {
      if (e.target.matches('[data-social-form] input')) e.target.dataset.edited = 'true';
    };
    container.onsubmit = (event) => {
      const form = event.target.closest('[data-social-form]');
      if (!form) return;
      event.preventDefault();
      const data = new FormData(form);
      const kind = form.dataset.socialForm;
      if (kind === 'login')
        action('login', {
          importGuest: data.has('importGuest'),
          nick: data.get('nick').trim(),
          league: data.has('league'),
        });
      if (kind === 'profile')
        action('profile', { nick: data.get('nick').trim(), league: data.has('league') });
      if (kind === 'create') action('create', { name: data.get('name').trim() });
      if (kind === 'join') action('join', { code: data.get('code').trim() });
    };
    container.onclick = async (event) => {
      const copy = event.target.closest('[data-copy]');
      if (copy) {
        try {
          await navigator.clipboard.writeText(copy.dataset.copy);
          copy.textContent = 'Kopyalandı ✓';
        } catch {
          copy.textContent = 'Kodu seçerek kopyala';
        }
        return;
      }
      const button = event.target.closest('[data-social-action]');
      if (!button) return;
      const type = button.dataset.socialAction;
      const payload = button.dataset.id ? { id: button.dataset.id } : undefined;
      action(type, payload);
    };
  };
})();
