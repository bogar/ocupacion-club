'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {recommend,HOLIDAY}=require('../assets/fitness-model');
const {dailyBuckets}=require('../assets/heatmap-model');

const clock=new Intl.DateTimeFormat('en-GB',{
 timeZone:'Europe/Madrid',year:'numeric',month:'2-digit',day:'2-digit',
 weekday:'short',hour:'2-digit',minute:'2-digit',hourCycle:'h23'
});
function info(time){
 const parts=Object.fromEntries(clock.formatToParts(time)
  .filter(part=>part.type!=='literal').map(part=>[part.type,part.value]));
 const hour=Number(parts.hour);
 return {day:parts.year+'-'+parts.month+'-'+parts.day,hour,
  weekday:['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].indexOf(parts.weekday),
  minute:hour*60+Number(parts.minute)};
}
function rows(days,samples){
 return days.flatMap(entry=>{
  const [day,offset]=Array.isArray(entry)?entry:[entry,'+01:00'];
  return samples.map(([time,people,mode])=>({time:new Date(day+'T'+time+':00'+offset),people,mode}));
 });
}
function slot(weekday,start,mean,days=3){
 return {weekday,start,end:start+30,mean,days};
}

const mondays=['2026-11-23','2026-11-30','2026-12-07'];
const tuesdays=['2026-11-24','2026-12-01','2026-12-15'];

test('laborable: la primera franja empieza a las 06:30 y excluye lecturas anteriores',()=>{
 const pattern=rows(mondays,[['06:00',0],['06:15',0],['06:29',0],
  ['06:30',20],['06:45',24],['07:00',40],['07:15',42]]);
 assert.deepEqual(recommend(pattern,info).slots,[slot(0,390,22)]);
});

test('laborable: admite 22:00–22:30 y excluye las 22:30 exactas',()=>{
 const pattern=rows(mondays,[['22:00',40],['22:15',44],['22:30',0],['22:45',0]]);
 assert.deepEqual(recommend(pattern,info).slots,[slot(0,1320,42)]);
});

for(const {day,dates,close,last} of [
 {day:5,dates:['2026-11-21','2026-11-28','2026-12-05'],close:'21:00',last:'20:30'},
 {day:6,dates:['2026-11-22','2026-11-29','2026-12-06'],close:'14:00',last:'13:30'}
]){
 test('fin de semana: respeta la apertura y el cierre de '+close,()=>{
  const closeMinute=Number(close.slice(0,2))*60;
  const pattern=rows(dates,[['07:30',0],['07:45',0],['08:00',10],['08:15',12],
   [last,20],[last.slice(0,2)+':45',22],[close,0],[close.slice(0,2)+':15',0]]);
  assert.deepEqual(recommend(pattern,info).slots,[slot(day,480,11)]);
  assert.deepEqual(recommend(pattern.filter(row=>info(row.time).minute!==480),info).slots,
   [slot(day,closeMinute-30,21)]);
 });
}

test('los festivos nacionales, autonómicos y locales se agrupan aparte y cierran a las 14:00',()=>{
 const ordinary=rows(tuesdays,[['08:00',90],['08:15',92]]);
 const holidays=rows([['2026-09-24','+02:00'],'2026-12-08','2026-12-26'],[
  ['07:30',0],['07:45',0],['08:00',10],['08:15',12],['14:00',0],['14:15',0]
 ]);
 assert.deepEqual(recommend([...ordinary,...holidays],info),{
  slots:[slot(1,480,91),slot(HOLIDAY,480,11)],hasHoliday:true,calendarIncomplete:false
 });
 assert.equal(recommend([...ordinary,...holidays.slice(0,12)],info).hasHoliday,false);
});

test('aplica las excepciones de cierre completo y cierre anticipado',()=>{
 const pattern=rows(['2026-01-01','2026-01-06','2026-12-08','2026-12-26'],
  [['13:30',20],['13:45',24]]);
 assert.deepEqual(recommend(pattern,info).slots,[]);
 const earlier=rows(['2026-01-01','2026-01-06','2026-12-08','2026-12-26'],
  [['13:00',20],['13:15',24]]);
 assert.deepEqual(recommend(earlier,info).slots,[slot(HOLIDAY,780,22)]);
});

test('exige dos cuartos medidos en tres fechas y conserva el cero medido',()=>{
 const incomplete=[...rows(mondays.slice(0,2),[['08:00',0],['08:15',0]]),
  ...rows(mondays.slice(2),[['08:00',0],['08:10',0],['08:15',0,'estimated_closed'],
   ['08:25',0,'estimated_missing']])];
 assert.deepEqual(recommend(incomplete,info).slots,[]);
 const measured=rows(mondays.slice(2),[['08:19',0,'measured']]);
 assert.deepEqual(recommend([...incomplete,...measured],info).slots,[slot(0,480,0)]);
});

test('cada jornada y cada cuarto de hora pesan lo mismo aunque falten muestras',()=>{
 const pattern=[
  ...rows(mondays.slice(0,1),[['08:00',50],['08:05',50],['08:10',50],['08:15',10]]),
  ...rows(mondays.slice(1,2),[['08:00',6],['08:15',12]]),
  ...rows(mondays.slice(2),[['08:00',18],['08:15',24]])
 ];
 assert.deepEqual(recommend(pattern,info).slots,[slot(0,480,20)]);
});

test('los cambios de hora preservan la franja local en primavera y otoño',()=>{
 for(const days of [
  [['2026-03-22','+01:00'],['2026-03-29','+02:00'],['2026-04-12','+02:00']],
  [['2026-10-18','+02:00'],['2026-10-25','+01:00'],['2026-11-08','+01:00']]
 ]){
  assert.deepEqual(recommend(rows(days,[['08:00',15],['08:15',25]]),info).slots,[slot(6,480,20)]);
 }
});

test('un año sin calendario no se clasifica como laborable',()=>{
 const unknown=rows(['2028-01-04','2028-01-11','2028-01-18'],[['08:00',0],['08:15',0]]);
 const known=rows(mondays,[['08:00',20],['08:15',24]]);
 assert.deepEqual(recommend([...known,...unknown],info),{
  slots:[slot(0,480,22)],hasHoliday:false,calendarIncomplete:true
 });
});

test('el mapa de calor general conserva las observaciones fuera del horario de fitness',()=>{
 const day='2026-12-08';
 const pattern=rows([day],[['19:00',55],['19:15',65]]);
 assert.deepEqual(recommend(pattern,info).slots,[]);
 assert.deepEqual(dailyBuckets(pattern,[day],info)[0][19-6],{mean:60,days:1});
});
