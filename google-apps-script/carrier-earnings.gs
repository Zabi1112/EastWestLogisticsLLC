// Use the existing earnings Apps Script project. Do not replace the truck doGet.
// Execute as Me; access Anyone. The deploying account needs access to both sheets.
// Only aggregate gross/counts leave this script. Source rows and identities stay private.
var EARNINGS_SOURCES = [
  { id: '1nlxT-2iqMC6O2nTbsWaea1dflT90xXmg7GDZq6bn64Y', gid: 415594944, order: 'MD', year: 2026 },
  { id: '1i_AcLyWdVOzYZcteyvJ_sq4WNJfbKVtF0qKOEqKRjgs', gid: 0, order: 'DM', year: 2026 }
];

function doGet() {
  try {
    return earningsJson_(buildCarrierEarnings());
  } catch (error) {
    console.error(error.stack || error.message);
    return earningsJson_({ error: 'Earnings report is temporarily unavailable.' });
  }
}

// Run once in the editor to authorize access and check the source data.
function validateCarrierEarnings() {
  var result = buildCarrierEarnings();
  console.log(JSON.stringify({ weeks: result.weekly.length, months: result.monthly.length, loads: result.monthly.reduce(function (sum, report) { return sum + report.rows.reduce(function (n, row) { return n + row.loads; }, 0); }, 0) }));
}

function earningsJson_(value) {
  return ContentService.createTextOutput(JSON.stringify(value)).setMimeType(ContentService.MimeType.JSON);
}

