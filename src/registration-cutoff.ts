// Uncertainty bounds do not assign a time or zone to a published calendar date.
export type RegistrationCheck={url:string;checkedAt:string;responseHash:string;status:'open'|'closed'|'unknown'};
export const finalDayFreshnessMs=15*60*1000;
const civil=(now:Date,zone:string)=>new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'}).format(now);
export function registrationCutoff(deadline:string|null,zone:string|null,now:Date,check?:RegistrationCheck,applicationUrl?:string|null):'before'|'fresh-open'|'uncertain'|'expired'{
 if(!deadline)return 'before';
 if(deadline.includes('T'))return now.getTime()>=Date.parse(deadline)?'expired':'before';
 const earliest=zone?civil(now,zone):new Date(now.getTime()+14*3600000).toISOString().slice(0,10);
 const latest=zone?civil(now,zone):new Date(now.getTime()-12*3600000).toISOString().slice(0,10);
 if(latest>deadline)return 'expired';if(earliest<deadline)return 'before';
 const observed=check?new Date(check.checkedAt):null;
 const checkedDuringClosingDay=observed&&(zone?civil(observed,zone):new Date(observed.getTime()+14*3600000).toISOString().slice(0,10))>=deadline;
 const age=check?now.getTime()-Date.parse(check.checkedAt):Infinity;
 return checkedDuringClosingDay&&check?.status==='open'&&check.url===applicationUrl&&age>=0&&age<=finalDayFreshnessMs?'fresh-open':'uncertain';
}
