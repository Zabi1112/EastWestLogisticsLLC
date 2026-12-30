import test from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import fs from 'node:fs'
const context = vm.createContext({ Date, console, Utilities: { formatDate: value => value.toISOString().slice(0, 10) } })
vm.runInContext(fs.readFileSync(new URL('./carrier-earnings.gs', import.meta.url), 'utf8'), context)
test('different source date orders and invalid dates', () => {
 assert.equal(context.earningsDate_('6-17','MD',2026,'UTC'),'2026-06-17')
 assert.equal(context.earningsDate_('24-9','DM',2026,'UTC'),'2026-09-24')
 assert.equal(context.earningsDate_(new Date('2026-09-24'),'DM',2026,'UTC'),'2026-09-24')
 assert.throws(()=>context.earningsDate_('31-2','DM',2026,'UTC'))
})
test('dotted November dates fall in separate weeks and the same month', () => {
 const entries = [['11.13',5400],['11.16',7600]].map(([text,gross]) => ({
   date: context.earningsDate_(text,'MD',2026,'UTC'), cents: gross * 100
 }))
 const { weekly, monthly } = context.aggregateCarrierEarnings_(entries)
 assert.equal(weekly[1].id,'2026-11-09')
 assert.equal(weekly[1].rows[4].gross,5400)
 assert.equal(weekly[0].id,'2026-11-16')
 assert.equal(weekly[0].rows[0].gross,7600)
 assert.equal(monthly[0].rows.reduce((sum,row)=>sum+row.gross,0),13000)
 assert.equal(context.earningsDate_('16.11.2027','DM',2026,'UTC'),'2027-11-16')
 assert.throws(()=>context.earningsDate_('11.31','MD',2026,'UTC'))
})
test('currency cents and invalid or missing rates', () => {
 assert.equal(context.earningsCents_('$4,450.25'),445025)
 assert.equal(context.earningsCents_(1900),190000)
 assert.throws(()=>context.earningsCents_(''))
 assert.throws(()=>context.earningsCents_('TBD'))
})
test('combined totals and week/month boundaries never double count', () => {
 const result=context.aggregateCarrierEarnings_([{date:'2026-08-31',cents:10025},{date:'2026-09-01',cents:20050},{date:'2026-09-06',cents:30000},{date:'2026-09-07',cents:40000}])
 const total = reports => reports.reduce((sum,r)=>sum+r.rows.reduce((n,x)=>n+x.gross,0),0)
 assert.equal(total(result.weekly),1000.75)
 assert.equal(total(result.monthly),1000.75)
 assert.equal(result.weekly.length,2)
 assert.equal(result.monthly.length,2)
 assert.equal(result.weekly[1].rows[0].gross,100.25)
})
test('only DONE rows count; prefilled blank rows ignored; incomplete DONE fails', () => {
 const row=(date,rate,status)=>[date,rate,...Array(11).fill(''),status]
 let rows=[row('9-24',100,'DONE'),row('9-25',200,'ACTIVE'),row('','','DONE')]
 const header=['Date','Booking Rate',...Array(11).fill(''),'UPDATE STATUS']
 context.EARNINGS_SOURCES=[{id:'test',gid:0,order:'MD',year:2026}]
 context.PropertiesService={getScriptProperties:()=>({getProperty:()=>null})}
 context.SpreadsheetApp={openById:()=>({getSpreadsheetTimeZone:()=> 'UTC',getSheets:()=>[{getLastColumn:()=>header.length,getSheetId:()=>0,getLastRow:()=>rows.length+3,getRange:(start)=>({getDisplayValues:()=>start === 3 ? [header] : rows.map(row => row.map(String)),getValues:()=>rows})}]})}
 let result=context.buildCarrierEarnings()
 assert.equal(result.monthly[0].rows.reduce((n,r)=>n+r.gross,0),100)
 rows.push(row('9-26','','DONE'))
 assert.throws(()=>context.buildCarrierEarnings(),/missing date or booking rate/)
})

