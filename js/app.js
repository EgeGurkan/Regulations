import { DROPDOWNS, EXCEL_COLUMNS, createSampleTechnicalData } from './schema.js';
import { evaluateBuilding } from './rules-engine.js';
import { BuildingScene3D } from './scene3d.js';
import { importExcelFile, exportExcelFile } from './excel-io.js';

const IDENTITY_FIELDS = [
  { col: 'B', key: 'subeKodu', label: 'Şube Kodu' },
  { col: 'C', key: 'subeAdi', label: 'Şube Adı' },
  { col: 'D', key: 'binaAdi', label: 'Bina Adı' },
  { col: 'E', key: 'tur', label: 'Tür' },
  { col: 'F', key: 'bolge', label: 'Bölge' },
  { col: 'G', key: 'yonetici', label: 'Yönetici / Müdür Yardımcısı' },
  { col: 'H', key: 'mimariProjeYoneticisi', label: 'Mimari Proje Yöneticisi' },
  { col: 'I', key: 'mimar', label: 'Mimar' },
  { col: 'J', key: 'insMimTekniker', label: 'İnşaat / Mimari Tekniker' },
  { col: 'K', key: 'insaatMuh', label: 'İnşaat Mühendisi' },
  { col: 'L', key: 'elkMuh', label: 'Elektrik Mühendisi' },
  { col: 'M', key: 'makineMuh', label: 'Makine Mühendisi' },
  { col: 'N', key: 'makineTekniker', label: 'Makine Tekniker' },
  { col: 'O', key: 'elkTekniker', label: 'Elektrik Tekniker' },
];

const PERSON_ROLES = [
  { key: 'yonetici', label: 'Yönetici / Müdür Yrd.' },
  { key: 'mimariProjeYoneticisi', label: 'Mimari Proje Yöneticisi' },
  { key: 'mimar', label: 'Mimar' },
  { key: 'insaatMuh', label: 'İnşaat Mühendisi' },
  { key: 'elkMuh', label: 'Elektrik Mühendisi' },
  { key: 'makineMuh', label: 'Makine Mühendisi' },
  { key: 'insMimTekniker', label: 'İnşaat / Mimari Tekniker' },
  { key: 'makineTekniker', label: 'Makine Tekniker' },
  { key: 'elkTekniker', label: 'Elektrik Tekniker' },
];

const state = {
  inventory: [],
  filtered: [],
  selectedIndex: -1,
  mode: 'gap', // 'gap' | 'legal'
  view: 'studio', // 'studio' | 'table'
  inspectorTab: 'mimari', // 'mimari' | 'kacis' | 'sistem' | 'rapor'
  editMode: false,
  activeHotspot: null,
  search: '',
  inspectorSearch: '',
  regionFilter: '',
  statusFilter: '',
  personFilter: '', // "roleKey::personName" or ""
  importedBuffer: null,
  importedFileName: null,
};

let scene3d = null;
let toastTimer = null;

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => document.querySelectorAll(sel);

