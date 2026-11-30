import {z} from 'zod';
const text=z.string().min(1).max(400);
export const participationSchema=z.strictObject({
 audience:text.nullable(),conditions:z.array(text).max(12),unknownMaterial:z.array(text).max(8),conflicts:z.array(text).max(8),
 fees:z.array(z.strictObject({phase:text,amount:z.number().finite().min(0),currency:z.string().regex(/^[A-Z]{3}$/).nullable(),scope:text,unit:z.enum(['team','person','entry']),sourceUrl:z.url({protocol:/^https$/}),quote:text})).max(8),
 feeCoverage:z.enum(['complete','entry-only','unknown']),
});
export type Participation=z.infer<typeof participationSchema>;
// Deterministic extraction only. Unknown coverage is retained, never interpreted as free.
export function participationClaims(text:string,url:string,audience?:string):Participation{
 const conditions:string[]=[],unknownMaterial:string[]=[],conflicts:string[]=[],fees:Participation['fees']=[];
 const none=/Eligibility restrictions\s*:\s*None|Restrictions d'éligibilité\s*:\s*Aucune|قيود الأهلية\s*:\s*لا توجد/i.test(text);
 const who=audience??/(?:Who can participate|Eligible participants|Public cible|Ouvert aux?)\s*:\s*([^\n.!?]{1,250})/iu.exec(text)?.[1]??(none?'Organizer explicitly states no eligibility restrictions':null);
 if(!who)unknownMaterial.push('audience_unverified');
 for(const m of text.matchAll(/équipes de \d+ membres exactement|teams? of (?:up to )?\d+(?:[–-]\d+| to \d+)?(?: members)?|each person can be in only one team/giu))if(!conditions.includes(m[0]))conditions.push(m[0]);
 if(/(?:eligibility|participation|age restrictions|nationality|residence|affiliation)[^.!?]{0,60}(?:to be announced|not published|TBA|subject to unpublished|see (?:the )?full rules)|conditions[^.!?]{0,60}règlement non publié/iu.test(text))unknownMaterial.push('additional_rules_unverified');
 const allFree=/no mandatory fees (?:in|for) any round|all rounds (?:are )?free|aucun frais obligatoire[^.!?]{0,30}toutes les phases/iu.exec(text);
 const roundOneFree=/(?:registering|registration) and round 1 are free/iu.exec(text);
 const entryFree=allFree??roundOneFree??/(?:registering and round 1 are free|registration and round 1 are free|registration is free|register for free)/iu.exec(text);
 if(entryFree)fees.push({phase:allFree?'All rounds':roundOneFree?'Registration / Round 1':'Registration',amount:0,currency:null,scope:'All teams',unit:'team',sourceUrl:url,quote:entryFree[0]});
 for(const m of text.matchAll(/(?:US\$|USD|₹|INR|MAD|EUR)\s*\d+(?:\.\d{1,2})?\s*(?:fee )?per (?:team|person)(?: (?:(?:for )?teams? )?(?:in|outside) India)?/giu)){
  const prefix=text.slice(0,m.index!).split(/[.!?\n]/).at(-1)??'',moneyContext=prefix.slice(-180)+' '+m[0]+' '+text.slice(m.index!+m[0].length,m.index!+m[0].length+35);
  if(!/fee|pay|paid|cost|frais|mandatory/i.test(moneyContext)||/prize|award|prizes/i.test(prefix.slice(-70))&&!/(?:fee|pay|paid|cost|frais)[^.!?]{0,50}$/i.test(prefix))continue;
  const context=text.slice(Math.max(0,m.index!-140),m.index!+m[0].length+100),currency=/^(?:US\$|USD)/i.test(m[0])?'USD':/^(?:₹|INR)/i.test(m[0])?'INR':m[0].slice(0,3).toUpperCase();
  const after=text.slice(m.index!+m[0].length,m.index!+m[0].length+55),country=/outside India/i.test(m[0])?'outside':/\bin India/i.test(m[0])?'in':/^(?: for teams?)? outside India/i.test(after)?'outside':/^(?: for teams?)? in India/i.test(after)?'in':null,scope=country==='outside'?'Teams outside India':country==='in'?'Teams in India':'Unspecified';
  const allRoundPaid=/all.round mandatory fee|mandatory fee for the entire event|frais obligatoires pour toutes les phases/i.test(context),phase=/round 2|next round|second round/i.test(context)?'Round 2':allRoundPaid?'All rounds':'Unspecified phase',fee={phase,amount:Number(/\d+(?:\.\d{1,2})?/.exec(m[0])![0]),currency,scope:scope==='Unspecified'&&allRoundPaid?'All eligible entrants':scope,unit:/per person/i.test(m[0])?'person' as const:'team' as const,sourceUrl:url,quote:m[0]};
  if(!fees.some(f=>f.phase===fee.phase&&f.currency===fee.currency&&f.amount===fee.amount&&f.scope===fee.scope&&f.unit===fee.unit))fees.push(fee);
 }
 if(allFree&&fees.some(f=>f.amount>0))conflicts.push('fee_free_vs_paid_conflict');
 for(let i=fees.length-1;i>=0;i--){const f=fees[i]!;if(f.scope==='Unspecified'&&fees.some(g=>g!==f&&g.scope!=='Unspecified'&&g.phase===f.phase&&g.currency===f.currency&&g.amount===f.amount&&g.unit===f.unit))fees.splice(i,1);}
 if(fees.some(f=>f.scope==='Unspecified'||f.phase==='Unspecified phase'))unknownMaterial.push('fee_scope_unverified');
 for(const m of text.matchAll(/(?:must be|aged) \d+(?: (?:years old|or older|and above))?|(?:reserved for|réservé aux?)[^.!?\n]{1,150}/giu))conditions.push(m[0]);
 for(const a of fees)for(const b of fees)if(a.phase===b.phase&&a.scope===b.scope){if(a.currency!==b.currency)conflicts.push('fee_currency_conflict');else if(a.amount!==b.amount||a.unit!==b.unit)conflicts.push('fee_amount_conflict');}
 if(/no code submission is needed during/i.test(text)&&/(?:before round 2 closes,?\s*submit your code|submit your code[^.!?]{0,100}before round 2 closes)/i.test(text))conflicts.push('submission_instructions_conflict');
 if(/only (?:current )?students/i.test(text)&&/working professionals (?:are )?(?:welcome|eligible)/i.test(text))conflicts.push('eligibility_audience_conflict');
 if(conditions.length>12)unknownMaterial.push('conditions_truncated');if(fees.length>8)unknownMaterial.push('fees_truncated');
 const complete=!!allFree||fees.some(f=>f.phase==='All rounds'&&f.scope==='All eligible entrants')||!!roundOneFree&&/two (?:24.hour )?rounds/i.test(text)&&fees.some(f=>f.phase==='Round 2'&&f.scope==='Teams outside India')&&fees.some(f=>f.phase==='Round 2'&&f.scope==='Teams in India');
 if(!complete)unknownMaterial.push('fees_unverified');
 return participationSchema.parse({audience:who,conditions:[...new Set(conditions)].slice(0,12),unknownMaterial:[...new Set(unknownMaterial)],conflicts:[...new Set(conflicts)],fees:fees.slice(0,8),feeCoverage:complete?'complete':entryFree?'entry-only':'unknown'});
}
