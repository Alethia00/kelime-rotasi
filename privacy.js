'use strict';
(() => {
  const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const pretty = (value) => JSON.stringify(value ?? {}, null, 2);
  const jsonSafe = (value) => {
    try { return JSON.parse(JSON.stringify(value ?? {})); } catch { return {}; }
  };
  const label = (key) => ({
    uid: 'Hesap numarası', nick: 'Takma ad', league: 'Haftalık sıralama tercihi',
    cards: 'Kelime ilerlemesi', days: 'Günlük puanlar', week: 'Son eşitlenen hafta',
    rooms: 'Sınıf bağlantıları', sharing: 'Sınıfla ödev paylaşımı', completed: 'Tamamlanan ödevler',
    email: 'Google e-posta adresi', onlineName: 'Takma adın çevrim içi görünsün',
  }[key] || key);

  window.showPrivacy = function showPrivacy(container, model = {}, action = () => {}) {
    const m = {
      loggedIn: false, owner: false, profile: {}, email: '', onlineName: false, league: false,
      rooms: [], busy: false, error: '', notice: '', extra: {}, ...model,
    };
    const rooms = Array.isArray(m.rooms) ? m.rooms : [];
    const ownedRooms = rooms.filter((room) => room.owner);
    const data = {
      email: m.email || '',
      uid: m.profile?.uid || '',
      account: jsonSafe(m.profile),
      rooms: rooms.map(({ id, name, sharing, owner }) => ({ id, name, sharing: !!sharing, owner: !!owner })),
      otherCloudRecords: jsonSafe(m.extra),
    };
    const disabled = m.busy || m.loadFailed ? 'disabled' : '';
    const preferences = m.loggedIn ? `
      <section class="privacy-card" aria-labelledby="privacy-settings-title">
        <span class="privacy-eyebrow">SENİN SEÇİMLERİN</span><h2 id="privacy-settings-title">Paylaşım ayarları</h2>
        <p>Bu ayarlar giriş yaptığın hesapta saklanır. Seçimini sonra değiştirebilirsin.</p>
        <form data-privacy-form>
          <label class="privacy-choice"><input type="checkbox" name="onlineName" ${m.onlineName ? 'checked' : ''} ${disabled}><span><strong>Takma adım çevrim içi görünsün</strong><small>Kurucu, çevrim içi listesinde takma adını yalnızca izin verirsen görür. Sınıf ve lig listeleri ayrı çalışır.</small></span></label>
          <label class="privacy-choice"><input type="checkbox" name="league" ${m.league ? 'checked' : ''} ${disabled}><span><strong>Haftalık sıralamaya katıl</strong><small>Açıkken haftalık ilk 20’de takma adın ve puanın görünür.</small></span></label>
          ${rooms.length ? `<fieldset class="privacy-rooms"><legend>Sınıf ödevleri</legend><p>Sınıf yöneticisi, bu seçimi açtığında ödev sonuçlarını görebilir.</p>${rooms.map((room) => `<label class="privacy-choice"><input type="checkbox" name="sharing" value="${esc(room.id)}" ${room.owner ? "disabled" : ""} ${room.sharing ? 'checked' : ''} ${disabled}><span><strong>${esc(room.name || 'Sınıf')}</strong><small>${room.owner ? 'Sınıf yöneticisi sensin.' : 'Ödev sonuçlarını sınıf yöneticisiyle paylaş.'}</small></span></label>`).join('')}</fieldset>` : ''}
          <button class="privacy-button" type="submit" ${disabled}>${m.busy ? 'Kaydediliyor…' : 'Ayarları kaydet'}</button>
        </form>
      </section>` : '';
    const account = m.loggedIn ? `
      <section class="privacy-card" aria-labelledby="privacy-data-title">
        <div class="privacy-card-heading"><div><span class="privacy-eyebrow">HESABINDAKİ VERİLER</span><h2 id="privacy-data-title">Verilerini gör ve indir</h2></div><div class="privacy-data-actions"><button class="privacy-button privacy-button-light" type="button" data-privacy-refresh ${m.busy ? 'disabled' : ''}>${m.busy ? 'Yenileniyor…' : 'Verileri yenile'}</button><button class="privacy-button privacy-button-light" type="button" data-privacy-export ${disabled}>JSON indir</button></div></div>
        <p>Bu hesapla eşitlenen kayıtların bir kopyasını indir. Dosyada e-posta adresin, hesap numaran ve hesapta saklanan çalışma/sınıf kayıtları olabilir; dosyayı güvenli tut.</p>
        <dl class="privacy-summary"><div><dt>E-posta</dt><dd>${esc(m.email || 'Gösterilmiyor')}</dd></div><div><dt>Sınıf</dt><dd>${rooms.length}</dd></div><div><dt>Haftalık sıralama</dt><dd>${m.league ? 'Açık' : 'Kapalı'}</dd></div></dl>
        <details class="privacy-data"><summary>Hesap kayıtlarının tamamını göster</summary><pre>${esc(pretty(data))}</pre></details>
      </section>` : `
      <section class="privacy-card" aria-labelledby="privacy-local-title"><span class="privacy-eyebrow">BU CİHAZ</span><h2 id="privacy-local-title">Misafir olarak çalışmak</h2><p>Giriş yapmadan kullandığında kelime ilerlemen, puanların ve tercihlerin bu tarayıcının yerel depolamasında tutulur. Bunlar bu ekranda hesabınla ilişkilendirilmiş kayıtlar olarak görünmez. Tarayıcı verilerini temizlemek bu kayıtları kaldırabilir.</p><p>Google ile giriş yaparsan çalışma ilerlemesini hesabına eşitleyebilirsin.</p></section>`;
    const deletion = m.loggedIn ? `
      <section class="privacy-card privacy-delete" aria-labelledby="privacy-delete-title">
        <span class="privacy-eyebrow">HESAP KONTROLÜ</span><h2 id="privacy-delete-title">Hesabını sil</h2>
        <p>Hesap silme isteği hesabındaki özel kayıtları ve Google ile giriş bağlantısını kaldırır. Sınıf üyeliğin ve sınıf ödev paylaşım kayıtların da silme işleminin parçasıdır.</p>
        ${ownedRooms.length ? `<div class="privacy-block" role="note"><strong>Önce yönettiğin sınıfları silmelisin.</strong><p>Bir sınıfın yöneticisi olduğun için hesap silme işlemi şu an kapalı. Önce bu sınıfları Topluluk sayfasından sil:</p><ul>${ownedRooms.map((r) => `<li>${esc(r.name || 'Sınıf')}</li>`).join('')}</ul></div>` : `<form data-privacy-delete><label for="privacy-delete-confirm">Devam etmek istiyorsan aşağıya <strong>SİL</strong> yaz.</label><div class="privacy-delete-row"><input id="privacy-delete-confirm" name="confirm" autocomplete="off" autocapitalize="characters" spellcheck="false" required pattern="SİL" ${disabled}><button class="privacy-button privacy-button-danger" type="submit" ${disabled}>${m.busy ? 'Siliniyor…' : 'Hesabı sil'}</button></div></form>`}
      </section>` : '';
    const intro = `
      <header class="privacy-hero"><span class="privacy-eyebrow">KELİME ROTASI · GİZLİLİK</span><h1>Bilgilerin ve seçimlerin</h1><p>Burada hangi bilgilerin kullanıldığını, kimlerin görebildiğini ve seçimlerini nasıl değiştirebileceğini bulabilirsin.</p></header>
      ${m.error ? `<p class="privacy-message privacy-error" role="alert">${esc(m.error)}</p>` : ''}${m.notice ? `<p class="privacy-message privacy-success" role="status">${esc(m.notice)}</p>` : ''}`;
    const info = `
      <section class="privacy-card" aria-labelledby="privacy-what-title"><span class="privacy-eyebrow">KISA AÇIKLAMA</span><h2 id="privacy-what-title">Hangi bilgiler kullanılıyor?</h2>
        <ul class="privacy-list"><li><strong>Google hesabı:</strong> Giriş için e-posta adresin ve Firebase’in verdiği hesap numarası kullanılır.</li><li><strong>Çalışma kayıtları:</strong> Kelime ilerlemen, günlük puanların ve bazı tercihlerin cihazında tutulur. Hesaba giriş yaptığında kelime ilerlemen ve puanların Google Firebase Realtime Database hesabına eşitlenir.</li><li><strong>Topluluk:</strong> Hesap açanlar için topluluk özellikleri çalışır. Takma ad, haftalık sıralama tercihi, sınıf üyeliği ve seçime bağlı ödev sonuçları kaydedilebilir. Giriş yaptığında hesap numarana bağlı olarak günlük soru, doğru cevap, kart ve düello sayıları, çalışma türleri ve bağlantı durumun kaydedilir. Kurucu panelinde toplamlar ve izin verenlerin çevrim içi takma adları gösterilir.</li><li><strong>Teknik kayıtlar:</strong> Site GitHub Pages veya Firebase Hosting üzerinden açılabilir. Bu hizmetler bağlantıyı sunmak ve sorunları gidermek için teknik bağlantı kayıtları tutabilir.</li></ul>
      </section>
      <section class="privacy-card" aria-labelledby="privacy-see-title"><span class="privacy-eyebrow">KİMLER GÖREBİLİR?</span><h2 id="privacy-see-title">Görünürlük ve erişim</h2><ul class="privacy-list"><li>Hesap kayıtlarının büyük bölümü özel hesabında tutulur. Proje yöneticisi teknik destek ve hesap yönetimi için e-posta adresine ve özel kayıtlara erişebilir.</li><li>Haftalık sıralamaya katılmayı seçersen takma adın ve puanın ilk 20 listesinde görünür. Katılımı kapatınca sonraki eşitlemede listeden çıkarılır.</li><li>Sınıf üyeleri sınıf içindeki takma adını ve puanını görebilir. Ödev sonuçları yalnızca ilgili sınıf için paylaşım ayarını açarsan sınıf yöneticisine görünür.</li><li>Firebase Realtime Database Avrupa’daki (Belçika) sunucularda çalışır. Google, Firebase ve site barındırma sağlayıcıları hizmetlerini sunarken verileri işleyebilir.</li></ul>
      </section>
      <section class="privacy-card" aria-labelledby="privacy-time-title"><span class="privacy-eyebrow">SAKLAMA VE YARDIM</span><h2 id="privacy-time-title">Ne kadar saklanır?</h2><p>Hesabındaki kayıtlar, hesabını silene kadar saklanır. Cihazındaki misafir kayıtları tarayıcı verilerini temizleyene kadar kalabilir. Teknik günlüklerin saklama süresini site barındırma sağlayıcısı belirler.</p><p>Bilgilerine erişmek, düzeltmek veya silmek için sınıf düzenleyicisine ya da Google ile giriş yaptığın yerdeki proje desteğine ulaş. Kelime Rotası proje yöneticisi, okul projesinin yöneticisidir; sınıf düzenleyicin öğretmenin veya sınıf sorumlun olabilir.</p><p>Sınıftan çıkarılanların hesap numarası, tekrar katılımı önlemek için sınıf silinene kadar saklanabilir. Güncelleme öncesindeki eski lig ve düello kayıtları için yöneticiye başvur. Bir şey anlaşılmazsa güvendiğin bir yetişkinden veya öğretmeninden yardım iste.</p></section>`;
    container.innerHTML = `<div class="privacy-page">${intro}${preferences}${account}${deletion}${info}<footer class="privacy-footer">Gizlilikle ilgili soru veya düzeltme isteği için sınıf düzenleyicine ya da Google ile giriş ekranındaki proje desteğine ulaş.</footer></div>`;
    const form = container.querySelector('[data-privacy-form]');
    if (form) form.onsubmit = (event) => {
      event.preventDefault();
      const fd = new FormData(form), sharing = {};
      for (const room of rooms) sharing[room.id] = fd.getAll('sharing').includes(room.id);
      action('preferences', { onlineName: fd.has('onlineName'), league: fd.has('league'), sharing });
    };
    container.querySelector('[data-privacy-refresh]')?.addEventListener('click', () => action('refresh'));
    const del = container.querySelector('[data-privacy-delete]');
    if (del) del.oninput = () => del.elements.confirm.setCustomValidity('');
    if (del) del.onsubmit = (event) => {
      event.preventDefault();
      if (del.elements.confirm.value !== 'SİL') { del.elements.confirm.setCustomValidity('Devam etmek için SİL yaz.'); del.reportValidity(); return; }
      action('delete');
    };
    container.querySelector('[data-privacy-export]')?.addEventListener('click', () => {
      const blob = new Blob([JSON.stringify({ exportedAt: new Date().toISOString(), service: 'Kelime Rotası', ...data }, null, 2)], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob), a = document.createElement('a');
      a.href = url; a.download = 'kelime-rotasi-verilerim.json'; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 0);
    });
  };
})();