function showToast(msg) {
  const el = $('#toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 3200);
}

function withViewTransition(fn) {
  if (document.startViewTransition) {
    document.startViewTransition(fn);
  } else {
    fn();
  }
}

function getSelected() {
  if (state.selectedIndex < 0 || state.selectedIndex >= state.inventory.length) return null;
  return state.inventory[state.selectedIndex];
}

function getDisplayName(b) {
  if (!b) return 'Excel Verisi Bekleniyor';
  const sube = (b.subeAdi || '').trim();
  if (sube && sube.toUpperCase() !== 'NULL') return sube;
  const bina = (b.binaAdi || '').trim();
  if (bina && bina.toUpperCase() !== 'NULL') return bina;
  return b.subeKodu ? `Kayıt #${b.subeKodu}` : 'İsimsiz Kayıt';
}

function hasActiveFilter() {
  return Boolean(
    state.search.trim() ||
    state.regionFilter ||
    state.statusFilter ||
    state.personFilter
  );
}

function updateFilterAlert() {
  const alertEl = $('#filterAlert');
  const active = hasActiveFilter();
  alertEl.classList.toggle('hidden', !active);
  if (!active) return;

  const parts = [];
  if (state.regionFilter) parts.push(`Bölge: ${state.regionFilter}`);
  if (state.personFilter) {
    const [, name] = state.personFilter.split('::');
    parts.push(`Sorumlu: ${name}`);
  }
  if (state.statusFilter) {
    const labels = {
      filled: 'Veri Girilenler',
      empty: 'Veri Bekleyenler',
      ok26: '2026 Uygun',
      fail26: '2026 Uygun Değil',
    };
    parts.push(labels[state.statusFilter] || state.statusFilter);
  }
  if (state.search.trim()) parts.push(`"${state.search.trim()}"`);

  $('#filterAlertText').textContent = `Filtre aktif (${state.filtered.length} kayıt) · ${parts.join(' · ')}`;
}

function populateRegionFilter() {
  const regions = [...new Set(state.inventory.map((b) => b.bolge).filter(Boolean))].sort((a, b) =>
    a.localeCompare(b, 'tr')
  );
  const sel = $('#regionFilter');
  const prev = state.regionFilter;
  sel.innerHTML =
    `<option value="">Tüm Bölgeler${regions.length ? ` (${regions.length})` : ''}</option>` +
    regions.map((r) => `<option value="${r}" ${r === prev ? 'selected' : ''}>${r}</option>`).join('');
}

function populatePersonFilter() {
  const sel = $('#personFilter');
  const prev = state.personFilter;
  let html = `<option value="">Sorumlu Kişi: Tümü (Yönetici / Mimar / Mühendis)</option>`;

  for (const role of PERSON_ROLES) {
    const names = [...new Set(
      state.inventory
        .map((b) => (b[role.key] || '').trim())
        .filter((v) => v && v.toUpperCase() !== 'NULL')
    )].sort((a, b) => a.localeCompare(b, 'tr'));

    if (names.length > 0) {
      html += `<optgroup label="${role.label}">`;
      for (const name of names) {
        const val = `${role.key}::${name}`;
        html += `<option value="${val}" ${val === prev ? 'selected' : ''}>${name}</option>`;
      }
      html += `</optgroup>`;
    }
  }
  sel.innerHTML = html;
}

function filterInventory() {
  const q = state.search.trim().toLocaleLowerCase('tr');
  state.filtered = state.inventory.filter((b) => {
    if (state.regionFilter && b.bolge !== state.regionFilter) return false;
    if (state.personFilter) {
      const [roleKey, personName] = state.personFilter.split('::');
      if (((b[roleKey] || '').trim()) !== personName) return false;
    }
    if (q) {
      const hay = [
        b.subeKodu, b.subeAdi, b.binaAdi, b.bolge, b.tur,
        b.yonetici, b.mimariProjeYoneticisi, b.mimar,
        b.insaatMuh, b.elkMuh, b.makineMuh, b.insMimTekniker, b.makineTekniker, b.elkTekniker,
      ]
        .filter(Boolean)
        .join(' ')
        .toLocaleLowerCase('tr');
      if (!hay.includes(q)) return false;
    }
    if (state.statusFilter) {
      const ev = evaluateBuilding(b, state.mode);
      if (state.statusFilter === 'filled' && !ev.filled) return false;
      if (state.statusFilter === 'empty' && ev.filled) return false;
      if (state.statusFilter === 'ok26' && ev.status2026 !== 'UYGUN') return false;
      if (state.statusFilter === 'fail26' && ev.status2026 !== 'UYGUN DEĞİL') return false;
    }
    return true;
  });
}

function renderBranchList() {
  filterInventory();
  updateFilterAlert();

  const listEl = $('#branchList');
  $('#branchCountLabel').textContent = `${state.filtered.length} / ${state.inventory.length} kayıt`;
  $('#deleteRowBtn').disabled = !getSelected();

  if (state.inventory.length === 0) {
    listEl.innerHTML = `
      <div class="empty-state-box">
        <strong>Henüz veri yüklenmedi</strong>
        <span>Şube ve bina verileri uygulama içinde saklanmaz. Excel dosyanızı içe aktararak veya Düzenleme Modu'ndan yeni kayıt ekleyerek başlayabilirsiniz.</span>
        <button type="button" class="btn btn-primary btn-sm" id="emptyImportBtn">Excel İçe Aktar</button>
      </div>
    `;
    $('#emptyImportBtn')?.addEventListener('click', () => $('#importDialog').showModal());
    return;
  }

  if (state.filtered.length === 0) {
    listEl.innerHTML = `
      <div class="empty-state-box">
        <strong>Eşleşen kayıt bulunamadı</strong>
        <span>Aktif filtre kriterlerine uyan şube yok.</span>
      </div>
    `;
    return;
  }

  const visible = state.filtered.slice(0, 140);
  const frag = document.createDocumentFragment();
  const current = getSelected();

  for (const b of visible) {
    const ev = evaluateBuilding(b, state.mode);
    const pillClass = !ev.filled ? 'neutral' : ev.status2026 === 'UYGUN' ? 'ok' : 'fail';
    const pillText = !ev.filled ? 'Boş' : ev.status2026 === 'UYGUN' ? 'Uygun' : `${ev.failCount2026} Eksik`;

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'branch-item';
    btn.setAttribute('aria-current', current && current === b ? 'true' : 'false');
    btn.innerHTML = `
      <div class="branch-item-top">
        <span class="branch-name">${getDisplayName(b)}</span>
        <span class="pill ${pillClass}">${pillText}</span>
      </div>
      <div class="branch-meta">
        <span>#${b.subeKodu || '-'}</span>
        <span>·</span>
        <span>${b.bolge || '-'}</span>
        <span>·</span>
        <span>${b.tur || '-'}</span>
      </div>
    `;
    btn.addEventListener('click', () => {
      const idx = state.inventory.indexOf(b);
      if (idx !== -1) {
        state.selectedIndex = idx;
        state.activeHotspot = null;
        renderAll();
      }
    });
    frag.appendChild(btn);
  }

  if (state.filtered.length > 140) {
    const more = document.createElement('div');
    more.style.cssText = 'text-align:center;padding:8px;font-size:11.5px;color:var(--ink-secondary);';
    more.textContent = `+${state.filtered.length - 140} kayıt daha — filtre veya arama ile daraltabilirsiniz.`;
    frag.appendChild(more);
  }

  listEl.innerHTML = '';
  listEl.appendChild(frag);
}

function renderStageAndCompliance() {
  const b = getSelected();

  if (!b) {
    $('#stageTitle').textContent = 'Excel Verisi Bekleniyor';
    $('#stageSubtitle').textContent = 'Başlamak için Excel İçe Aktar butonunu kullanın veya Düzenleme Modu üzerinden yeni kayıt ekleyin.';
    $('#stageBadges').innerHTML = '';
    $('#complianceSummaryText').textContent = 'Kural motoru hazır (2007 & 2026)';
    $('#catChips').innerHTML = `
      <div style="grid-column:1/-1;font-size:12.5px;color:var(--ink-secondary);padding:4px 2px;">
        Excel tablosu içe aktarıldığında tüm şubelerin 2007 ve 2026 uygunluk durumu, 3D modeli ve madde dayanakları burada canlı olarak hesaplanır.
      </div>
    `;
    scene3d?.update(null, null);
    return;
  }

  const ev = evaluateBuilding(b, state.mode);
  const statuText = ev.derived.tabiStatu === 'Belirlenmedi' ? 'Yıl girilmedi' : ev.derived.tabiStatu;

  $('#stageTitle').textContent = getDisplayName(b);
  $('#stageSubtitle').innerHTML = `
    <span>Kod: <strong>${b.subeKodu || '-'}</strong></span>
    <span>·</span>
    <span>Bölge: <strong>${b.bolge || '-'}</strong></span>
    <span>·</span>
    <span>Tür: <strong>${b.tur || '-'}</strong></span>
    <span>·</span>
    <span>Yapı Statüsü: <strong>${statuText}</strong></span>
    ${ev.filled ? `<span>·</span><span>Kat: <strong>${ev.derived.katKullanici} kişi</strong> / Toplam: <strong>${ev.derived.toplamKullanici} kişi</strong></span>` : ''}
  `;

  const badge07Class = !ev.filled ? 'neutral' : ev.status2007 === 'UYGUN' ? 'ok' : 'fail';
  const badge26Class = !ev.filled ? 'neutral' : ev.status2026 === 'UYGUN' ? 'ok' : 'fail';

  $('#stageBadges').innerHTML = `
    <span class="pill ${badge07Class}">2007: ${ev.status2007}${ev.filled && ev.failCount2007 ? ` (${ev.failCount2007})` : ''}</span>
    <span class="pill ${badge26Class}">2026 (${state.mode === 'legal' ? 'Md.141' : 'Gap'}): ${ev.status2026}${ev.filled && ev.failCount2026 ? ` (${ev.failCount2026})` : ''}</span>
  `;

  $('#complianceSummaryText').textContent = ev.summaryText;

  const chipsEl = $('#catChips');
  if (!ev.filled) {
    chipsEl.innerHTML = `
      <div style="grid-column:1/-1;display:flex;align-items:center;justify-content:space-between;gap:10px;padding:4px 2px;font-size:12.5px;color:var(--ink-secondary);flex-wrap:wrap;">
        <span>Bu kayıt için henüz teknik ölçüm girilmemiş. 3D rozetlerden veya sağ panelden doldurabilirsiniz.</span>
        <div style="display:flex;gap:6px;">
          <button type="button" class="btn btn-sm" id="quickFillSube">Örnek Şube Ölçüsü</button>
          <button type="button" class="btn btn-sm" id="quickFillMustakil">Örnek Müstakil Ölçü</button>
        </div>
      </div>
    `;
    $('#quickFillSube')?.addEventListener('click', () => {
      Object.assign(b, createSampleTechnicalData(false));
      renderAll();
      showToast('Örnek bağımsız bölüm ölçüleri dolduruldu.');
    });
    $('#quickFillMustakil')?.addEventListener('click', () => {
      Object.assign(b, createSampleTechnicalData(true));
      renderAll();
      showToast('Örnek müstakil bina ölçüleri dolduruldu.');
    });
  } else {
    chipsEl.innerHTML = ev.categories
      .map((c) => {
        const cls = c.exemptSube ? 'neutral' : c.ok26 ? 'ok' : 'fail';
        const txt = c.exemptSube ? 'Muaf' : c.ok26 ? '✓' : `${c.issues26Effective.length}`;
        return `
          <button type="button" class="cat-chip" data-cat="${c.id}" title="${c.name}">
            <span class="cat-chip-name">${c.name}</span>
            <span class="pill ${cls}">${txt}</span>
          </button>
        `;
      })
      .join('');
    chipsEl.querySelectorAll('.cat-chip').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.inspectorTab = 'rapor';
        renderInspector();
      });
    });
  }

  scene3d?.update(b, ev);
  if (state.activeHotspot) scene3d?.setActiveHotspot(state.activeHotspot);
}

