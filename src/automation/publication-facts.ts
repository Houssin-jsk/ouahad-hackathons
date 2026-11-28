import {elapsed} from '../model.ts';
import {registrationCutoff,type RegistrationCheck} from '../registration-cutoff.ts';
import {participationSchema} from '../participation.ts';
export const publicationPolicyVersion=2;
// Factual assessment only. Source authorization, signatures, freshness, duplicates
// and owner rollout permissions remain separate mandatory gate checks.
export function assessPublicationFacts(f:Record<string,unknown>,category:string,now:Date){
 const reasons:string[]=[];
 for(const key of ['title','organizer','eventStart','eventEnd','format','registrationDeadline','registrationStatus','applicationUrl'])if(!f[key])reasons.push('missing_'+key);
 if(f.registrationStatus!=='open'||(f.registrationCheck as RegistrationCheck|undefined)?.status==='closed')reasons.push('registration_not_open');
 const zone=typeof f.timeZone==='string'?f.timeZone:null;
 if(typeof f.registrationDeadline==='string'){
  const state=registrationCutoff(f.registrationDeadline,zone,now,f.registrationCheck as RegistrationCheck|undefined,typeof f.applicationUrl==='string'?f.applicationUrl:null);
  if(state==='expired')reasons.push('registration_expired');if(state==='uncertain')reasons.push('final_day_open_unverified');
 }
 if(typeof f.eventEnd==='string'&&elapsed(f.eventEnd,zone,now))reasons.push('event_finished');
 if(f.registrationDeadline&&f.eventEnd&&String(f.registrationDeadline).slice(0,10)>String(f.eventEnd).slice(0,10))reasons.push('deadline_after_event');
 const parsed=participationSchema.safeParse(f.participation);
 if(!parsed.success)reasons.push('participation_unverified');else{
  const p=parsed.data;if(!p.audience)reasons.push('eligibility_audience_unverified');
  if(p.unknownMaterial.some(r=>r!=='fees_unverified'&&r!=='audience_unverified'))reasons.push('material_conditions_unverified');
  if(p.feeCoverage!=='complete')reasons.push('mandatory_fees_unverified');
  if(p.conflicts.length)reasons.push(...p.conflicts);
 }
 if(category==='international-online'&&(f.eligibility!=='confirmed'||f.format!=='online'))reasons.push('morocco_eligibility_unverified');
 if(category==='morocco'&&(f.countryCode!=='MA'||!f.city||!['in-person','hybrid'].includes(String(f.format))))reasons.push('morocco_location_unverified');
 return {reasons:[...new Set(reasons)],participation:parsed.success?parsed.data:null};
}
