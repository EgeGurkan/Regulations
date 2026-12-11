/**
 * Yangın Yönetmeliği Kural Motoru (Büro Binaları Sınıfı)
 * Resmi 19.12.2007 ve 27.11.2026 Yönetmelikleri — Düzeltilmiş Kurallar
 */

const num = (v) => {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(String(v).replace(',', '.'));
  return Number.isFinite(n) ? n : null;
};

const n0 = (v) => num(v) ?? 0;

export function hasTechnicalData(b) {
  return Boolean(
    b.sorumlulukTipi ||
    num(b.toplamKapaliAlan) !== null ||
    num(b.binaYuksekligi) !== null ||
    num(b.kapiGenisligi) !== null ||
    num(b.koridorGenisligi) !== null
  );
}

export function computeDerived(b) {
  let refYear = null;
  if (b.calismaRuhsatiVar === 'Var' && num(b.calismaRuhsatiYili)) {
    refYear = num(b.calismaRuhsatiYili);
  } else if (b.calismaRuhsatiVar === 'Yok' && b.ruhsatBasvuruTarihi) {
    const m = String(b.ruhsatBasvuruTarihi).trim().match(/(\d{4})$/);
    if (m) refYear = Number(m[1]);
  }
  if (refYear === null && num(b.yapimYili)) {
    refYear = num(b.yapimYili);
  }

  const is2007Oncesi = refYear !== null ? refYear < 2008 : false;
  const tabiStatu =
    refYear === null
      ? 'Belirlenmedi'
      : is2007Oncesi
      ? '2007 Öncesi (Mevcut Bina)'
      : '2007 Sonrası (Standart Bina)';

  const ab = num(b.enBuyukKatAlan);
  const aa = num(b.toplamKapaliAlan);
  const katKullanici = ab !== null && ab > 0 ? Math.ceil(ab / 10) : 0;
  const toplamKullanici = aa !== null && aa > 0 ? Math.ceil(aa / 10) : 0;

  const minTup = Math.max(1, Math.ceil(n0(b.toplamKapaliAlan) / 500)) + (n0(b.kazanDairesiAlani) > 0 ? 1 : 0);

  return {
    refYear,
    is2007Oncesi,
    tabiStatu,
    katKullanici,
    toplamKullanici,
    minTup,
  };
}