function renderInspector() {
  const b = getSelected();
  const body = $('#inspectorBody');

  $$('.inspector-tabs button').forEach((btn) => {
    btn.setAttribute('aria-selected', btn.dataset.tab === state.inspectorTab ? 'true' : 'false');
  });

  if (!b) {
    body.innerHTML = `
      <div class="empty-state-box">
        <strong>Kayıt seçilmedi</strong>
        <span>Excel içe aktardığınızda veya yeni kayıt eklediğinizde tüm ölçüm ve yönetmelik alanları burada açılır.</span>
      </div>
    `;
    return;
  }

  const ev = evaluateBuilding(b, state.mode);
  const isSube = b.sorumlulukTipi === 'Bina İçi Bağımsız Bölüm (Şube)';

  const qInsp = state.inspectorSearch.trim().toLocaleLowerCase('tr');

  if (state.inspectorTab === 'rapor') {
    if (!ev.filled) {
      body.innerHTML = `<div class="issue-section"><div class="issue-card">Henüz ölçüm girilmedi. Ölçü girdikçe 2007 ve 2026 uygunsuzlukları madde dayanaklarıyla burada canlı listelenir.</div></div>`;
      return;
    }

    const modeBanner = state.mode === 'legal'
      ? `<div class="issue-card ok"><strong>2026 Hukuki Muafiyet Modu (Md. 141):</strong> 2007 yönetmeliğine uygun mevcut yapılarda yalnızca EV Şarj (Md.60) ve GES (Md.141/5) zorunlu tutulur.</div>`
      : `<div class="issue-card"><strong>2026 Gap Analizi Modu:</strong> Mevcut yapı muafiyeti uygulanmadan tüm 27.11.2026 yönetmelik şartları denetlenir.</div>`;

    const filtered26 = qInsp ? ev.issues2026.filter((m) => m.toLocaleLowerCase('tr').includes(qInsp)) : ev.issues2026;
    const filtered07 = qInsp ? ev.issues2007.filter((m) => m.toLocaleLowerCase('tr').includes(qInsp)) : ev.issues2007;

    const list26 = filtered26.length
      ? filtered26.map((m) => `<div class="issue-card fail"><strong>2026 Eksik:</strong> ${m}</div>`).join('')
      : `<div class="issue-card ok"><strong>2026 Yönetmeliği:</strong> ${qInsp ? 'Aranan ifadeyle eşleşen bulgu yok.' : 'Uygunsuzluk tespit edilmedi.'}</div>`;

    const list07 = filtered07.length
      ? filtered07.map((m) => `<div class="issue-card fail"><strong>2007 Eksik:</strong> ${m}</div>`).join('')
      : `<div class="issue-card ok"><strong>2007 Yönetmeliği:</strong> ${qInsp ? 'Aranan ifadeyle eşleşen bulgu yok.' : 'Uygunsuzluk tespit edilmedi.'}</div>`;

    body.innerHTML = `
      <div class="issue-section">
        ${modeBanner}
        <h4 style="font-size:12px;color:var(--ink-secondary);margin-top:6px;">2026 YENİ YÖNETMELİK (${filtered26.length} bulgu)</h4>
        ${list26}
        <h4 style="font-size:12px;color:var(--ink-secondary);margin-top:10px;">2007 ESKİ YÖNETMELİK (${filtered07.length} bulgu)</h4>
        ${list07}
      </div>
    `;
    return;
  }

  const wrap = document.createElement('div');
  wrap.className = 'field-group';

  // Düzenleme Modu açıkken Kimlik & Sorumlu Ekip alanlarını Mimari sekmesinin en üstünde (veya aramada eşleşirse) göster
  const showIdentity = state.editMode && (state.inspectorTab === 'mimari' || Boolean(qInsp));
  const matchedIdentity = showIdentity
    ? IDENTITY_FIELDS.filter((idf) => !qInsp || idf.label.toLocaleLowerCase('tr').includes(qInsp) || idf.col.toLocaleLowerCase('tr').includes(qInsp))
    : [];

  if (matchedIdentity.length > 0) {
    const editHeader = document.createElement('div');
    editHeader.style.cssText = 'font-size:11.5px;font-weight:700;color:var(--ink);padding:4px 2px 0;text-transform:uppercase;letter-spacing:0.03em;';
    editHeader.textContent = 'Düzenleme Modu · Kimlik & Sorumlu Ekip';
    wrap.appendChild(editHeader);

    for (const idf of matchedIdentity) {
      const card = document.createElement('div');
      card.className = 'field-card highlight';
      card.innerHTML = `
        <div class="field-label-row">
          <label class="field-label" for="id_${idf.key}">${idf.label}</label>
          <span class="field-col-tag">${idf.col}</span>
        </div>
      `;
      const inp = document.createElement('input');
      inp.id = `id_${idf.key}`;
      inp.type = 'text';
      inp.className = 'field-input';
      inp.value = b[idf.key] ?? '';
      inp.addEventListener('input', () => {
        b[idf.key] = inp.value;
        populateRegionFilter();
        populatePersonFilter();
        renderStageAndCompliance();
        renderBranchList();
      });
      card.appendChild(inp);
      wrap.appendChild(card);
    }

    if (!qInsp) {
      const sep = document.createElement('div');
      sep.style.cssText = 'font-size:11.5px;font-weight:700;color:var(--ink-secondary);padding:8px 2px 0;text-transform:uppercase;letter-spacing:0.03em;';
      sep.textContent = 'Statü & Mimari Ölçüler';
      wrap.appendChild(sep);
    }
  }

  const groupFilter = {
    mimari: ['statu', 'mimari'],
    kacis: ['kacis'],
    sistem: ['mekanik', 'elektrik'],
  }[state.inspectorTab] || ['mimari'];

  // Arama varsa tüm sekmelerdeki alanlarda ara; yoksa sadece aktif sekme
  const fields = qInsp
    ? EXCEL_COLUMNS.filter((c) => c.group && (c.label.toLocaleLowerCase('tr').includes(qInsp) || c.col.toLocaleLowerCase('tr') === qInsp))
    : EXCEL_COLUMNS.filter((c) => groupFilter.includes(c.group));

  if (qInsp && fields.length === 0 && matchedIdentity.length === 0) {
    body.innerHTML = `<div class="empty-state-box"><strong>Sonuç bulunamadı</strong><span>"${state.inspectorSearch}" ile eşleşen bir alan yok.</span></div>`;
    return;
  }

  for (const f of fields) {
    const isHighlight = state.activeHotspot && f.hotspot === state.activeHotspot;
    const isExempt = isSube && f.mustakilOnly;

    const card = document.createElement('div');
    card.className = `field-card${isHighlight ? ' highlight' : ''}${isExempt ? ' exempt' : ''}`;
    card.dataset.key = f.key;

    const labelRow = document.createElement('div');
    labelRow.className = 'field-label-row';
    labelRow.innerHTML = `
      <label class="field-label" for="inp_${f.key}">${f.label}</label>
      <span class="field-col-tag">${f.col}</span>
    `;
    card.appendChild(labelRow);

    const ctrl = document.createElement('div');
    ctrl.className = 'field-control';
    const val = b[f.key] ?? '';

    if (f.type === 'select') {
      const sel = document.createElement('select');
      sel.id = `inp_${f.key}`;
      sel.className = 'field-select';
      const opts = DROPDOWNS[f.options] || [];
      sel.innerHTML = `<option value="">Seçiniz...</option>` +
        opts.map((o) => `<option value="${o}" ${val === o ? 'selected' : ''}>${o}</option>`).join('');
      sel.addEventListener('change', () => {
        b[f.key] = sel.value;
        scene3d?.notifyActivity();
        renderStageAndCompliance();
        renderBranchList();
        if (f.key === 'sorumlulukTipi') renderInspector();
      });
      ctrl.appendChild(sel);
      card.appendChild(ctrl);
    } else if (f.type === 'textarea') {
      const ta = document.createElement('textarea');
      ta.id = `inp_${f.key}`;
      ta.className = 'field-textarea';
      ta.rows = 3;
      ta.value = val;
      ta.placeholder = 'Madde bazlı notlar...';
      ta.addEventListener('input', () => {
        b[f.key] = ta.value;
      });
      ctrl.appendChild(ta);
      card.appendChild(ctrl);
    } else if (f.type === 'number') {
      const inp = document.createElement('input');
      inp.id = `inp_${f.key}`;
      inp.type = 'number';
      inp.className = 'field-input';
      if (f.min !== undefined) inp.min = f.min;
      if (f.max !== undefined) inp.max = f.max;
      if (f.step !== undefined) inp.step = f.step;
      inp.value = val;
      inp.addEventListener('input', () => {
        b[f.key] = inp.value === '' ? '' : Number(inp.value);
        scene3d?.notifyActivity();
        renderStageAndCompliance();
        renderBranchList();
      });
      ctrl.appendChild(inp);
      if (f.unit) {
        const u = document.createElement('span');
        u.className = 'field-unit';
        u.textContent = f.unit;
        ctrl.appendChild(u);
      }
      card.appendChild(ctrl);

      if (['binaYuksekligi', 'yapiYuksekligi', 'kapiGenisligi', 'kapiYuksekligi', 'koridorGenisligi', 'merdivenGenisligi', 'kacisMesafesi', 'cikmazKoridor', 'toplamKatSayisi', 'bodrumKatSayisi'].includes(f.key)) {
        const range = document.createElement('input');
        range.type = 'range';
        range.className = 'field-range';
        const sliderMax = {
          binaYuksekligi: 70, yapiYuksekligi: 80, kapiGenisligi: 200, kapiYuksekligi: 260,
          koridorGenisligi: 260, merdivenGenisligi: 220, kacisMesafesi: 90, cikmazKoridor: 35,
          toplamKatSayisi: 20, bodrumKatSayisi: 6,
        }[f.key];
        const sliderMin = {
          kapiGenisligi: 60, kapiYuksekligi: 170, koridorGenisligi: 70, merdivenGenisligi: 50, toplamKatSayisi: 1,
        }[f.key] ?? 0;
        range.min = sliderMin;
        range.max = sliderMax;
        range.step = f.step || 1;
        range.value = val || sliderMin;
        range.addEventListener('input', () => {
          const v = Number(range.value);
          inp.value = v;
          b[f.key] = v;
          scene3d?.notifyActivity();
          renderStageAndCompliance();
          renderBranchList();
        });
        card.appendChild(range);
      }
    } else {
      const inp = document.createElement('input');
      inp.id = `inp_${f.key}`;
      inp.type = 'text';
      inp.className = 'field-input';
      inp.value = val;
      if (f.placeholder) inp.placeholder = f.placeholder;
      inp.addEventListener('input', () => {
        b[f.key] = inp.value;
        renderStageAndCompliance();
      });
      ctrl.appendChild(inp);
      card.appendChild(ctrl);
    }

    if (isExempt) {
      const note = document.createElement('div');
      note.className = 'field-note';
      note.textContent = 'Bağımsız bölüm (Şube) seçili olduğu için bina geneli sistemden muaf.';
      card.appendChild(note);
    }

    wrap.appendChild(card);
  }

  body.innerHTML = '';
  body.appendChild(wrap);

  if (state.activeHotspot) {
    wrap.querySelector('.field-card.highlight')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }
}

