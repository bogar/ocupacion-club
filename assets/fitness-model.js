/* Franjas de fitness a partir de lecturas reales del aforo general. */
(function(root,factory){
 const api=factory();
 if(typeof module==='object'&&module.exports)module.exports=api;
 if(root)root.OcupacionFitness=api;
})(typeof window!=='undefined'?window:null,function(){
 'use strict';
 const SLOT_MINUTES=30;
 const MIN_DAYS=3;
 const HOLIDAY=7;
 const WEEKDAY_HOURS=[6*60+30,22*60+30];
 const SATURDAY_HOURS=[8*60,21*60];
 const HOLIDAY_HOURS=[8*60,14*60];
 const HOLIDAYS={
  2026:new Set(['01-01','01-06','04-03','04-06','05-01','05-25','06-24',
   '08-15','09-11','09-24','10-12','12-08','12-25','12-26']),
  2027:new Set(['01-01','01-06','03-26','03-29','05-01','05-17','06-24',
   '09-11','09-24','10-12','11-01','12-06','12-08','12-25'])
 };
 // Horarios especiales anunciados por fecha. null indica cierre.
 const DATE_HOURS={
  '2026-01-01':null,
  '2026-01-06':[8*60,13*60+30]
 };

 function halfHourMean(slot){
  if(!slot)return null;
  const [first,second]=slot;
  if(!first.count||!second.count)return null;
  return (first.sum/first.count+second.sum/second.count)/2;
 }

 function bestSlot(slots,weekday,duration){
  const fullHour=duration===2*SLOT_MINUTES;
  let best=null;
  for(const [start,dates] of slots){
   const nextDates=fullHour?slots.get(start+SLOT_MINUTES):dates;
   if(!nextDates)continue;
   let days=0,total=0;
   for(const [day,readings] of dates){
    const first=halfHourMean(readings);
    const second=fullHour?halfHourMean(nextDates.get(day)):first;
    if(first===null||second===null)continue;
    total+=(first+second)/2;
    days++;
   }
   if(days<MIN_DAYS)continue;
   const mean=total/days;
   if(!best||mean<best.mean||(mean===best.mean&&start<best.start)){
    best={weekday,start,end:start+duration,days,mean};
   }
  }
  return best;
 }

 function recommend(rows,getInfo,duration=SLOT_MINUTES){
  if(duration!==SLOT_MINUTES&&duration!==2*SLOT_MINUTES)throw RangeError('Duración de franja inválida');
  const groups=Array.from({length:8},()=>new Map());
  let calendarIncomplete=false;
  for(const row of rows){
   if(!Number.isSafeInteger(row.people)||row.people<0||
      (row.mode!==undefined&&row.mode!=='measured'))continue;
   const {day,weekday,minute}=getInfo(row.time);
   const calendar=HOLIDAYS[day.slice(0,4)];
   if(!calendar){calendarIncomplete=true;continue;}
   const holiday=calendar.has(day.slice(5));
   const hasOverride=Object.hasOwn(DATE_HOURS,day);
   // Un día con horario excepcional no representa su día semanal habitual.
   if(hasOverride&&!holiday)continue;
   const hours=hasOverride?DATE_HOURS[day]:
    holiday||weekday===6?HOLIDAY_HOURS:weekday===5?SATURDAY_HOURS:WEEKDAY_HOURS;
   if(!hours)continue;
   const start=Math.floor(minute/SLOT_MINUTES)*SLOT_MINUTES;
   if(start<hours[0]||start+SLOT_MINUTES>hours[1])continue;
   const slots=groups[holiday?HOLIDAY:weekday];
   if(!slots.has(start))slots.set(start,new Map());
   const dates=slots.get(start);
   if(!dates.has(day))dates.set(day,[{sum:0,count:0},{sum:0,count:0}]);
   const half=dates.get(day)[minute-start<(SLOT_MINUTES/2)?0:1];
   half.sum+=row.people;
   half.count++;
  }
  const bestByDay=groups.map((slots,weekday)=>bestSlot(slots,weekday,duration));
  const holiday=bestByDay.pop();
  const slots=bestByDay.filter(Boolean).sort((a,b)=>a.mean-b.mean||a.weekday-b.weekday);
  if(holiday)slots.push(holiday);
  return {slots,hasHoliday:!!holiday,calendarIncomplete};
 }

 return {recommend,HOLIDAY};
});