test('imported native dates use visible MD dates, including past-date swaps', () => {
 const cases=[['6-10','2026-10-06',2050,'2026-06'],['7-11','2026-11-07',3700,'2026-07'],['8-12','2026-12-08',6000,'2026-08'],['7-10','2026-10-07',8300,'2026-07'],['9-11','2026-11-09',5650,'2026-09'],['8-10','2026-10-08',7300,'2026-08'],['7-10','2026-10-07',100,'2026-07'],['7-10','2026-10-07',4800,'2026-07'],['6-4','2026-04-06',4450,'2026-06']]
 const rows=cases.map(([,raw,rate])=>[new Date(raw),rate,...Array(11).fill(''),'DONE'])
 const displays=rows.map((row,i)=>row.map((value,j)=>j===0?cases[i][0]:String(value)))
 const header=['Date','Booking Rate',...Array(11).fill(''),'UPDATE STATUS']
 context.EARNINGS_SOURCES=[{id:'test',gid:0,order:'MD',year:2026}]
 context.PropertiesService={getScriptProperties:()=>({getProperty:()=>null})}
 context.SpreadsheetApp={openById:()=>({getSpreadsheetTimeZone:()=> 'UTC',getSheets:()=>[{getLastColumn:()=>header.length,getSheetId:()=>0,getLastRow:()=>rows.length+3,getRange:(start)=>({getDisplayValues:()=>start===3?[header]:displays,getValues:()=>rows})}]})}
 const result=context.buildCarrierEarnings()
 const expected={}
 for(const [,,rate,month] of cases) expected[month]=(expected[month]||0)+rate
 assert.equal(result.monthly.length,4)
 for(const report of result.monthly) assert.equal(report.rows.reduce((n,r)=>n+r.gross,0),expected[report.id])
 assert.equal(context.earningsDate_('5-8','DM',2026,'UTC'),'2026-08-05')
 assert.equal(context.earningsDate_('6-10-2027','MD',2026,'UTC'),'2027-06-10')
})

test('private settings reload links and read shifted headers without counting booking status', () => {
 const link='https://docs.google.com/spreadsheets/d/example/edit?gid=0#gid=0'
 const config=[[link,'DM',2026,3]]
 const settings={getSheetByName:()=>({getLastRow:()=>config.length+1,getRange:()=>({getValues:()=>config})})}
 const header=['Load Number','Date','Booking Rate','Booking Status',' UPDATE  STATUS ']
 const rows=[['123','23-9',500,'BOOK','DONE'],['124','24-9',600,'DONE','PENDING']]
 const sheet={getSheetId:()=>0,getLastColumn:()=>header.length,getLastRow:()=>5,
   getRange:start=>({getDisplayValues:()=>start===3?[header]:rows,getValues:()=>rows})}
 context.PropertiesService={getScriptProperties:()=>({getProperty:()=>'settings'})}
 context.SpreadsheetApp={openById:id=>id==='settings'?settings:{getSheets:()=>[sheet],getSpreadsheetTimeZone:()=>'UTC'}}
 const gross=()=>context.buildCarrierEarnings().monthly[0].rows[3].gross
 assert.equal(gross(),500)
 config.push([link.replace('example','another'),'DM',2026,3])
 assert.equal(gross(),1000)
 config.push(config[0])
 assert.throws(gross,/Duplicate/)
 config.pop()
 header[1]='Load Date'
 assert.equal(gross(),1000)
 header[0]='Date'
 header[1]='Date'
 assert.throws(gross,/Multiple date columns/)
 header[0]='Load Number'
 const original=sheet.getRange
 sheet.getRange=start=>start===1?{getDisplayValues:()=>[[],[],[],header]}:start===3?{getDisplayValues:()=>[[]]}:original(start-1)
 sheet.getLastRow=()=>6
 assert.equal(gross(),1000)
 sheet.getRange=original
 header[4]='Other'
 assert.throws(gross,/update status/)
})