function renderTableView() {
  filterInventory();
  updateFilterAlert();

  let totalFilled = 0;
  let ok07 = 0;
  let ok26Gap = 0;
  let ok26Legal = 0;

  const evals = state.filtered.map((b) => {
    const evGap = evaluateBuilding(b, 'gap');
    const evLegal = evaluateBuilding(b, 'legal');
    if (evGap.filled) {
      totalFilled++;
      if (evGap.status2007 === 'UYGUN') ok07++;
      if (evGap.status2026 === 'UYGUN') ok26Gap++;
      if (evLegal.status2026 === 'UYGUN') ok26Legal++;
    }
    return { b, evGap, evLegal };
  });

  $('#kpiTotal').textContent = state.filtered.length.toLocaleString('tr-TR');
  $('#kpiFilled').textContent = totalFilled.toLocaleString('tr-TR');
  $('#kpiOk07').textContent = ok07.toLocaleString('tr-TR');
  $('#kpiOk26Gap').textContent = ok26Gap.toLocaleString('tr-TR');
  $('#kpiOk26Legal').textContent = ok26Legal.toLocaleString('tr-TR');

  const tbody = $('#invTableBody');
  if (evals.length === 0) {
    tbody.innerHTML = `<tr><td colspan="10" style="text-align:center;padding:30px;color:var(--ink-secondary);">Gösterilecek kayıt yok. Excel dosyanızı içe aktarın veya filtreyi temizleyin.</td></tr>`;
    return;
  }

  tbody.innerHTML = evals
    .slice(0, 250)
    .map(({ b, evGap, evLegal }, i) => {
      const c07 = !evGap.filled ? 'neutral' : evGap.status2007 === 'UYGUN' ? 'ok' : 'fail';
      const cGap = !evGap.filled ? 'neutral' : evGap.status2026 === 'UYGUN' ? 'ok' : 'fail';
      const cLeg = !evLegal.filled ? 'neutral' : evLegal.status2026 === 'UYGUN' ? 'ok' : 'fail';
      const activeEv = state.mode === 'legal' ? evLegal : evGap;
      return `
        <tr data-idx="${state.inventory.indexOf(b)}">
          <td>${i + 1}</td>
          <td><strong>${b.subeKodu || '-'}</strong></td>
          <td>${getDisplayName(b)}</td>
          <td>${b.bolge || '-'}</td>
          <td>${b.tur || '-'}</td>
          <td>${evGap.derived.tabiStatu}</td>
          <td><span class="pill ${c07}">${evGap.status2007}</span></td>
          <td><span class="pill ${cGap}">${evGap.status2026}</span></td>
          <td><span class="pill ${cLeg}">${evLegal.status2026}</span></td>
          <td>${activeEv.summaryText}</td>
        </tr>
      `;
    })
    .join('');

  tbody.querySelectorAll('tr[data-idx]').forEach((tr) => {
    tr.addEventListener('click', () => {
      const idx = Number(tr.dataset.idx);
      if (idx >= 0) {
        state.selectedIndex = idx;
        setView('studio');
      }
    });
  });
}