export function evaluateBuilding(b, mode = 'gap') {
  const derived = computeDerived(b);
  const filled = hasTechnicalData(b);

  if (!filled) {
    return {
      filled: false,
      derived,
      mode,
      status2007: 'VERİ BEKLENİYOR',
      status2026: 'VERİ BEKLENİYOR',
      failCount2007: 0,
      failCount2026: 0,
      summaryText: 'Henüz ölçüm girilmedi',
      categories: [],
      issues2007: [],
      issues2026: [],
      exempt2026: false,
      hotspotStatus: {},
    };
  }

  const isSube = b.sorumlulukTipi === 'Bina İçi Bağımsız Bölüm (Şube)';
  const isMevcut = derived.is2007Oncesi;
  const BV = derived.katKullanici;
  const BW = derived.toplamKullanici;

  const X = n0(b.binaYuksekligi);
  const Y = n0(b.yapiYuksekligi);
  const Z = n0(b.merdivenEviYuksekligi);
  const AA = n0(b.toplamKapaliAlan);
  const AB = n0(b.enBuyukKatAlan);
  const AC = n0(b.binaOturmaAlani);
  const AD = n0(b.toplamKatSayisi) || 1;
  const AE = n0(b.bodrumKatSayisi);
  const AF = n0(b.kapaliOtoparkAlani);
  const AG = n0(b.kazanDairesiAlani);
  const AH = n0(b.bagimsizCikisSayisi) || 1;
  const AI = n0(b.kacisMesafesi);
  const AJ = n0(b.cikmazKoridor);
  const AK = n0(b.merdivenGenisligi);
  const AL = n0(b.koridorGenisligi);
  const AM = n0(b.kapiGenisligi);
  const AN = n0(b.kapiYuksekligi);
  const AO = n0(b.rampaEgimi);
  const AP = n0(b.rampaSahanlik);
  const AV = n0(b.sondurucuSayisi);
  const hasSprinkler = b.sprinkler === 'Var';
  const isHighRise = X > 21.5 || Y > 30.5;

  const zemin25mIstisna = AD <= 2 && AE <= 1 && Y < 21.5 && BV < 50;

  const maxEscape =
    AH >= 2
      ? hasSprinkler ? 75 : 45
      : hasSprinkler ? 30 : zemin25mIstisna ? 25 : 15;
  const maxDeadEnd = hasSprinkler ? 20 : 15;

  const c1_escapeFail = AI > maxEscape;
  const c1_deadEndFail = AJ > maxDeadEnd;
  const cat1_07 = [];
  const cat1_26 = [];
  if (c1_escapeFail) {
    const msg = `Kaçış mesafesi (${AI} m) sınırı (${maxEscape} m) aşıyor`;
    cat1_07.push(`${msg} (2007 Ek-5/B${zemin25mIstisna ? ', Md.147/6' : ''}).`);
    cat1_26.push(`${msg} (2026 Ek-6${zemin25mIstisna ? ', Md.32/4' : ''}).`);
  }
  if (c1_deadEndFail) {
    const msg = `Çıkmaz koridor (${AJ} m) sınırı (${maxDeadEnd} m) aşıyor`;
    cat1_07.push(`${msg} (2007 Ek-5/B).`);
    cat1_26.push(`${msg} (2026 Ek-6).`);
  }

  const reqExit07 =
    BV > 1000 ? 4
    : BV > (isMevcut ? 600 : 500) ? 3
    : (BV > (isMevcut ? 60 : 50) || !(Y < 21.5 && BV < 50 && AI <= maxEscape)) ? 2
    : 1;
  const reqExit26 =
    BV > 1000 ? 4
    : BV > 500 ? 3
    : (BV >= 50 || !(Y < 21.5 && BV < 50 && AI <= maxEscape)) ? 2
    : 1;

  const minStair07 = isMevcut
    ? (BV > 60 ? 70 : 60)
    : isHighRise ? 120
    : BV > 2000 ? 200
    : BV > 500 ? 150
    : BV >= 50 ? 100 : 80;
  const minStair26 = isHighRise ? 120 : 100;

  const minCorridor07 = 110;
  const minCorridor26 = 120;
  const minDoorW07 = isMevcut ? 70 : 80;
  const minDoorW26 = 90;
  const minDoorH07 = isMevcut ? 190 : 200;
  const minDoorH26 = 210;

  const cat2_07 = [];
  const cat2_26 = [];
  if (AH < reqExit07) cat2_07.push(`Bağımsız çıkış sayısı yetersiz: ${AH} mevcut, en az ${reqExit07} gerekli (2007 Md.39, 52${isMevcut ? ', 150' : ''}).`);
  if (AH < reqExit26) cat2_26.push(`Bağımsız çıkış sayısı yetersiz: ${AH} mevcut, en az ${reqExit26} gerekli (2026 Md.39, 52).`);

  if (AD > 1 && AK < minStair07) cat2_07.push(`Merdiven genişliği yetersiz: ${AK} cm, en az ${minStair07} cm olmalı (2007 Md.33${isMevcut ? ', 148' : ''}).`);
  if (AD > 1 && AK < minStair26) cat2_26.push(`Merdiven genişliği yetersiz: ${AK} cm, en az ${minStair26} cm olmalı (2026 Md.33/4).`);

  if (AL < minCorridor07) cat2_07.push(`Koridor genişliği yetersiz: ${AL} cm, en az ${minCorridor07} cm olmalı (2007 Md.33/1).`);
  if (AL < minCorridor26) cat2_26.push(`Koridor genişliği yetersiz: ${AL} cm, en az ${minCorridor26} cm olmalı (2026 Md.33/3).`);

  if (AM < minDoorW07) cat2_07.push(`Çıkış kapısı genişliği yetersiz: ${AM} cm, en az ${minDoorW07} cm olmalı (2007 Md.47/1).`);
  if (AM < minDoorW26) cat2_26.push(`Çıkış kapısı genişliği yetersiz: ${AM} cm, en az ${minDoorW26} cm olmalı (2026 Md.47/1).`);

  if (AN < minDoorH07) cat2_07.push(`Çıkış kapısı yüksekliği yetersiz: ${AN} cm, en az ${minDoorH07} cm olmalı (2007 Md.47/1).`);
  if (AN < minDoorH26) cat2_26.push(`Çıkış kapısı yüksekliği yetersiz: ${AN} cm, en az ${minDoorH26} cm olmalı (2026 Md.47/1).`);

  const cat3_07 = [];
  const cat3_26 = [];
  const reqSprink07 = !isSube && (isMevcut ? (Y > 51.5 || AF > 1000) : (Y > 30.5 || AF > 600));
  const reqSprink26 = !isSube && (Y > 30.5 || AF > 300);
  if (reqSprink07 && !hasSprinkler) {
    cat3_07.push(`Otomatik yağmurlama (Sprinkler) sistemi zorunlu (2007 ${isMevcut ? 'Md.165: >51,5m / Otopark >1000m²' : 'Md.96: >30,5m / Otopark >600m²'}).`);
  }
  if (reqSprink26 && !hasSprinkler) {
    cat3_26.push(`Otomatik yağmurlama (Sprinkler) sistemi zorunlu (2026 Md.98/2: Yapı >30,5m veya Otopark >300m²).`);
  }

  const cat4_07 = [];
  const cat4_26 = [];
  if ((Y > 30.5 || AA > 5000) && b.otomatikAlgilama !== 'Var') {
    cat4_07.push(`Otomatik yangın algılama sistemi zorunlu (2007 Ek-7: Yapı >30,5m veya Alan >5000m²).`);
  }
  if ((Y > 15.5 || AA > 1000 || AF > 300) && b.otomatikAlgilama !== 'Var') {
    cat4_26.push(`Otomatik yangın algılama sistemi zorunlu (2026 Ek-8: Yapı >15,5m, Alan >1000m² veya Otopark >300m²).`);
  }
  if (((AB > 400 && AD >= 2) || AD > 4 || isHighRise) && b.uyariButonuSiren !== 'Var') {
    cat4_07.push(`Yangın uyarı butonu ve siren zorunlu (2007 Md.75/2).`);
  }
  if ((AB > 400 || Y > 12.5) && b.uyariButonuSiren !== 'Var') {
    cat4_26.push(`Yangın uyarı butonu ve siren zorunlu (2026 Md.76/2: Kat >400m² veya Yapı >12,5m).`);
  }
  if (b.panelBaglantisi === 'Hayır') {
    cat4_07.push(`Sprinkler / Gazlı söndürme / Basınçlandırma yangın paneline bağlı olmalı (2007 Md.78-80).`);
    cat4_26.push(`Sprinkler / Gazlı söndürme / Basınçlandırma yangın paneline bağlı olmalı (2026 Md.79-81).`);
  }

  const cat5_07 = [];
  const cat5_26 = [];
  if (!isSube) {
    if ((AA > 5000 || BW > 1000 || Y > 51.5) && b.acilAnons !== 'Var') {
      cat5_07.push(`Acil anons (sesli tahliye) sistemi zorunlu (2007 Md.81/7).`);
      cat5_26.push(`Acil anons (sesli tahliye) sistemi zorunlu (2026 Md.82/7).`);
    }
    const reqDolap07 = isMevcut ? isHighRise : (isHighRise || AF > 600 || AG > 100);
    const reqDolap26 = isHighRise || AA > 1000 || AF > 300 || AG > 100;
    if (reqDolap07 && b.yanginDolabi !== 'Var') cat5_07.push(`Yangın dolabı ve sabit boru tesisatı zorunlu (2007 Md.94/1-b${isMevcut ? ', 164' : ''}).`);
    if (reqDolap26 && b.yanginDolabi !== 'Var') cat5_26.push(`Yangın dolabı ve sabit boru tesisatı zorunlu (2026 Md.96/1-b).`);

    const reqSuAlma07 = isMevcut ? (isHighRise || AF > 1000) : (isHighRise || AF > 600);
    const reqSuAlma26 = isHighRise || AB > 1000 || AF > 300;
    if (reqSuAlma07 && b.itfaiyeSuAlma !== 'Var') cat5_07.push(`İtfaiye su alma ağzı zorunlu (2007 Md.94/1-a).`);
    if (reqSuAlma26 && b.itfaiyeSuAlma !== 'Var') cat5_26.push(`İtfaiye su alma ağzı zorunlu (2026 Md.96/1-a).`);

    const hasWet07 = reqDolap07 || reqSprink07 || b.yanginDolabi === 'Var' || hasSprinkler;
    const reqSuVerme07 = isMevcut ? (reqDolap07 && AB > 2000) : (hasWet07 && (isHighRise || AC > 1000));
    const reqSuVerme26 = reqDolap26 || reqSprink26 || b.yanginDolabi === 'Var' || hasSprinkler;
    if (reqSuVerme07 && b.itfaiyeSuVerme !== 'Var') cat5_07.push(`Dış itfaiye su verme bağlantısı zorunlu (2007 Md.97${isMevcut ? ', 166' : ''}).`);
    if (reqSuVerme26 && b.itfaiyeSuVerme !== 'Var') cat5_26.push(`Dış itfaiye su verme bağlantısı zorunlu (2026 Md.99/1).`);
  }

  const cat6_07 = [];
  const cat6_26 = [];
  if (!isSube) {
    if (!isMevcut && Y > 51.5 && b.yanginGuvenlikHolu !== 'Var') {
      cat6_07.push(`Yangın güvenlik holü zorunlu (2007 Md.34/7: Yapı >51,5m).`);
    }
    if ((Z > 30.5 || Y > 30.5) && b.yanginGuvenlikHolu !== 'Var') {
      cat6_26.push(`Yangın güvenlik holü zorunlu (2026 Md.34/3: Merdiven evi / Yapı >30,5m).`);
    }
    const reqPres07 = isMevcut ? (Z > 51.5 || AE > 4) : (Z > 30.5 || AE > 4);
    if (reqPres07 && b.merdivenBasinclandirma !== 'Var') {
      cat6_07.push(`Merdiven basınçlandırma sistemi zorunlu (2007 ${isMevcut ? 'Md.163: >51,5m' : 'Md.89: >30,5m'} veya Bodrum >4).`);
    }
    if ((Z > 21.5 || AE > 4) && b.merdivenBasinclandirma !== 'Var') {
      cat6_26.push(`Merdiven basınçlandırma sistemi zorunlu (2026 Md.90: Merdiven evi >21,5m veya Bodrum >4).`);
    }
    if ((Y > 51.5 || AF > 2000) && b.mekanikDumanTahliye !== 'Var') {
      cat6_07.push(`Duman tahliye sistemi zorunlu (2007: Yapı >51,5m veya Otopark >2000m²).`);
    }
    if ((Y > 51.5 || AF > 1000) && b.mekanikDumanTahliye !== 'Var') {
      cat6_26.push(`Duman tahliye sistemi zorunlu (2026 Md.60/8, 88/11: Yapı >51,5m veya Otopark >1000m²).`);
    }
    if (!isMevcut && Y > 51.5 && b.acilAsansor !== 'Var') {
      cat6_07.push(`Acil durum (itfaiyeci) asansörü zorunlu (2007 Md.63/2: Yapı >51,5m).`);
    }
    if (Y > 30.5 && b.acilAsansor !== 'Var') {
      cat6_26.push(`Acil durum (itfaiyeci) asansörü zorunlu (2026 Md.63/2: Yapı >30,5m).`);
    }
    if (b.siginakDumanTahliye === 'Yok') {
      cat6_07.push(`100 m² üstü sığınakta duman tahliyesi zorunlu.`);
      cat6_26.push(`100 m² üstü sığınakta duman tahliyesi zorunlu (2026 Md.59).`);
    }
  }

  const cat7_07 = [];
  const cat7_26 = [];
  if ((isHighRise || BW > 200 || AH >= 2 || AF > 0) && b.acilAydinlatma !== 'Var') {
    cat7_07.push(`Acil durum aydınlatma ve yönlendirme zorunlu (2007 Md.72-73).`);
  }
  if (b.acilAydinlatma !== 'Var') {
    cat7_26.push(`Acil durum aydınlatma ve yönlendirme tüm işyerlerinde zorunlu (2026 Md.73-74).`);
  }
  if ((AD > 1 || BV > 100) && b.yanginKapilari !== 'Var') {
    cat7_07.push(`60/90 dk dayanıklı yangın kapısı zorunlu (2007 Md.47/3).`);
  }
  if ((AD > 1 || AE >= 1 || Y > 21.5) && b.yanginKapilari !== 'Var') {
    cat7_26.push(`Kaçış merdiveni ve yangın güvenlik holü kapıları 60/90 dk yangın kapısı olmalı (2026 Md.47/3).`);
  }
  if (BV > 50 && b.kapiYonuDisari === 'Hayır') {
    cat7_07.push(`50+ kişi mekanda çıkış kapıları dışarı (kaçış yönüne) açılmalı (2007 Md.47/2).`);
    cat7_26.push(`50+ kişi mekanda çıkış kapıları dışarı (kaçış yönüne) açılmalı (2026 Md.47/2).`);
  }
  if (BV > 100 && b.panikBar === 'Hayır') {
    cat7_07.push(`Katta 100+ kişi bulunduğundan panik bar zorunlu (2007 Md.47/5).`);
  }
  if (b.panikBar !== 'Evet') {
    cat7_26.push(`Son çıkış ve kaçış yolu kapılarında panik bar/kolu zorunlu (2026 Md.47/5).`);
  }
  if (AB > 2000 && b.tahliyeProjesi !== 'Var') {
    cat7_07.push(`Kat alanı >2000 m² olduğundan ayrı tahliye projesi zorunlu (2007 Md.6/4).`);
  }
  if ((AB > 1000 || Y > 21.5) && b.tahliyeProjesi !== 'Var') {
    cat7_26.push(`Kat alanı >1000 m² veya Yapı yüksekliği >21,5 m olduğundan ayrı tahliye projesi zorunlu (2026 Md.5/9).`);
  }
  if (AO > 0) {
    if (AO > 10 || (AP > 0 && AP < AK)) {
      cat7_07.push(`Kaçış rampası eğimi <= %10 ve sahanlık >= merdiven genişliği olmalı (2007 Md.44).`);
    }
    if (AO > 8 || (AP > 0 && AP < 150)) {
      cat7_26.push(`Kaçış rampası eğimi <= %8 ve sahanlık >= 150 cm olmalı (2026 Md.44/1).`);
    }
  }

  const cat8_07 = [];
  const cat8_26 = [];
  if (AV < derived.minTup) {
    const msg = `6 kg yangın söndürücü sayısı yetersiz: ${AV} mevcut, en az ${derived.minTup} adet olmalı`;
    cat8_07.push(`${msg} (2007 Md.99/2).`);
    cat8_26.push(`${msg} (2026 Md.101/1).`);
  }
  if (b.tupYerlesimUygun === 'Hayır') {
    cat8_07.push(`Yangın tüpleri görünür, erişilebilir, ısıtıcılardan uzak ve işaretli olmalı (2007 Md.99/4).`);
    cat8_26.push(`Yangın tüpleri görünür, erişilebilir, ısıtıcılardan uzak ve işaretli olmalı (2026 Md.101/4).`);
  }
  if (b.tupAskiDurumu && b.tupAskiDurumu !== 'Askıda <=90 cm') {
    cat8_07.push(`Yangın tüpü yerde duramaz ve <=90 cm yüksekliğe asılmalı (2007 Md.99/5).`);
    cat8_26.push(`Yangın tüpü yerde duramaz; alt kısmı en fazla 90 cm (<=90 cm) yüksekliğe asılmalı (2026 Md.101/5).`);
  }
  if (!isSube && b.kazanDairesiTedbir === 'Uygun Değil') {
    cat8_07.push(`Kazan dairesi ve doğalgaz güvenlik tedbirleri eksik (2007 Md.112).`);
    cat8_26.push(`Kazan dairesi ve doğalgaz güvenlik tedbirleri eksik (2026 Md.114).`);
  }
  if (b.mutfaktaDogalgaz === 'Var') {
    const bh = String(b.mutfakDavlumbaz || '');
    if (bh.startsWith('100+') && bh.endsWith('Yok')) {
      cat8_07.push(`100+ kişilik doğalgazlı mutfakta otomatik davlumbaz söndürme zorunlu (2007 Md.57/1).`);
    }
    if ((bh.startsWith('100+') || bh.startsWith('50-100')) && bh.endsWith('Yok')) {
      cat8_26.push(`50+ kişilik doğalgazlı mutfakta otomatik davlumbaz söndürme zorunlu (2026 Md.57/1).`);
    }
  }
  if (b.anaPanoSondurme !== 'Var') {
    cat8_26.push(`Ana elektrik panosunda TS EN 15004 uyumlu otomatik söndürme zorunlu (2026 Md.100/7).`);
  }
  const evSarjFail = String(b.evSarj || '').includes('Eksik');
  const gesFail = String(b.gesDurumu || '').includes('Eksik');
  if (evSarjFail) cat8_26.push(`EV şarj istasyonu yangın tedbirleri eksik (2026 Md.60 & Md.141/4 — mevcut yapılarda da zorunlu).`);
  if (gesFail) cat8_26.push(`GES acil kesici / yerleşim planı / güvenlik tedbirleri eksik (2026 Md.68 & Md.141/5 — mevcut yapılarda da zorunlu).`);

  if (BW > 50 && b.ekipTatbikat !== 'Var') {
    cat8_07.push(`50+ kullanıcılı binada acil durum ekipleri ve yıllık tatbikat zorunlu (2007 Md.126, 129).`);
    cat8_26.push(`50+ kullanıcılı binada acil durum ekipleri ve tatbikat zorunlu (2026 Md.128, 131).`);
  }

  const rawCategories = [
    { id: 'cat1', name: 'Kaçış Mesafesi & Çıkmaz', issues07: cat1_07, issues26: cat1_26 },
    { id: 'cat2', name: 'Çıkışlar & Ölçüler', issues07: cat2_07, issues26: cat2_26 },
    { id: 'cat3', name: 'Sprinkler Sistemi', issues07: cat3_07, issues26: cat3_26, exemptSube: isSube },
    { id: 'cat4', name: 'Algılama & Panel', issues07: cat4_07, issues26: cat4_26 },
    { id: 'cat5', name: 'Anons, Dolap & İtfaiye', issues07: cat5_07, issues26: cat5_26, exemptSube: isSube },
    { id: 'cat6', name: 'Basınçlandırma, Hol & Duman', issues07: cat6_07, issues26: cat6_26, exemptSube: isSube },
    { id: 'cat7', name: 'Aydınlatma, Kapı & Rampa', issues07: cat7_07, issues26: cat7_26 },
    { id: 'cat8', name: 'Tüp, Pano, Kazan & EV/GES', issues07: cat8_07, issues26: cat8_26 },
  ];

  const failCount2007 = rawCategories.filter(c => c.issues07.length > 0).length;
  const status2007 = failCount2007 === 0 ? 'UYGUN' : 'UYGUN DEĞİL';

  const applyLegalExemption = mode === 'legal' && status2007 === 'UYGUN';

  const categories = rawCategories.map(c => {
    let final26 = c.issues26;
    let legalNote = null;
    if (applyLegalExemption) {
      if (c.id === 'cat8') {
        final26 = c.issues26.filter(m => m.includes('EV şarj') || m.includes('GES'));
        if (c.issues26.length > final26.length) {
          legalNote = 'Md. 141 gereği mevcut yapıda muaf (yalnızca EV/GES denetlenir)';
        }
      } else {
        if (c.issues26.length > 0) {
          legalNote = 'Md. 141 gereği 2007 uyumlu mevcut yapıda ilave tedbir istenmez';
        }
        final26 = [];
      }
    }
    return {
      ...c,
      ok07: c.issues07.length === 0,
      ok26: final26.length === 0,
      issues26Effective: final26,
      legalNote,
    };
  });

  const failCount2026 = categories.filter(c => !c.ok26).length;
  const status2026 = failCount2026 === 0 ? 'UYGUN' : 'UYGUN DEĞİL';

  const issues2007 = categories.flatMap(c => c.issues07);
  const issues2026 = categories.flatMap(c => c.issues26Effective);

  let summaryText = '';
  if (failCount2007 === 0 && failCount2026 === 0) {
    summaryText = applyLegalExemption
      ? '2007 Uygun · 2026 Md.141 Muafiyetli Uyumlu'
      : 'Her iki yönetmeliğe tam uyumlu';
  } else if (failCount2007 === 0 && failCount2026 > 0) {
    summaryText = '2007 UYGUN → 2026 Ek Tedbir Gerekli';
  } else if (failCount2026 > failCount2007) {
    summaryText = '2007 eksikleri + 2026 ek gereksinimler';
  } else {
    summaryText = 'Her iki yönetmelikte ortak eksikler';
  }

  const hotspotStatus = {
    height: (cat3_26.length || cat6_26.length) && !applyLegalExemption ? 'warn' : 'ok',
    area: derived.toplamKullanici > 0 ? 'ok' : 'neutral',
    door: (AM < minDoorW26 || AN < minDoorH26 || AH < reqExit26 || (BV > 50 && b.kapiYonuDisari === 'Hayır') || b.panikBar !== 'Evet')
      ? (AM < minDoorW07 || AN < minDoorH07 || AH < reqExit07 ? 'fail' : (applyLegalExemption ? 'ok' : 'warn'))
      : 'ok',
    corridor: (AL < minCorridor26 || c1_deadEndFail)
      ? (AL < minCorridor07 || c1_deadEndFail ? 'fail' : (applyLegalExemption ? 'ok' : 'warn'))
      : 'ok',
    escape: c1_escapeFail ? 'fail' : 'ok',
    stairs: (AD > 1 && (AK < minStair26 || cat6_26.some(m => m.includes('basınçlandırma') || m.includes('holü'))))
      ? (AK < minStair07 ? 'fail' : (applyLegalExemption ? 'ok' : 'warn'))
      : 'ok',
    ramp: AO > 0 ? (AO > 10 ? 'fail' : AO > 8 ? (applyLegalExemption ? 'ok' : 'warn') : 'ok') : 'neutral',
    extinguisher: (AV < derived.minTup || b.tupYerlesimUygun === 'Hayır' || (b.tupAskiDurumu && b.tupAskiDurumu !== 'Askıda <=90 cm')) ? 'fail' : 'ok',
    sprinkler: (reqSprink26 && !hasSprinkler) || ((Y > 15.5 || AA > 1000 || AF > 300) && b.otomatikAlgilama !== 'Var')
      ? (reqSprink07 && !hasSprinkler ? 'fail' : (applyLegalExemption ? 'ok' : 'warn'))
      : 'ok',
    basement: (AF > 300 && !hasSprinkler) || (!isSube && b.kazanDairesiTedbir === 'Uygun Değil') ? 'warn' : 'ok',
    roof: (evSarjFail || gesFail) ? 'fail' : 'ok',
  };

  return {
    filled: true,
    derived,
    mode,
    status2007,
    status2026,
    failCount2007,
    failCount2026,
    summaryText,
    categories,
    issues2007,
    issues2026,
    exempt2026: applyLegalExemption,
    hotspotStatus,
    limits: {
      maxEscape,
      maxDeadEnd,
      reqExit07,
      reqExit26,
      minStair07,
      minStair26,
      minCorridor07,
      minCorridor26,
      minDoorW07,
      minDoorW26,
      minDoorH07,
      minDoorH26,
    },
  };
}
