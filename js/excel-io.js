import { EXCEL_COLUMNS } from './schema.js';

const INPUT_COLUMNS_V9 = EXCEL_COLUMNS.filter((c) => c.type !== 'formula');

// v8/v7 şablon (77 sütun: A..BY) geriye dönük uyumluluk haritası (A..BU aynı, BV = notlar)
const INPUT_COLUMNS_V8 = (() => {
  const cols = [];
  for (const c of INPUT_COLUMNS_V9) {
    const idx = colLetterToIndex(c.col);
    if (idx <= 73) cols.push(c); // A..BU (73)
  }
  const notlar = INPUT_COLUMNS_V9.find((c) => c.key === 'notlar');
  if (notlar) cols.push({ ...notlar, col: 'BV' });
  return cols;
})();

// Eski v6 şablon (75 sütun: A..BW) geriye dönük uyumluluk haritası (A..BL aynı)
const V6_KEY_BY_COL = {
  BM: 'acilAsansor',
  BN: 'elektrikOdasiGazli',
  BO: 'anaPanoSondurme',
  BP: 'panelBaglantisi',
  BQ: 'evSarj',
  BR: 'gesDurumu',
  BS: 'ekipTatbikat',
  BT: 'notlar',
};

const INPUT_COLUMNS_V6 = (() => {
  const cols = [];
  for (const c of INPUT_COLUMNS_V9) {
    const idx = colLetterToIndex(c.col);
    if (idx <= 64) cols.push(c); // A..BL (64)
  }
  for (const [col, key] of Object.entries(V6_KEY_BY_COL)) {
    const def = INPUT_COLUMNS_V9.find((c) => c.key === key);
    if (def) cols.push({ ...def, col });
  }
  return cols;
})();

function colLetterToIndex(letter) {
  let num = 0;
  for (let i = 0; i < letter.length; i++) {
    num = num * 26 + (letter.charCodeAt(i) - 64);
  }
  return num;
}

function getCellPrimitive(cell) {
  const v = cell.value;
  if (v === null || v === undefined) return '';
  if (typeof v === 'object') {
    if ('result' in v && v.result !== undefined && v.result !== null) return v.result;
    if ('richText' in v && Array.isArray(v.richText)) return v.richText.map((r) => r.text).join('');
    if (v instanceof Date) return v.getFullYear();
    return '';
  }
  return v;
}

function detectSchemaVersion(ws) {
  const row4 = ws.getRow(4);
  const bvHeader = String(getCellPrimitive(row4.getCell(74)) || '').toLocaleLowerCase('tr');
  const bxHeader = String(getCellPrimitive(row4.getCell(76)) || '').toLocaleLowerCase('tr');
  if (bvHeader.includes('kw') || bvHeader.includes('kapasite') || bxHeader.includes('koridor')) {
    return 'v9';
  }
  const bmHeader = String(getCellPrimitive(row4.getCell(65)) || '').toLocaleLowerCase('tr');
  const bsHeader = String(getCellPrimitive(row4.getCell(71)) || '').toLocaleLowerCase('tr');
  if (bmHeader.includes('yönlendirme') || bsHeader.includes('kesme')) {
    return 'v8';
  }
  return 'v6';
}

function getColumnsForVersion(ver) {
  if (ver === 'v9') return INPUT_COLUMNS_V9;
  if (ver === 'v8') return INPUT_COLUMNS_V8;
  return INPUT_COLUMNS_V6;
}

