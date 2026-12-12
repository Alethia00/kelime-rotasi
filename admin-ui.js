(() => {
  'use strict';

  const esc = (value) =>
    String(value ?? '').replace(
      /[&<>"']/g,
      (c) =>
        ({
          '&': '&amp;',
          '<': '&lt;',
          '>': '&gt;',
          '"': '&quot;',
          "'": '&#39;',
        })[c],
    );
  const nfmt = (value) => Number(value || 0).toLocaleString('tr-TR');
  const states = new WeakMap();
  const listeners = new WeakMap();
  const date = (value) => {
    if (!value) return '';
    const parsed = new Date(typeof value === 'number' ? value : `${value}T12:00:00`);
    return Number.isNaN(parsed.getTime())
      ? String(value)
      : parsed.toLocaleDateString('tr-TR', { day: 'numeric', month: 'short' });
  };

  window.classPanel = function classPanel(room = {}) {
    const id = esc(room.id);
    const owner = !!room.owner;
    const members = Array.isArray(room.members) ? room.members : [];
    const announcement = room.announcement;
    const homework = room.homework;
    const expired = !!homework && homework.due < new Date().toLocaleDateString('sv-SE');
    const report = room.report || {};
    const misses = Array.isArray(report.misses) ? report.misses : [];
    const reportTotal = Number(report.participants || 0);
    const reportAccuracy = Number(report.attempts || 0)
      ? Math.round((Number(report.correct || 0) / Number(report.attempts)) * 100)
      : 0;

    const announceHTML = announcement?.text
      ? `<section class="class-panel-announcement" aria-label="Sınıf duyurusu"><span class="class-panel-kicker">DUYURU${announcement.at ? ` · ${esc(date(announcement.at))}` : ''}</span><p>${esc(announcement.text)}</p></section>`
      : '';
    const homeworkHTML = homework
      ? `<section class="class-panel-homework" aria-label="Aktif ödev"><div class="class-panel-homework-copy"><span class="class-panel-kicker">${expired ? 'SÜRESİ DOLDU' : 'AKTİF ÖDEV'}${homework.due ? ` · SON GÜN ${esc(date(homework.due))}` : ''}</span><strong>${esc(homework.title || `Ünite ${homework.unit || ''} kelimeleri`)}</strong><small>Ünite ${esc(homework.unit)} · ${nfmt(homework.count)} kelime${homework.done ? ' · Tamamlandı ✓' : ''}</small></div><button class="class-panel-button" type="button" ${expired || homework.done ? 'disabled' : ''} data-panel-action="homework" data-room-id="${id}" data-homework-id="${esc(homework.id)}">${homework.done ? 'Tamamlandı' : expired ? 'Süre doldu' : 'Ödeve başla →'}</button></section>`
      : '<p class="class-panel-muted">Bu sınıfta henüz aktif bir ödev yok.</p>';
    const membersHTML = owner
      ? `<ul class="class-panel-members">${members.map((person) => `<li><span><strong>${esc(person.nick || 'Öğrenci')}</strong>${person.me ? '<small>Sen</small>' : ''}</span>${person.me ? '' : `<button type="button" class="class-panel-text-button" data-panel-action="kick" data-room-id="${id}" data-uid="${esc(person.uid)}" aria-label="${esc(person.nick || 'Üye')} sınıftan çıkar">Çıkar</button>`}</li>`).join('') || '<li class="class-panel-muted">Henüz üye yok.</li>'}</ul>`
      : '';
    const reportHTML = owner
      ? `<details class="class-panel-details"><summary>Haftalık özet</summary><div class="class-panel-report"><p>Pazartesiden pazara paylaşılan ödev sonuçları. Puan, tüm üyelerin haftalık quiz ve yazma puanları toplamıdır.</p><div class="class-panel-metrics"><span><strong>${nfmt(reportTotal)}</strong><small>katılımcı</small></span><span><strong>${nfmt(report.attempts)}</strong><small>soru</small></span><span><strong>${reportAccuracy}%</strong><small>doğruluk</small></span><span><strong>${nfmt(report.points)}</strong><small>puan</small></span></div>${
          misses.length
            ? `<h4>En çok karıştırılan kelimeler</h4><ul>${misses
                .slice(0, 5)
                .map((item) => `<li><span>${esc(item.word)}</span><b>${nfmt(item.count)}</b></li>`)
                .join('')}</ul>`
            : '<small>Bu hafta için yeterli sonuç yok.</small>'
        }${report.week ? `<small class="class-panel-week">${esc(report.week)}</small>` : ''}</div></details>`
      : '';
    const manageHTML = owner
      ? `<details class="class-panel-details"><summary>Sınıf yönetimi</summary><div class="class-panel-manage"><form data-panel-form="rename" data-room-id="${id}"><label>Sınıf adını değiştir<input name="name" maxlength="32" value="${esc(room.name)}" required></label><button class="class-panel-button" type="submit">Adı kaydet</button></form><form data-panel-form="announce" data-room-id="${id}"><label>Duyuru <small>Yalnızca bu sınıfta görünür · en fazla 400 karakter</small><textarea name="text" maxlength="400" rows="2" placeholder="Sınıfa kısa bir duyuru yaz…" required></textarea></label><button class="class-panel-button" type="submit">Duyuruyu paylaş</button></form><form data-panel-form="assign" data-room-id="${id}" data-has-homework="${homework ? 'true' : 'false'}"><label>Ödev başlığı<input name="title" maxlength="64" placeholder="Örn. Ünite 3 tekrarı" required></label><div class="class-panel-fields"><label>Ünite<select name="unit">${Array.from({ length: 8 }, (_, i) => `<option value="${i + 1}" ${Number(homework?.unit) === i + 1 ? 'selected' : ''}>${i + 1}</option>`).join('')}</select></label><label>Kelime sayısı<select name="count">${[5, 10, 20].map((n) => `<option value="${n}" ${Number(homework?.count) === n ? 'selected' : ''}>${n}</option>`).join('')}</select></label><label>Son tarih<input type="date" name="due" required min="${new Date().toLocaleDateString('sv-SE')}" value="${esc(homework?.due || '')}"></label></div><button class="class-panel-button" type="submit">${homework ? 'Ödevi değiştir' : 'Ödev ata'}</button></form><div class="class-panel-danger-actions"><button class="class-panel-text-button" type="button" data-panel-action="rotate" data-room-id="${id}">Katılım kodunu yenile</button></div>${membersHTML}</div></details>`
      : '';

    const deleteButton = owner
      ? `<button class="class-panel-delete" type="button" data-panel-action="deleteRoom" data-room-id="${id}" data-room-name="${esc(room.name)}">Sınıfı sil</button>`
      : '';

    return `<section class="class-panel" data-class-panel="${id}" aria-label="${esc(room.name || 'Sınıf')} yönetimi">${deleteButton}${announceHTML}${homeworkHTML}${owner ? '' : `<label class="class-panel-share"><input type="checkbox" data-panel-share data-room-id="${id}" ${room.sharing ? 'checked' : ''}><span><strong>Ödev sonuçlarımı ve yanlış yaptığım kelimeleri sınıf yöneticisiyle paylaş</strong><small>Açtıktan sonra tamamladığın ödevler rapora eklenir. Kapatırsan bu sınıfta paylaştığın sonuçlar silinir.</small></span></label>`}${reportHTML}${manageHTML}</section>`;
  };

  window.capturePanels = function capturePanels(container) {
    if (!container) return;
    const saved = new Map();
    container.querySelectorAll('[data-class-panel]').forEach((panel) => {
      const key = panel.dataset.classPanel;
      const fields = {};
      panel.querySelectorAll('input[name],select[name],textarea[name]').forEach((field) => {
        const name = field.dataset.panelShare ? '$share' : field.name;
        if (
          field.value === field.defaultValue ||
          (field.tagName === 'SELECT' && field.selectedOptions[0]?.defaultSelected)
        )
          return;
        fields[name] = { value: field.value, checked: !!field.checked };
      });
      saved.set(key, { fields, open: [...panel.querySelectorAll('details')].map((detail) => detail.open) });
    });
    states.set(container, saved);
  };

  window.bindPanels = function bindPanels(container, act = () => {}) {
    if (!container) return;
    const prev = listeners.get(container);
    if (prev) prev.act = act;
    else {
      const binding = { act };
      listeners.set(container, binding);
      container.addEventListener('click', (event) => {
        const button = event.target.closest('[data-panel-action]');
        if (!button || !container.contains(button)) return;
        const type = button.dataset.panelAction;
        const payload = { id: button.dataset.roomId };
        if (type === 'kick') {
          payload.uid = button.dataset.uid;
          if (!window.confirm('Bu üyeyi sınıftan çıkarmak istiyor musun?')) return;
        } else if (
          type === 'rotate' &&
          !window.confirm('Katılım kodunu yenilemek istiyor musun? Eski kod artık çalışmaz.')
        )
          return;
        else if (
          type === 'deleteRoom' &&
          !window.confirm(`“${button.dataset.roomName}” sınıfı ve içeriği silinecek. Bu işlem geri alınamaz. Sınıfı silmek istiyor musun?`)
        )
          return;
        else if (type === 'homework') payload.homeworkId = button.dataset.homeworkId;
        binding.act(type, payload);
      });
      container.addEventListener('change', (event) => {
        const input = event.target.closest('[data-panel-share]');
        if (!input || !container.contains(input)) return;
        if (
          !input.checked &&
          !window.confirm(
            'Bu sınıfta daha önce paylaştığın ödev sonuçları silinecek. Paylaşımı kapatmak istiyor musun?',
          )
        ) {
          input.checked = true;
          return;
        }
        binding.act('share', { id: input.dataset.roomId, enabled: input.checked });
      });
      container.addEventListener('submit', (event) => {
        const form = event.target.closest('[data-panel-form]');
        if (!form || !container.contains(form)) return;
        event.preventDefault();
        const kind = form.dataset.panelForm;
        const data = new FormData(form);
        const id = form.dataset.roomId;
        if (kind === 'rename') {
          const name = String(data.get('name') || '').trim();
          if (!name || !window.confirm(`Sınıf adını “${name}” olarak değiştirmek istiyor musun?`)) return;
          binding.act('rename', { id, name });
        } else if (kind === 'announce') {
          const text = String(data.get('text') || '').trim();
          if (text && text.length <= 400) binding.act('announce', { id, text });
        } else if (kind === 'assign') {
          const replace = form.dataset.hasHomework === 'true';
          if (replace && !window.confirm('Mevcut ödev yenisiyle değiştirilsin mi?')) return;
          binding.act('assign', {
            id,
            title: String(data.get('title') || '').trim(),
            unit: Number(data.get('unit')),
            count: Number(data.get('count')),
            due: String(data.get('due') || ''),
          });
        }
      });
    }

    const saved = states.get(container);
    if (!saved) return;
    container.querySelectorAll('[data-class-panel]').forEach((panel) => {
      const state = saved.get(panel.dataset.classPanel);
      if (!state) return;
      panel.querySelectorAll('details').forEach((detail, index) => {
        if (index < state.open.length) detail.open = state.open[index];
      });
      panel.querySelectorAll('input[name],select[name],textarea[name]').forEach((field) => {
        const name = field.dataset.panelShare ? '$share' : field.name;
        const draft = state.fields[name];
        if (!draft) return;
        if (
          field.form?.dataset.panelForm === 'announce' &&
          container.querySelector('.social-success')?.textContent.includes('Duyuru sınıfta yayımlandı.')
        )
          return;
        if (field.type === 'checkbox') field.checked = draft.checked;
        else field.value = draft.value;
      });
    });
    states.delete(container);
  };
})();