function setView(view) {
  withViewTransition(() => {
    state.view = view;
    $$('#viewSwitch button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.view === view ? 'true' : 'false'));
    $('#studioView').classList.toggle('hidden', view !== 'studio');
    $('#tableView').classList.toggle('hidden', view !== 'table');
    if (view === 'table') renderTableView();
    else renderAll();
  });
}

function handleHotspotSelect(hotspotId) {
  state.activeHotspot = hotspotId;
  const tabMap = {
    height: 'mimari', area: 'mimari', basement: 'mimari',
    door: 'kacis', corridor: 'kacis', escape: 'kacis', stairs: 'kacis', ramp: 'kacis',
    extinguisher: 'sistem', sprinkler: 'sistem', roof: 'sistem',
  };
  state.inspectorTab = tabMap[hotspotId] || 'mimari';
  renderInspector();
}

function renderAll() {
  renderBranchList();
  renderStageAndCompliance();
  renderInspector();
  if (state.view === 'table') renderTableView();
}

function bindEvents() {
  // Mode switch
  $$('#modeSwitch button').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.mode = btn.dataset.mode;
      $$('#modeSwitch button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.mode === state.mode ? 'true' : 'false'));
      renderAll();
      showToast(state.mode === 'legal' ? '2026 Hukuki Muafiyet (Md. 141) modu etkin.' : '2026 Gap modu etkin.');
    });
  });

  // View switch
  $$('#viewSwitch button').forEach((btn) => {
    btn.addEventListener('click', () => setView(btn.dataset.view));
  });

  // Edit mode toggle
  $('#editModeBtn').addEventListener('click', () => {
    state.editMode = !state.editMode;
    $('#editModeBtn').setAttribute('aria-pressed', String(state.editMode));
    $('#editModeBtn').classList.toggle('btn-edit-active', state.editMode);
    $('#editBar').classList.toggle('hidden', !state.editMode);
    if (state.editMode) state.inspectorTab = 'mimari';
    renderInspector();
    showToast(state.editMode ? 'Düzenleme Modu açıldı: Kimlik düzenleyebilir, kayıt ekleyip silebilirsiniz.' : 'Düzenleme Modu kapatıldı.');
  });

  // Add new record
  $('#addRowBtn').addEventListener('click', () => {
    const nextNo = state.inventory.length + 1;
    const newItem = {
      rowIndex: 4 + nextNo,
      siraNo: nextNo,
      subeKodu: `YENI-${nextNo}`,
      subeAdi: `Yeni Şube ${nextNo}`,
      binaAdi: `Yeni Bina ${nextNo}`,
      tur: 'Şube',
      bolge: '',
      yonetici: '',
      mimariProjeYoneticisi: '',
      mimar: '',
      insMimTekniker: '',
      insaatMuh: '',
      elkMuh: '',
      makineMuh: '',
      makineTekniker: '',
      elkTekniker: '',
      mulkiyet: 'Kiralık',
    };
    state.inventory.unshift(newItem);
    state.selectedIndex = 0;
    state.inspectorTab = 'mimari';
    populateRegionFilter();
    populatePersonFilter();
    renderAll();
    showToast('Yeni kayıt eklendi. Sağ panelden bilgilerini düzenleyebilirsiniz.');
  });

  // Delete selected record
  $('#deleteRowBtn').addEventListener('click', () => {
    const cur = getSelected();
    if (!cur) return;
    if (!confirm(`"${getDisplayName(cur)}" kaydını listeden silmek istediğinize emin misiniz?`)) return;
    state.inventory.splice(state.selectedIndex, 1);
    state.selectedIndex = state.inventory.length ? Math.min(state.selectedIndex, state.inventory.length - 1) : -1;
    populateRegionFilter();
    populatePersonFilter();
    renderAll();
    showToast('Kayıt silindi.');
  });

  // Filters
  $('#searchInput').addEventListener('input', (e) => {
    state.search = e.target.value;
    renderBranchList();
    if (state.view === 'table') renderTableView();
  });
  $('#regionFilter').addEventListener('change', (e) => {
    state.regionFilter = e.target.value;
    renderBranchList();
    if (state.view === 'table') renderTableView();
  });
  $('#statusFilter').addEventListener('change', (e) => {
    state.statusFilter = e.target.value;
    renderBranchList();
    if (state.view === 'table') renderTableView();
  });
  $('#personFilter').addEventListener('change', (e) => {
    state.personFilter = e.target.value;
    renderBranchList();
    if (state.view === 'table') renderTableView();
  });

  // Clear all filters
  $('#clearFiltersBtn').addEventListener('click', () => {
    state.search = '';
    state.regionFilter = '';
    state.statusFilter = '';
    state.personFilter = '';
    $('#searchInput').value = '';
    $('#regionFilter').value = '';
    $('#statusFilter').value = '';
    $('#personFilter').value = '';
    renderBranchList();
    if (state.view === 'table') renderTableView();
    showToast('Tüm filtreler temizlendi.');
  });

  // Inspector tabs & search
  $$('.inspector-tabs button').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.inspectorTab = btn.dataset.tab;
      state.activeHotspot = null;
      scene3d?.setActiveHotspot(null);
      renderInspector();
    });
  });

  $('#inspectorSearch').addEventListener('input', (e) => {
    state.inspectorSearch = e.target.value;
    renderInspector();
  });

  // 3D Camera HUD
  $$('[data-cam]').forEach((btn) => {
    btn.addEventListener('click', () => {
      $$('[data-cam]').forEach((b) => b.setAttribute('aria-pressed', b === btn ? 'true' : 'false'));
      scene3d?.setCameraPreset(btn.dataset.cam);
      if (btn.dataset.cam === 'section') {
        $('#xrayBtn').setAttribute('aria-pressed', 'true');
      }
    });
  });

  $('#xrayBtn').addEventListener('click', () => {
    const next = $('#xrayBtn').getAttribute('aria-pressed') !== 'true';
    $('#xrayBtn').setAttribute('aria-pressed', String(next));
    scene3d?.setXray(next);
  });

  // Native <dialog> Excel Import modal
  const importDialog = $('#importDialog');
  $('#openImportBtn').addEventListener('click', () => importDialog.showModal());
  $('#closeImportBtn').addEventListener('click', () => importDialog.close());

  // Native <dialog> KVKK & Privacy modal
  const kvkkDialog = $('#kvkkDialog');
  $('#openKvkkBtn')?.addEventListener('click', () => kvkkDialog.showModal());
  $('#closeKvkkBtn')?.addEventListener('click', () => kvkkDialog.close());
  $('#ackKvkkBtn')?.addEventListener('click', () => kvkkDialog.close());

  const dropzone = $('#dropzone');
  const fileInput = $('#excelFileInput');

  const processFile = async (file) => {
    if (!file) return;
    if (state.inventory.length > 0) {
      const ok = confirm(
        'Yeni bir Excel dosyası içe aktarıldığında mevcut tüm veriler ve yapılan değişiklikler silinecek, yalnızca bu dosyanın verileri yüklenecektir.\n\nDevam etmek istiyor musunuz?'
      );
      if (!ok) {
        fileInput.value = '';
        return;
      }
    }
    try {
      showToast('Excel okunuyor...');
      const { rows, buffer, fileName } = await importExcelFile(file);
      // Tüm mevcut verileri ve filtreleri sıfırla, sadece yeni Excel verisini yükle
      state.inventory = rows;
      state.filtered = [];
      state.importedBuffer = buffer;
      state.importedFileName = fileName;
      state.selectedIndex = rows.length > 0 ? 0 : -1;
      state.activeHotspot = null;
      state.search = '';
      state.regionFilter = '';
      state.statusFilter = '';
      state.personFilter = '';
      state.inspectorSearch = '';
      $('#searchInput').value = '';
      $('#regionFilter').value = '';
      $('#statusFilter').value = '';
      $('#personFilter').value = '';
      $('#inspectorSearch').value = '';
      fileInput.value = '';

      populateRegionFilter();
      populatePersonFilter();
      renderAll();
      importDialog.close();
      showToast(`Mevcut veriler sıfırlandı · ${fileName} yüklendi (${rows.length} kayıt).`);
    } catch (err) {
      fileInput.value = '';
      showToast(`Hata: ${err.message}`);
    }
  };

  dropzone.addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', (e) => processFile(e.target.files[0]));
  dropzone.addEventListener('dragover', (e) => {
    e.preventDefault();
    dropzone.classList.add('dragover');
  });
  dropzone.addEventListener('dragleave', () => dropzone.classList.remove('dragover'));
  dropzone.addEventListener('drop', (e) => {
    e.preventDefault();
    dropzone.classList.remove('dragover');
    processFile(e.dataTransfer.files[0]);
  });

  // Export Excel
  $('#exportBtn').addEventListener('click', async () => {
    try {
      showToast('Excel dosyası hazırlanıyor...');
      const outName = state.importedFileName
        ? state.importedFileName.replace(/\.xlsx$/i, '_Duzeltilmis.xlsx')
        : 'Yangin_Degerlendirme_v9_Duzeltilmis.xlsx';
      await exportExcelFile(state.inventory, state.importedBuffer, outName);
      showToast(`${outName} indirildi.`);
    } catch (err) {
      showToast(`Export hatası: ${err.message}`);
    }
  });
}

function init() {
  bindEvents();
  scene3d = new BuildingScene3D(
    $('#canvas3d'),
    $('#hotspotsLayer'),
    handleHotspotSelect,
    () => {
      $$('[data-cam]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.cam === 'iso' ? 'true' : 'false'));
    }
  );
  // Başlangıçta hiçbir hassas veri yüklü değil; tamamen boş başlar
  populateRegionFilter();
  populatePersonFilter();
  renderAll();
}

init();