function fixExcelFormula(formula, schemaVer = 'v9') {
  if (typeof formula !== 'string') return formula;
  let s = formula;
  s = s.replaceAll("\\'", "'");
  s = s.replaceAll('<>"Askıda >90 cm"', '<>"Askıda <=90 cm"');
  s = s.replaceAll('<>"Askıda <90 cm"', '<>"Askıda <=90 cm"');
  s = s.replaceAll('Askı(>90cm, Md.101)', 'Askı(<=90cm, Md.101)');
  s = s.replaceAll('Basınçlandırma(>21,5m, Md.45)', 'Basınçlandırma(>21,5m, Md.90)');

  if (schemaVer === 'v9') {
    s = s.replace(/LEFT\('1_Bina_Envanter_Girisi'!CC(\d+),4\)="2007"/g, "LEFT('1_Bina_Envanter_Girisi'!CC$1,11)=\"2007 Öncesi\"");
  } else if (schemaVer === 'v8') {
    s = s.replace(/LEFT\('1_Bina_Envanter_Girisi'!BW(\d+),4\)="2007"/g, "LEFT('1_Bina_Envanter_Girisi'!BW$1,11)=\"2007 Öncesi\"");
    s = s.replace(/OR\('1_Bina_Envanter_Girisi'!AB(\d+)>1000,'1_Bina_Envanter_Girisi'!X\1>21\.5\)/g, "OR('1_Bina_Envanter_Girisi'!AB$1>1000,'1_Bina_Envanter_Girisi'!Y$1>21.5)");
    s = s.replace(/AND\('1_Bina_Envanter_Girisi'!BY(\d+)>100,'1_Bina_Envanter_Girisi'!AT\1="Hayır"\)/g, "AND('1_Bina_Envanter_Girisi'!BX$1>100,'1_Bina_Envanter_Girisi'!AT$1=\"Hayır\")");
  } else {
    s = s.replace(/LEFT\('1_Bina_Envanter_Girisi'!BU(\d+),4\)="2007"/g, "LEFT('1_Bina_Envanter_Girisi'!BU$1,11)=\"2007 Öncesi\"");
    s = s.replace(/OR\('1_Bina_Envanter_Girisi'!AB(\d+)>1000,'1_Bina_Envanter_Girisi'!X\1>21\.5\)/g, "OR('1_Bina_Envanter_Girisi'!AB$1>1000,'1_Bina_Envanter_Girisi'!Y$1>21.5)");
    s = s.replace(/AND\('1_Bina_Envanter_Girisi'!BW(\d+)>100,'1_Bina_Envanter_Girisi'!AT\1="Hayır"\)/g, "AND('1_Bina_Envanter_Girisi'!BV$1>100,'1_Bina_Envanter_Girisi'!AT$1=\"Hayır\")");
    s = s.replace(/,'1_Bina_Envanter_Girisi'!BS(\d+)<>"Var"\),1,0\)\)\)/g, ",AND('1_Bina_Envanter_Girisi'!BW$1>50,'1_Bina_Envanter_Girisi'!BS$1<>\"Var\")),1,0)))");
    s = s.replace(/,'1_Bina_Envanter_Girisi'!BS(\d+)<>"Var"\),"UYGUN DEĞİL"/g, ",AND('1_Bina_Envanter_Girisi'!BW$1>50,'1_Bina_Envanter_Girisi'!BS$1<>\"Var\")),\"UYGUN DEĞİL\"");
    s = s.replace(/,'1_Bina_Envanter_Girisi'!BS(\d+)<>"Var"\),CHAR\(10\)/g, ",AND('1_Bina_Envanter_Girisi'!BW$1>50,'1_Bina_Envanter_Girisi'!BS$1<>\"Var\")),CHAR(10)");
    s = s.replace(/OR\('1_Bina_Envanter_Girisi'!BL(\d+)<>"Var",'1_Bina_Envanter_Girisi'!AR\1<>"Var",/g, "OR('1_Bina_Envanter_Girisi'!BL$1<>\"Var\",AND(OR('1_Bina_Envanter_Girisi'!AD$1>1,'1_Bina_Envanter_Girisi'!AE$1>=1,'1_Bina_Envanter_Girisi'!Y$1>21.5),'1_Bina_Envanter_Girisi'!AR$1<>\"Var\"),");
  }
  return s;
}

/**
 * Kullanıcının yüklediği Yangın Değerlendirme (v9 / v8 / v7 / v6) Excel dosyasını okur.
 */
export async function importExcelFile(file) {
  if (!window.ExcelJS) {
    throw new Error('ExcelJS kütüphanesi yüklenemedi. İnternet bağlantısını kontrol edin.');
  }
  const buffer = await file.arrayBuffer();
  const wb = new window.ExcelJS.Workbook();
  await wb.xlsx.load(buffer);

  const ws = wb.getWorksheet('1_Bina_Envanter_Girisi') || wb.worksheets[0];
  if (!ws) throw new Error('Excel içinde "1_Bina_Envanter_Girisi" sayfası bulunamadı.');

  const schemaVer = detectSchemaVersion(ws);
  const activeCols = getColumnsForVersion(schemaVer);

  const rows = [];
  const maxRow = Math.min(ws.rowCount, 1504);

  for (let r = 5; r <= maxRow; r++) {
    const row = ws.getRow(r);
    const code = getCellPrimitive(row.getCell(2));
    if (code === '' || code === null || code === undefined) continue;

    const item = { rowIndex: r, siraNo: r - 4 };
    for (const colDef of activeCols) {
      const idx = colLetterToIndex(colDef.col);
      const raw = getCellPrimitive(row.getCell(idx));
      if (colDef.type === 'number') {
        if (raw === '' || raw === null || raw === undefined) {
          item[colDef.key] = '';
        } else {
          const n = Number(String(raw).replace(',', '.'));
          item[colDef.key] = Number.isFinite(n) ? n : '';
        }
      } else {
        item[colDef.key] = raw === '' ? '' : String(raw);
      }
    }

    if (schemaVer === 'v6') {
      item.acilYonlendirme = item.acilAydinlatma || '';
      item.evSarjKesmeButonu =
        item.evSarj === 'Şarj İstasyonu Yok'
          ? 'Uygulanmaz'
          : item.evSarj === 'Var - Yönetmeliğe Uygun'
          ? 'Var'
          : '';
    }

    rows.push(item);
  }

  return { rows, buffer, fileName: file.name, schemaVer };
}

