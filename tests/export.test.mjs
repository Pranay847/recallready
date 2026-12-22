import test from 'node:test';
import assert from 'node:assert/strict';
import { exportReport, exportManifest, customerGroups } from '../src/exports.mjs';

const caseData = { id:'RR-TEST', mode:'sample', provenance:{notice:'sample',inventory:'sample',shipments:'sample'}, organization:'Test warehouse', title:'Test drill', notice:{product:'<script>alert(1)</script>',brand:'Brand',lotCodes:['LOT-1'],source:{name:'notice.txt',text:'A & B'},instructions:'Hold affected lots',reason:'Test recall'},records:[{id:'R1',product:'=HYPERLINK("bad")',lot:'',quantity:12,location:'A, 12',source:{name:'inventory.csv',text:'original'}}],shipments:[{id:'S1',recordId:'R1',customer:'Customer',quantity:8,source:{name:'shipments.csv',text:'R1, 8'}}],resolutions:{},actions:{R1:true},activity:[] };
const analysis = {summary:{warehouseQuantity:0,shippedQuantity:0,affectedCustomers:0,reviewLots:1},results:[{id:'R1',status:'review',reason:'Missing lot',evidence:[{name:'notice.txt',text:'A & B'}],shipments:caseData.shipments}]};

test('report escapes uploaded markup and always includes unresolved shipments',()=>{
  const html = exportReport(caseData,analysis,true);
  assert.ok(!html.includes('<script>alert(1)</script>'));
  assert.ok(html.includes('&lt;script&gt;'));
  assert.ok(html.includes('Customer'));
  assert.ok(html.includes('Needs verification'));
  assert.ok(html.includes('Synthetic'));
  assert.ok(!html.includes('Hold confirmed'));
});
test('manifest prevents formula execution and quotes commas',()=>{
  const csv=exportManifest(caseData,analysis);
  assert.ok(csv.includes("'=HYPERLINK"));
  assert.ok(csv.includes('"A, 12"'));
  assert.ok(csv.includes('Needs verification'));
});
test('resolved lot replaces empty raw lot in the manifest',()=>{
  const csv=exportManifest({...caseData,resolutions:{R1:{lot:'LOT-1',source:'Receiving note'}}},analysis);
  assert.ok(csv.includes('LOT-1'));
});

test('mixed provenance survives the exported report and manifest',()=>{
  const mixed={...caseData,mode:'uploaded',provenance:{notice:'uploaded',inventory:'sample',shipments:'sample'}};
  const html=exportReport(mixed,analysis);
  assert.ok(html.includes('Mixed: includes synthetic data'));
  assert.ok(html.includes('Inventory: sample'));
  assert.ok(exportManifest(mixed,analysis).includes('source_provenance'));
});

test('customer drafts group case and whitespace variants but exclude unresolved shipments',()=>{
  const groups=customerGroups([{id:'R1',status:'affected',shipments:[{customer:'Lakeview Market',quantity:16},{customer:' lakeview  market ',quantity:8}]},{id:'R2',status:'review',shipments:[{customer:'Lakeview Market',quantity:10}]}]);
  assert.equal(groups.length,1);
  assert.equal(groups[0].quantity,24);
  assert.equal(groups[0].name,'Lakeview Market');
});

test('hold status only reports a hold for affected records with a confirmed action',()=>{
  const affected={...analysis,results:[{...analysis.results[0],status:'affected'}]};
  assert.ok(exportManifest(caseData,affected).includes('Practice hold recorded'));
  assert.ok(exportManifest({...caseData,mode:'uploaded'},affected).includes('Operator hold recorded'));
  assert.ok(exportManifest({...caseData,actions:{}},affected).includes('No hold confirmation'));
  const reviewCsv=exportManifest(caseData,analysis);
  assert.ok(reviewCsv.includes('No hold confirmation'));
  assert.ok(!reviewCsv.includes('hold recorded'));
});

test('manifest has BOM, CRLF rows, doubled quotes and neutralises indented or tab-led formulas',()=>{
  const records=[{...caseData.records[0],product:'  =1+1',location:'\tcmd',brand:'Say "hi"'}];
  const csv=exportManifest({...caseData,records},analysis);
  assert.ok(csv.startsWith('﻿"record_id"'));
  assert.ok(csv.endsWith('\r\n'));
  assert.equal(csv.split('\r\n').length,3);
  assert.ok(csv.includes(`"'  =1+1"`));
  assert.ok(csv.includes(`"'\tcmd"`));
  assert.ok(csv.includes('"Say ""hi"""'));
});

test('exports refuse an analysis that references records missing from the inventory',()=>{
  const stale={...analysis,results:[{...analysis.results[0],id:'GONE'}]};
  assert.throws(()=>exportManifest(caseData,stale),/Run the trace again/);
  assert.throws(()=>exportReport(caseData,stale),/Run the trace again/);
});
test('report and manifest ignore inherited properties when a record id is toString', () => {
  const data = { ...caseData, records: [{ ...caseData.records[0], id: 'toString', lot: '' }], shipments: [], resolutions: {}, actions: {} };
  const result = { ...analysis.results[0], id: 'toString', shipments: [] };
  const html = exportReport(data, { ...analysis, results: [result] }, true);
  assert.ok(!html.includes('Operator verification'));
  assert.ok(html.includes('Not recorded'));
  assert.ok(!exportManifest(data, { ...analysis, results: [result] }).includes('function'));
});
