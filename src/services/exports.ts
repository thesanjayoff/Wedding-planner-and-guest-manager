import type { AppLocale } from '../config/app';
import type { Household, MoiLedgerEntry, Wedding, WeddingEvent } from '../types/domain';
import { sanitizeImportedText, sanitizeSpreadsheetCell } from '../utils/tamil';
import type { BudgetReport } from './budget-vendors';

/**
 * Exports rows as UTF-8 with BOM CSV so Excel on Windows opens Tamil Unicode cleanly
 * and neutralizes formula injection.
 */
export function buildUtf8BomCsv(headers: string[], rows: Array<Array<string | number>>): string {
  const encodeCell = (val: string | number) => {
    const str = typeof val === 'number' ? String(val) : sanitizeSpreadsheetCell(val);
    const escaped = str.replace(/"/g, '""');
    return `"${escaped}"`;
  };
  const lines = [
    headers.map(encodeCell).join(','),
    ...rows.map((r) => r.map(encodeCell).join(',')),
  ];
  return `\uFEFF${lines.join('\r\n')}`;
}

/**
 * Generates event guest list CSV (excludes Moi ledger and private home addresses unless explicitly opted in).
 */
export function exportEventGuestListCsv(
  event: WeddingEvent,
  households: Household[],
  locale: AppLocale = 'ta',
): string {
  const headers =
    locale === 'ta'
      ? ['குடும்பத் தலைவர் (தமிழ்)', 'Head Name (EN)', 'பிரிவு / Side', 'ஊர் / City', 'நிலை / Status', 'நபர்கள் / Members', 'உணவு / Diets']
      : ['Head Name (EN)', 'Head Name (Tamil)', 'Side', 'City', 'Status', 'Members', 'Diets'];

  const rows = households
    .filter((h) => !h.deletedAt && h.invitedEventIds.includes(event.id))
    .map((h) => {
      const active = h.members.filter((m) => !m.deletedAt);
      const diets = Array.from(new Set(active.map((m) => m.diet))).join('; ');
      return locale === 'ta'
        ? [h.headNameTa, h.headNameEn, h.side, h.city, h.invitationStatus, active.length, diets]
        : [h.headNameEn, h.headNameTa, h.side, h.city, h.invitationStatus, active.length, diets];
    });

  return buildUtf8BomCsv(headers, rows);
}

/**
 * Builds a printable Tamil & English HTML document for envelope/card address labels.
 * Uses Noto Sans Tamil / Latha / Nirmala UI system font stack so Tamil glyphs render crisply across PDF/print.
 */
export function buildPrintableAddressLabelsHtml(
  households: Household[],
  wedding: Wedding,
  locale: AppLocale = 'ta',
): string {
  const cards = households
    .filter((h) => !h.deletedAt && h.invitationStatus !== 'declined')
    .map((h) => {
      const name = locale === 'ta' ? sanitizeImportedText(h.headNameTa) : sanitizeImportedText(h.headNameEn);
      const secondary = locale === 'ta' ? sanitizeImportedText(h.headNameEn) : sanitizeImportedText(h.headNameTa);
      const city = sanitizeImportedText(h.city);
      const area = h.area ? `${sanitizeImportedText(h.area)}, ` : '';
      return `<div class="label-card">
        <div class="label-name">${escapeHtml(name)}</div>
        <div class="label-sub">${escapeHtml(secondary)}</div>
        <div class="label-city">${escapeHtml(area + city)}</div>
        <div class="label-phone">${escapeHtml(h.phones[0] ?? '')}</div>
      </div>`;
    })
    .join('\n');

  const title = locale === 'ta' ? `${wedding.titleTa} — அழைப்பிதழ் முகவரிகள்` : `${wedding.titleEn} — Invitation Labels`;
  return `<!DOCTYPE html>
<html lang="${locale}">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(title)}</title>
<style>
  body { font-family: "Noto Sans Tamil", "Latha", "Nirmala UI", sans-serif; margin: 16px; color: #1f2937; }
  .grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 12px; }
  .label-card { border: 1px solid #cbd5e1; padding: 12px; border-radius: 6px; break-inside: avoid; }
  .label-name { font-size: 16px; font-weight: 700; }
  .label-sub { font-size: 13px; color: #475569; margin-top: 2px; }
  .label-city { font-size: 13px; margin-top: 6px; }
  .label-phone { font-size: 12px; color: #334155; margin-top: 2px; }
</style>
</head>
<body>
<h1>${escapeHtml(title)}</h1>
<div class="grid">${cards}</div>
</body>
</html>`;
}

/**
 * Builds a printable paper-style Moi backup register (for authorized elders only).
 */
export function buildPrintableMoiRegisterHtml(
  entries: MoiLedgerEntry[],
  wedding: Wedding,
  locale: AppLocale = 'ta',
): string {
  const rows = entries
    .map(
      (e) => `<tr>
      <td>${escapeHtml(e.serialNumber)}</td>
      <td>${escapeHtml(locale === 'ta' ? e.giverNameTa : e.giverNameEn)}</td>
      <td>${escapeHtml(e.giverCity ?? '')}</td>
      <td>${escapeHtml(e.itemType)}</td>
      <td style="text-align:right">₹${e.amountInr.toLocaleString('en-IN')}</td>
      <td>${escapeHtml(e.kind === 'reversal' ? `REV: ${e.reversalReason ?? ''}` : (e.notes ?? ''))}</td>
    </tr>`,
    )
    .join('\n');

  const title = locale === 'ta' ? `${wedding.titleTa} — மொய் பதிவேடு` : `${wedding.titleEn} — Moi Register`;
  return `<!DOCTYPE html>
<html lang="${locale}">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(title)}</title>
<style>
  body { font-family: "Noto Sans Tamil", "Latha", "Nirmala UI", sans-serif; margin: 16px; }
  table { width: 100%; border-collapse: collapse; font-size: 13px; }
  th, td { border: 1px solid #94a3b8; padding: 6px 8px; }
  th { background: #f1f5f9; text-align: left; }
</style>
</head>
<body>
<h1>${escapeHtml(title)}</h1>
<table>
  <thead><tr><th>Serial</th><th>Giver</th><th>City</th><th>Type</th><th>Amount</th><th>Notes</th></tr></thead>
  <tbody>${rows}</tbody>
</table>
</body>
</html>`;
}

export function buildGeneralFamilyBundleExport(input: {
  wedding: Wedding;
  events: WeddingEvent[];
  households: Household[];
  budgetReport: BudgetReport;
}): {
  exportedAt: string;
  moiLedgerExcluded: true;
  wedding: Wedding;
  events: WeddingEvent[];
  householdsCount: number;
  budgetTotalPlannedInr: number;
  budgetTotalPaidNetInr: number;
} {
  return {
    exportedAt: new Date().toISOString(),
    moiLedgerExcluded: true,
    wedding: input.wedding,
    events: input.events,
    householdsCount: input.households.filter((h) => !h.deletedAt).length,
    budgetTotalPlannedInr: input.budgetReport.totalPlannedInr,
    budgetTotalPaidNetInr: input.budgetReport.totalPaidNetInr,
  };
}

/**
 * Zero-dependency stored-ZIP OOXML (.xlsx) generator supporting full UTF-8 Tamil Unicode.
 */
export function buildXlsxBuffer(sheetName: string, headers: string[], rows: Array<Array<string | number>>): Uint8Array {
  const safeSheet = sanitizeImportedText(sheetName, 31) || 'Sheet1';
  const allRows = [headers, ...rows];

  const colRef = (colIdx: number) => {
    let n = colIdx + 1;
    let s = '';
    while (n > 0) {
      const r = (n - 1) % 26;
      s = String.fromCharCode(65 + r) + s;
      n = Math.floor((n - 1) / 26);
    }
    return s;
  };

  const sheetRowsXml = allRows
    .map((r, rowIdx) => {
      const cells = r
        .map((val, colIdx) => {
          const ref = `${colRef(colIdx)}${rowIdx + 1}`;
          if (typeof val === 'number' && Number.isFinite(val)) {
            return `<c r="${ref}"><v>${val}</v></c>`;
          }
          const clean = sanitizeSpreadsheetCell(String(val));
          return `<c r="${ref}" t="inlineStr"><is><t>${escapeXml(clean)}</t></is></c>`;
        })
        .join('');
      return `<row r="${rowIdx + 1}">${cells}</row>`;
    })
    .join('');

  const files: Array<{ name: string; data: Uint8Array }> = [
    {
      name: '[Content_Types].xml',
      data: encodeUtf8(
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>`,
      ),
    },
    {
      name: '_rels/.rels',
      data: encodeUtf8(
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
      ),
    },
    {
      name: 'xl/workbook.xml',
      data: encodeUtf8(
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="${escapeXml(safeSheet)}" sheetId="1" r:id="rId1"/></sheets></workbook>`,
      ),
    },
    {
      name: 'xl/_rels/workbook.xml.rels',
      data: encodeUtf8(
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`,
      ),
    },
    {
      name: 'xl/worksheets/sheet1.xml',
      data: encodeUtf8(
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${sheetRowsXml}</sheetData></worksheet>`,
      ),
    },
  ];

  return createStoredZip(files);
}

function encodeUtf8(str: string): Uint8Array {
  return new TextEncoder().encode(str);
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc ^= bytes[i];
    for (let j = 0; j < 8; j++) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function createStoredZip(files: Array<{ name: string; data: Uint8Array }>): Uint8Array {
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  for (const file of files) {
    const nameBytes = encodeUtf8(file.name);
    const crc = crc32(file.data);
    const size = file.data.length;

    const localHeader = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(localHeader.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true); // UTF-8 filename flag
    lv.setUint16(8, 0, true); // STORE
    lv.setUint32(14, crc, true);
    lv.setUint32(18, size, true);
    lv.setUint32(22, size, true);
    lv.setUint16(26, nameBytes.length, true);
    localHeader.set(nameBytes, 30);

    localParts.push(localHeader, file.data);

    const centralHeader = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(centralHeader.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, size, true);
    cv.setUint32(24, size, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint32(42, offset, true);
    centralHeader.set(nameBytes, 46);

    centralParts.push(centralHeader);
    offset += localHeader.length + size;
  }

  const centralSize = centralParts.reduce((s, p) => s + p.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);

  const totalLen = offset + centralSize + eocd.length;
  const out = new Uint8Array(totalLen);
  let pos = 0;
  for (const p of localParts) {
    out.set(p, pos);
    pos += p.length;
  }
  for (const p of centralParts) {
    out.set(p, pos);
    pos += p.length;
  }
  out.set(eocd, pos);
  return out;
}
