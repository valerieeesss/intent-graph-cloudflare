(() => {
  const encoder = new TextEncoder();
  const xml = value => String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
  const colName = n => { let out = ''; for (n++; n; n = Math.floor((n - 1) / 26)) out = String.fromCharCode(65 + ((n - 1) % 26)) + out; return out; };
  const cellXml = (value, ref, styleId) => {
    const style = styleId ? ` s="${styleId}"` : '';
    if (typeof value === 'number' && Number.isFinite(value)) return `<c r="${ref}"${style}><v>${value}</v></c>`;
    if (value == null || value === '') return `<c r="${ref}"${style}/>`;
    return `<c r="${ref}" t="inlineStr"${style}><is><t xml:space="preserve">${xml(value)}</t></is></c>`;
  };
  const sheetXml = (rows, widths, wrapCols = [], numberFormats = {}, cellStyle = null) => {
    const maxCol = Math.max(...rows.map(row => row.length));
    const cols = widths.map((width, i) => `<col min="${i + 1}" max="${i + 1}" width="${width}" customWidth="1"/>`).join('');
    const data = rows.map((row, ri) => `<row r="${ri + 1}">${row.map((value, ci) => {
      const styleId = cellStyle?.(value, ri, ci) || (ri === 0 ? 1 : numberFormats[ci] || (wrapCols.includes(ci) ? 2 : 0));
      return cellXml(value, `${colName(ci)}${ri + 1}`, styleId);
    }).join('')}</row>`).join('');
    const endCell = `${colName(maxCol - 1)}${rows.length}`;
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${cols}</cols><sheetData>${data}</sheetData><autoFilter ref="A1:${endCell}"/></worksheet>`;
  };
  const crc32 = bytes => {
    let crc = -1;
    for (const byte of bytes) { crc ^= byte; for (let bit = 0; bit < 8; bit++) crc = crc >>> 1 ^ (crc & 1 ? 0xedb88320 : 0); }
    return (crc ^ -1) >>> 0;
  };
  const u16 = (view, offset, value) => view.setUint16(offset, value, true);
  const u32 = (view, offset, value) => view.setUint32(offset, value >>> 0, true);
  const concat = parts => { const total = parts.reduce((sum, part) => sum + part.length, 0), out = new Uint8Array(total); let offset = 0; for (const part of parts) { out.set(part, offset); offset += part.length; } return out; };
  function zip(files) {
    const local = [], central = []; let offset = 0;
    for (const [name, text] of files) {
      const filename = encoder.encode(name), content = encoder.encode(text), crc = crc32(content);
      const header = new Uint8Array(30 + filename.length), view = new DataView(header.buffer);
      u32(view, 0, 0x04034b50); u16(view, 4, 20); u16(view, 6, 0); u16(view, 8, 0); u16(view, 10, 0); u16(view, 12, 0x21); u32(view, 14, crc); u32(view, 18, content.length); u32(view, 22, content.length); u16(view, 26, filename.length); u16(view, 28, 0); header.set(filename, 30);
      local.push(header, content);
      const directory = new Uint8Array(46 + filename.length), dv = new DataView(directory.buffer);
      u32(dv, 0, 0x02014b50); u16(dv, 4, 20); u16(dv, 6, 20); u16(dv, 8, 0); u16(dv, 10, 0); u16(dv, 12, 0); u16(dv, 14, 0x21); u32(dv, 16, crc); u32(dv, 20, content.length); u32(dv, 24, content.length); u16(dv, 28, filename.length); u16(dv, 30, 0); u16(dv, 32, 0); u16(dv, 34, 0); u16(dv, 36, 0); u32(dv, 38, 0); u32(dv, 42, offset); directory.set(filename, 46); central.push(directory); offset += header.length + content.length;
    }
    const centralBytes = concat(central), centralOffset = offset, end = new Uint8Array(22), ev = new DataView(end.buffer);
    u32(ev, 0, 0x06054b50); u16(ev, 4, 0); u16(ev, 6, 0); u16(ev, 8, files.length); u16(ev, 10, files.length); u32(ev, 12, centralBytes.length); u32(ev, 16, centralOffset); u16(ev, 20, 0);
    return concat([...local, centralBytes, end]);
  }
  function roleLabel(role) {
    const labels = { 'tool/calculator': 'Tool > Calculator', 'guide/article': 'Article > Guide', product: 'Landing > Product', service: 'Landing > Service', hub: 'Landing > Hub', category: 'Landing > Category', application: 'Conversion > Application', support: 'Service > Support' };
    return labels[role] || role || 'Unclear';
  }
  function buildRows(data) {
    const header = ['#', 'Area', 'Priority', 'Initiative', 'Problem', 'Solution', 'Pages', 'Evidence', 'Impact', 'Effort'];
    const rows = [header];
    for (const [index, node] of (data.nodes || []).entries()) {
      const w = node.workbook || {}, a = w.ahrefs || {}, six = w.gsc_six_months || {}, old = w.gsc_previous_three_months || {}, recent = w.gsc_recent_three_months || {};
      const cannib = w.cannibalisation || [];
      const gscAvailable = ['available', 'partial', 'no-matching-rows'].includes(data.search_evidence?.status);
      const hasCannibal = /Cannibalisation/i.test(w.issue_tags || '');
      const decay = [w.decay_click_change, w.decay_impression_change, w.decay_ctr_change].some(value => value != null && value <= -20);
      const priority = decay ? 'Freshness' : w.merge_recommended ? 'Merge' : hasCannibal ? 'Intent Ownership' : '—';
      const query = node.gsc_top_query || a.keyword || 'page role';
      const evidence = gscAvailable ? `GSC: ${six.clicks ?? 0} clicks, ${six.impressions ?? 0} impressions; ${w.issue_tags || 'no issue flag'}.` : 'GSC data unavailable.';
      rows.push([
        index + 1, roleLabel(w.page_type || node.expected_role), priority,
        `Clarify ${node.title || 'page'} for “${query}”`, w.problem || '• No issue summary available.', w.recommended_action || '• Review page role and query focus.',
        node.url, evidence, w.optimisation_needed || 'Review', 'Review'
      ]);
    }
    return rows;
  }
  function buildDecayRows(data) {
    const rows = [['Page', 'Previous 6-month period', 'Current 6-month period', 'Clicks (previous)', 'Clicks (current)', 'Clicks change %', 'Impressions (previous)', 'Impressions (current)', 'Impressions change %', 'CTR (previous)', 'CTR (current)', 'CTR change %', 'Decay flag']];
    for (const node of data.nodes || []) {
      const w = node.workbook || {}, old = w.decay_previous || {}, current = w.decay_current || {};
      const flagged = [w.decay_click_change, w.decay_impression_change, w.decay_ctr_change].some(value => value != null && value <= -20);
      rows.push([node.url, `${w.decay_start || 'Unavailable'} to ${w.decay_end || 'Unavailable'}`, `${data.search_evidence?.start_date || 'Unavailable'} to ${data.search_evidence?.end_date || 'Unavailable'}`, old.clicks ?? 'Unavailable', current.clicks ?? 'Unavailable', w.decay_click_change == null ? 'Unavailable' : w.decay_click_change / 100, old.impressions ?? 'Unavailable', current.impressions ?? 'Unavailable', w.decay_impression_change == null ? 'Unavailable' : w.decay_impression_change / 100, old.ctr ?? 'Unavailable', current.ctr ?? 'Unavailable', w.decay_ctr_change == null ? 'Unavailable' : w.decay_ctr_change / 100, flagged ? 'Review: decline of 20%+' : 'No 20%+ decline']);
    }
    return rows;
  }
  function buildMethodRows(data) {
    const w = data.report_method || {}, ahrefs = data.ahrefs_evidence || {}, search = data.search_evidence || {};
    const cannibal = data.cannibalisation_report || {}, even = cannibal.most_even || [];
    const evenSummary = even.length ? even.map(item => `${item.query}: ${item.first_page} (${(item.first_share * 100).toFixed(1)}%) / ${item.second_page} (${(item.second_share * 100).toFixed(1)}%)`).join('\n') : 'No qualifying query groups.';
    return [
      ['Source / method', 'Details'],
      ['Generated', data.created_at || ''],
      ['Semantic analysis', `${data.intent_method || 'Unavailable'}; expected page role is inferred from URL slug; intent and role fulfilment use extracted page text.`],
      ['Search Console source', `${search.method || 'Google Search Console API'} — ${search.site || 'property unavailable'}`],
      ['Search Console status', `${search.status || 'Unavailable'}${search.message ? ` — ${search.message}` : ''}`],
      ['GSC date window', `${search.start_date || ''} to ${search.end_date || ''}; earlier three months compared with latest three months.`],
      ['Content decay flag', w.decay_threshold || 'Unavailable'],
      ['Cannibalisation signal', w.cannibalisation_method || 'Unavailable'],
      ['Cannibalisation date window', `${cannibal.start_date || 'Unavailable'} to ${cannibal.end_date || 'Unavailable'}; brand terms excluded: ${(cannibal.brand_terms || []).join(', ') || 'none specified'}.`],
      ['Cannibalised queries found', cannibal.query_count ?? 0],
      ['Most even impression splits (up to 5)', evenSummary],
      ['Cannibalisation data caveat', cannibal.query_total_method || 'Unavailable'],
      ['Ahrefs source', `Keywords Explorer Overview; country ${ahrefs.country || 'AU'}; volume is the estimated average monthly searches over the latest 12 months.`],
      ['Ahrefs status', `${ahrefs.status || 'Unavailable'}${ahrefs.message ? ` — ${ahrefs.message}` : ''}`],
      ['Ahrefs API unit estimate', data.ahrefs_unit_estimate == null ? 'Unavailable' : `Approx. ${data.ahrefs_unit_estimate} units. Ahrefs pricing can vary by fields and result rows.`],
      ['Interpretation', 'Search overlap and declining clicks identify pages for review. They do not establish that cannibalisation or content changes caused a ranking or traffic loss.']
    ];
  }
  function buildCannibalisationRows(data) {
    const report = data.cannibalisation_report || {};
    const rows = [['Cannibalised Query', 'Page', 'Top Query For Page', 'Owns Query', 'Clicks', 'Impressions', 'Impression Share %', 'CTR', 'Avg Position', 'Query Total Impressions', 'Problem', 'Resolution']];
    for (const item of report.rows || []) rows.push([
      item.query || '', item.page || '', item.top_query_for_page || '', item.owns_query ? 'TRUE' : 'FALSE',
      Number(item.clicks || 0), Number(item.impressions || 0), Number(item.impression_share || 0), Number(item.ctr || 0),
      Number(item.avg_position || 0), Number(item.query_total_impressions || 0), item.problem || '', item.resolution || ''
    ]);
    return rows;
  }
  function workbookBytes(data) {
    const pages = buildRows(data), method = buildMethodRows(data), cannibal = buildCannibalisationRows(data), decay = buildDecayRows(data);
    const styles = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="2"><numFmt numFmtId="164" formatCode="0.0%"/><numFmt numFmtId="165" formatCode="0.0"/></numFmts><fonts count="2"><font><sz val="10"/><name val="Aptos"/></font><font><b/><color rgb="FFFFFFFF"/><sz val="10"/><name val="Aptos"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF24364B"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="5"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf><xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
    const workbook = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="pages and issues" sheetId="1" r:id="rId1"/><sheet name="Method and sources" sheetId="2" r:id="rId2"/><sheet name="Cannibalisation" sheetId="3" r:id="rId3"/><sheet name="Content decay" sheetId="4" r:id="rId4"/></sheets></workbook>`;
    const rootRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`;
    const bookRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet3.xml"/><Relationship Id="rId4" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet4.xml"/><Relationship Id="rId5" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`;
    const contentTypes = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/worksheets/sheet3.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/worksheets/sheet4.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`;
    const colorStyles = styles.replace('<fills count="3">', '<fills count="7">').replace('</fills>', '<fill><patternFill patternType="solid"><fgColor rgb="FFFFE599"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFCFE2F3"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFD9D2E9"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFFCE4D6"/></patternFill></fill></fills>').replace('<cellXfs count="5">', '<cellXfs count="9">').replace('</cellXfs>', '<xf numFmtId="0" fontId="0" fillId="3" borderId="0" xfId="0" applyFill="1"/><xf numFmtId="0" fontId="0" fillId="4" borderId="0" xfId="0" applyFill="1"/><xf numFmtId="0" fontId="0" fillId="5" borderId="0" xfId="0" applyFill="1"/><xf numFmtId="0" fontId="0" fillId="6" borderId="0" xfId="0" applyFill="1"/></cellXfs>');
    return zip([
      ['[Content_Types].xml', contentTypes], ['_rels/.rels', rootRels], ['xl/workbook.xml', workbook], ['xl/_rels/workbook.xml.rels', bookRels], ['xl/styles.xml', colorStyles],
      ['xl/worksheets/sheet1.xml', sheetXml(pages, [6, 24, 20, 48, 70, 70, 62, 65, 16, 16], [1, 3, 4, 5, 6, 7], {}, (value, ri, ci) => ri > 0 && ci === 2 ? ({ Freshness: 5, 'Intent Ownership': 6, Merge: 7 }[value] || 0) : 0)],
      ['xl/worksheets/sheet2.xml', sheetXml(method, [38, 110], [1])],
      ['xl/worksheets/sheet3.xml', sheetXml(cannibal, [34, 58, 34, 14, 12, 14, 20, 12, 13, 24, 75, 90], [1, 2, 10, 11], { 6: 3, 7: 3, 8: 4 })],
      ['xl/worksheets/sheet4.xml', sheetXml(decay, [55, 28, 28, 17, 17, 18, 21, 21, 22, 15, 15, 15, 25], [0, 1, 2, 12], { 5: 3, 8: 3, 9: 3, 10: 3, 11: 3 }, (value, ri, ci) => ri > 0 && ci === 12 ? (String(value).startsWith('Review') ? 8 : 6) : 0)]
    ]);
  }
  window.IntentGraphWorkbook = { create: workbookBytes };
})();