/**
 * Düzeltilmiş formüllerle v9 (veya içe aktarılan şablon) uyumlu .xlsx dosyası üretir ve indirir.
 */
export async function exportExcelFile(inventory, importedBuffer = null, fileName = 'Yangin_Degerlendirme_v9_Duzeltilmis.xlsx') {
  if (!window.ExcelJS) {
    throw new Error('ExcelJS kütüphanesi yüklenemedi.');
  }

  const wb = new window.ExcelJS.Workbook();
  let schemaVer = 'v9';

  if (importedBuffer) {
    await wb.xlsx.load(importedBuffer);
    const wsCheck = wb.getWorksheet('1_Bina_Envanter_Girisi');
    if (wsCheck) schemaVer = detectSchemaVersion(wsCheck);
  } else {
    // Sıfırdan temiz, hassas verisiz v9 şablon oluştur (A..CE, 83 sütun)
    const wsNew = wb.addWorksheet('1_Bina_Envanter_Girisi');
    wsNew.getCell('A1').value = 'ENVANTER GİRİŞ TABLOSU';
    const headerRow = wsNew.getRow(4);
    for (const colDef of EXCEL_COLUMNS) {
      headerRow.getCell(colLetterToIndex(colDef.col)).value = colDef.label;
    }
    headerRow.font = { bold: true };
    headerRow.commit();

    // Otomatik formül sütunları (A=1, CC=81, CD=82, CE=83)
    const rowCount = Math.max(inventory.length, 50);
    for (let i = 0; i < rowCount; i++) {
      const r = 5 + i;
      const row = wsNew.getRow(r);
      const divExpr = `IF(OR(E${r}="Depo Binası",E${r}="Şube Arşivi"),30,IF(E${r}="Müze",5,IF(OR(E${r}="Lokal",E${r}="Sosyal Tesis"),1.5,10)))`;
      row.getCell(1).value = { formula: `IF(B${r}="","",COUNTA($B$5:B${r}))` };
      row.getCell(81).value = {
        formula: `IF(B${r}="","",IF(IF(AND(T${r}="Var",ISNUMBER(U${r})),U${r},IF(AND(T${r}="Yok",V${r}<>""),IF(ISNUMBER(V${r}),YEAR(V${r}),VALUE(RIGHT(TRIM(V${r}),4))),W${r}))<2008,"2007 Öncesi (Mevcut Bina)","2007 Sonrası (Standart Bina)"))`,
      };
      row.getCell(82).value = { formula: `IF(AB${r}="","",ROUNDUP(AB${r}/${divExpr},0))` };
      row.getCell(83).value = { formula: `IF(AA${r}="","",ROUNDUP(AA${r}/${divExpr},0))` };
    }
  }

  const ws1 = wb.getWorksheet('1_Bina_Envanter_Girisi');
  if (!ws1) throw new Error('Şablonda 1_Bina_Envanter_Girisi sayfası bulunamadı.');

  const activeCols = getColumnsForVersion(schemaVer);

  const maxClear = Math.min(ws1.rowCount, 1504);
  for (let r = 5; r <= maxClear; r++) {
    const row = ws1.getRow(r);
    for (const colDef of activeCols) {
      const idx = colLetterToIndex(colDef.col);
      row.getCell(idx).value = null;
    }
  }

  for (let i = 0; i < inventory.length; i++) {
    const item = inventory[i];
    const r = 5 + i;
    const row = ws1.getRow(r);

    for (const colDef of activeCols) {
      const idx = colLetterToIndex(colDef.col);
      const val = item[colDef.key];
      const cell = row.getCell(idx);
      if (val === '' || val === null || val === undefined) {
        cell.value = null;
      } else if (colDef.type === 'number') {
        const n = Number(val);
        cell.value = Number.isFinite(n) ? n : null;
      } else if (colDef.key === 'subeKodu' && /^\d+$/.test(String(val))) {
        cell.value = Number(val);
      } else {
        cell.value = String(val);
      }
    }
    row.commit();
  }

  if (importedBuffer) {
    for (const sname of ['2_Degerlendirme_Ozeti', '3_Uygunsuzluk_Detaylari']) {
      const ws = wb.getWorksheet(sname);
      if (!ws) continue;
      for (let r = 5; r <= Math.min(ws.rowCount, 1504); r++) {
        const row = ws.getRow(r);
        row.eachCell((cell) => {
          if (cell.value && typeof cell.value === 'object' && cell.value.formula) {
            cell.value = { formula: fixExcelFormula(cell.value.formula, schemaVer) };
          }
        });
      }
    }
  }

  const outBuf = await wb.xlsx.writeBuffer();
  const blob = new Blob([outBuf], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