function earningsDate_(value, order, year, zone) {
  var y, m, d;
  if (value instanceof Date && !isNaN(value.getTime())) {
    var parts = Utilities.formatDate(value, zone, 'yyyy-MM-dd').split('-');
    y = Number(parts[0]); m = Number(parts[1]); d = Number(parts[2]);
  } else {
    var text = String(value).trim();
    var iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(text);
    var short = /^(\d{1,2})[-/.](\d{1,2})(?:[-/.](\d{4}))?$/.exec(text);
    if (iso) { y = +iso[1]; m = +iso[2]; d = +iso[3]; }
    else if (short) {
      y = short[3] ? +short[3] : year;
      m = +(order === 'MD' ? short[1] : short[2]);
      d = +(order === 'MD' ? short[2] : short[1]);
    } else throw new Error('Use a real date or an unambiguous date with a four-digit year.');
  }
  var date = new Date(Date.UTC(y, m - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) throw new Error('Invalid date.');
  return date.toISOString().slice(0, 10);
}

function earningsCents_(value) {
  if (typeof value === 'number') {
    if (!isFinite(value) || value < 0) throw new Error('Invalid booking rate.');
    return Math.round(value * 100);
  }
  var text = String(value).trim().replace(/^\$\s*/, '').replace(/,/g, '');
  if (!/^\d+(?:\.\d{1,2})?$/.test(text)) throw new Error('Invalid booking rate.');
  return Math.round(Number(text) * 100);
}

// Run once as the web app owner. Re-running prints the existing settings link.
function setupCarrierSources() {
  var props = PropertiesService.getScriptProperties();
  var id = props.getProperty('CARRIER_SETTINGS_ID');
  var book = id ? SpreadsheetApp.openById(id) : SpreadsheetApp.create('Private carrier earnings settings');
  if (!id) {
    var tab = book.getSheets()[0].setName('Sources');
    var data = EARNINGS_SOURCES.map(function (s) {
      return ['https://docs.google.com/spreadsheets/d/' + s.id + '/edit#gid=' + s.gid, s.order, s.year, 3];
    });
    tab.getRange('A1:D1').setValues([['Carrier tab URL (include gid)', 'Date order (MD or DM)', 'Year if omitted', 'Header row']])
      .setBackground('#1c3f7a').setFontColor('white').setFontWeight('bold');
    tab.getRange(2, 1, data.length, 4).setValues(data);
    tab.setFrozenRows(1);
    tab.setColumnWidth(1, 540);
    tab.setColumnWidths(2, 3, 170);
    tab.getRange('B2:B').setDataValidation(SpreadsheetApp.newDataValidation()
      .requireValueInList(['MD', 'DM'], true).setAllowInvalid(false).build());
    props.setProperty('CARRIER_SETTINGS_ID', book.getId());
  }
  console.log(book.getUrl());
}

function carrierSources_() {
  var id = PropertiesService.getScriptProperties().getProperty('CARRIER_SETTINGS_ID');
  if (!id) return EARNINGS_SOURCES;
  var tab = SpreadsheetApp.openById(id).getSheetByName('Sources');
  if (!tab || tab.getLastRow() < 2) throw new Error('Missing Sources tab or carrier links.');
  return parseSources_(tab.getRange(2, 1, tab.getLastRow() - 1, 4).getValues());
}

function parseSources_(rows) {
  var seen = {};
  var sources = [];
  rows.forEach(function (row, i) {
    var url = String(row[0]).trim();
    if (!url) return;
    var match = /^https:\/\/docs\.google\.com\/spreadsheets\/(?:u\/\d+\/)?d\/([\w-]+)(?:\/|$)/.exec(url);
    var gid = /[?#&]gid=(\d+)(?=[&#]|$)/.exec(url);
    var order = String(row[1]).trim().toUpperCase();
    var year = Number(row[2]);
    var header = Number(row[3] || 3);
    var prefix = 'Sources row ' + (i + 2) + ': ';
    if (!match || !gid) throw new Error(prefix + 'Paste the Google Sheets tab URL including gid.');
    if (!/^(MD|DM)$/.test(order) || !Number.isInteger(year) || year < 1900 || year > 9999 ||
        !Number.isInteger(header) || header < 1) throw new Error(prefix + 'Check date order, year and header row.');
    var key = match[1] + ':' + Number(gid[1]);
    if (seen[key]) throw new Error(prefix + 'Duplicate carrier tab.');
    seen[key] = true;
    sources.push({id: match[1], gid: Number(gid[1]), order: order, year: year, header: header, settingsRow: i + 2});
  });
  if (!sources.length) throw new Error('No carrier links configured.');
  return sources;
}

function readCarrierEntries_(audit) {
  var entries = [];
  carrierSources_().forEach(function (source, index) {
    var label = source.settingsRow ? 'Sources row ' + source.settingsRow : 'Source ' + (index + 1);
    try {
      var book = SpreadsheetApp.openById(source.id);
      var sheet = book.getSheets().find(function (tab) { return tab.getSheetId() === source.gid; });
      if (!sheet) throw new Error('Tab not found.');
      var header = source.header || 3;
      var width = sheet.getLastColumn();
      if (!width) throw new Error('Empty carrier tab.');
      function normalizeHeaders(row) {
        return row.map(function (v) {
          return v.toLowerCase().replace(/[\u200b-\u200d\ufeff]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
        });
      }
      function dateIndexes(names) {
        var exact = [];
        var alternatives = [];
        names.forEach(function (name, i) {
          if (name === 'date') exact.push(i);
          if (/^(load date|date of load|date mm dd yyyy|date dd mm yyyy)$/.test(name)) alternatives.push(i);
        });
        return exact.length ? exact : alternatives;
      }
      var names = normalizeHeaders(sheet.getRange(header, 1, 1, width).getDisplayValues()[0]);
      if (!dateIndexes(names).length && !(names.includes('booking rate') && names.includes('update status'))) {
        var candidates = [];
        sheet.getRange(1, 1, Math.min(15, sheet.getLastRow()), width).getDisplayValues().forEach(function (row, i) {
          var fields = normalizeHeaders(row);
          if (fields.includes('booking rate') && fields.includes('update status')) candidates.push({number:i + 1, fields:fields});
        });
        if (candidates.length !== 1) throw new Error('Check tab "' + sheet.getName() + '" and header row in Sources column D. Rows with Booking Rate and Update Status in first 15: ' + (candidates.map(function (c) { return c.number; }).join(', ') || 'none'));
        header = candidates[0].number;
        names = candidates[0].fields;
        console.log(label + ': detected headers on row ' + header + '. Set Sources column D to ' + header);
      }
      function column(name) {
        var col = names.indexOf(name);
        if (col < 0 || names.lastIndexOf(name) !== col) throw new Error('Expected one "' + name + '" header on row ' + header);
        return col;
      }
      var dates = dateIndexes(names);
      if (dates.length !== 1) {
        var found = names.filter(function (name) { return name.includes('date') && name !== 'update status'; });
        throw new Error('Row ' + header + ': ' + (dates.length ? 'Multiple date columns' : 'Missing Date or Load Date') + '. Date headings: ' + (found.join(', ') || 'none') + '. Label only the reporting column Date.');
      }
      var dateCol = dates[0], rateCol = column('booking rate'), statusCol = column('update status');
      var count = sheet.getLastRow() - header;
      if (count <= 0) return;
      var range = sheet.getRange(header + 1, 1, count, Math.max(dateCol, rateCol, statusCol) + 1);
      var display = range.getDisplayValues();
      var zone = book.getSpreadsheetTimeZone();
      var today = audit && Utilities.formatDate(new Date(), zone, 'yyyy-MM-dd');
      range.getValues().forEach(function (row, i) {
        if (String(row[statusCol]).trim().toUpperCase() !== 'DONE') return;
        var dateText = display[i][dateCol].trim();
        var rate = row[rateCol];
        if (!String(row[dateCol]).trim() && !String(rate).trim()) return;
        var location = 'load row ' + (header + i + 1) + ': ';
        try {
          if (!dateText || !String(rate).trim()) throw new Error('DONE row is missing date or booking rate.');
          var date = earningsDate_(dateText, source.order, source.year, zone);
          if (audit && date > today) console.log(label + ', ' + location + dateText + ' interpreted as ' + date);
          entries.push({date: date, cents: earningsCents_(rate)});
        } catch (e) {
          if (!audit) throw new Error(location + e.message);
          console.log(label + ', ' + location + e.message);
        }
      });
    } catch (e) {
      if (!audit) throw new Error(label + ': ' + e.message);
      console.log(label + ': ' + e.message);
    }
  });
  return entries;
}

function auditCarrierEarningsDates() {
  readCarrierEntries_(true);
}

function buildCarrierEarnings() {
  return aggregateCarrierEarnings_(readCarrierEntries_(false));
}

function aggregateCarrierEarnings_(entries) {
  var weekly = {}, monthly = {};
  var weekdays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  entries.forEach(function (entry) {
    var date = new Date(entry.date + 'T00:00:00Z');
    var dayIndex = (date.getUTCDay() + 6) % 7;
    var monday = new Date(date.getTime() - dayIndex * 86400000).toISOString().slice(0, 10);
    var month = entry.date.slice(0, 7);
    if (!weekly[monday]) weekly[monday] = { id: monday, title: 'Weekly gross', period: monday + ' to ' + new Date(new Date(monday + 'T00:00:00Z').getTime() + 6 * 86400000).toISOString().slice(0, 10), unit: 'Day', rows: weekdays.map(function (label) { return { label: label, cents: 0, loads: 0 }; }) };
    weekly[monday].rows[dayIndex].cents += entry.cents;
    weekly[monday].rows[dayIndex].loads++;
    if (!monthly[month]) {
      var days = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate();
      monthly[month] = { id: month, title: 'Monthly gross', period: month, unit: 'Dates', rows: [] };
      // Calendar-month segments; each load is counted once, even across week boundaries.
      for (var start = 1; start <= days; start += 7) monthly[month].rows.push({ label: start + '-' + Math.min(start + 6, days), cents: 0, loads: 0 });
    }
    var bucket = Math.floor((date.getUTCDate() - 1) / 7);
    monthly[month].rows[bucket].cents += entry.cents;
    monthly[month].rows[bucket].loads++;
  });
  function output(groups) {
    return Object.keys(groups).sort().reverse().map(function (key) {
      var report = groups[key];
      report.rows = report.rows.map(function (row) { return { label: row.label, gross: row.cents / 100, loads: row.loads }; });
      return report;
    });
  }
  return { version: 1, currency: 'USD', generatedAt: new Date().toISOString(), weekly: output(weekly), monthly: output(monthly) };
}
