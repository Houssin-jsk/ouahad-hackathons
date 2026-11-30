import {participationSchema} from '../participation.ts';
import {participationDisclosure} from './catalog-page.ts';
import {randomUUID} from 'node:crypto';
import {html,published,date as catalogDate,layout,parseFilters} from './catalog-page.ts';
import {z} from 'zod';
import {privateHref} from './private-page.ts';
import {catalogIcon} from './catalog-icons.ts';
import {discoveryText,type DiscoveryWord} from './discovery-i18n.ts';
import type {Language} from './i18n.ts';
import type {Session} from '../private/session.ts';
import {discoverySources} from '../discovery-config.ts';
import {dateControls} from '../private/stage-form.ts';
import {dateFields,needsAcknowledgement} from '../discovery/review.ts';
import {factStates,type DeskCandidate,type Facts,deskInbox,deskOverview} from '../discovery/read.ts';
import type {manualAvailability} from '../discovery/run.ts';
import type {inspectSync} from '../sync.ts';

const base='/admin/discovery';
const href=(path:string,lang:Language)=>html(privateHref(path,lang));
const hidden=(key:string,value:string)=>`<input type="hidden" name="${key}" value="${html(value)}">`;
const sourceDate=z.union([z.iso.date(),z.iso.datetime({offset:true})]);
function date(value:string,lang:Language){return sourceDate.safeParse(value).success?catalogDate(value,lang):published(value);}
function sourceControls(value:unknown,zone:unknown){
 if(!sourceDate.safeParse(value).success)return {date:'',time:''};
 try{return dateControls(String(value),typeof zone==='string'?zone:null);}catch{return {date:'',time:''};}
}
function safeLink(url:unknown,label:string){
 try{const parsed=new URL(String(url));if(!['https:','http:'].includes(parsed.protocol)||parsed.username||parsed.password)return '';}
 catch{return '';}
 return `<a class="desk-source-link" href="${html(String(url))}" rel="noreferrer"><bdi dir="auto">${html(label)}</bdi> ${catalogIcon('external-link')}</a>`;
}
const show=(value:unknown,unknown:string)=>value===null||value===undefined||value===''?html(unknown):typeof value==='object'?published(JSON.stringify(value)):published(String(value));
function factValue(key:string,value:unknown,lang:Language){
 const t=discoveryText(lang);
 if(value==null||value===''||value==='unknown')return html(t.unknown);
 if(dateFields.includes(key as typeof dateFields[number])&&typeof value==='string')return date(value,lang);
 if(key==='moroccoEligibility'){
  const e=value as {status?:string;note?:string};return html(e.status==='confirmed'?t.eligible:e.status==='excluded'?t.excluded:t.unknown)+(e.note?' · '+published(e.note):'');
 }
 const enums:Record<string,string>={morocco:t.morocco,'international-online':t.international,online:t.online,'in-person':t.inPerson,hybrid:t.hybrid,open:t.open,closed:t.closed};
 return typeof value==='string'&&['category','format','registrationStatus'].includes(key)?html(enums[value]??value):show(value,t.unknown);
}
const status=(value:string,lang:Language)=>{const t=discoveryText(lang);return `<span class="desk-status desk-status-${html(value)}">${html(t[value as DiscoveryWord]??(value==='failed'?t.errorOutcome:value))}</span>`;};
export function deskPage(title:string,body:string,lang:Language,path:string,session:Session,replay=false){
 const t=discoveryText(lang);
 const nav=[['',t.overview],['/sources',t.sources],['/inbox',t.inbox],['/automation',lang==='ar'?'الأتمتة':lang==='fr'?'Automatisation':'Automation']].map(([suffix,label])=>`<a href="${href(base+suffix,lang)}"${path.split('?')[0]===base+suffix?' aria-current="page"':''}>${label}</a>`).join('');
 return layout(title,'detail',`<div class="private-shell discovery-desk"><header class="private-heading"><div><p class="kicker">${t.owner}</p><h1>${published(title)}</h1><p class="private-subtitle">${t.intro}</p></div><p class="desk-owner">${catalogIcon('check')}${published(session.name??t.owner)}</p></header>
  ${replay?`<p class="desk-replay">${catalogIcon('clock')}${t.replay}</p>`:''}<nav class="desk-tabs" aria-label="${t.desk}">${nav}</nav>${body}</div>`,
 {filters:parseFilters(new URLSearchParams({lang})),section:'/',pagePath:path,sectionLabel:t.desk});
}
export function overviewPage(data:Awaited<ReturnType<typeof deskOverview>>,availability:Awaited<ReturnType<typeof manualAvailability>>,lang:Language,session:Session,replay=false,manualAllowed=false){
 const t=discoveryText(lang),last=data.status.recentRuns[0];
 const metrics=[[t.active,data.active],[t.newFinds,data.latest],[t.awaiting,(data.summary.pending??0)+(data.summary.deferred??0)],[t.duplicates,data.summary.duplicate??0],[t.failed,data.failed]];
 return deskPage(t.desk,`<dl class="desk-metrics" aria-label="${t.overview}">${metrics.map(([label,n])=>`<div><dt>${label}</dt><dd>${n}</dd></div>`).join('')}</dl>
  <section class="desk-run-panel"><div><h2>${t.lastRun}</h2><p>${last?date(last.started_at,lang):t.noRuns}</p><p class="help">${t.noChange}</p></div><form method="post" action="${href(base+'/run',lang)}">${hidden('csrf',session.csrf)}${hidden('command',randomUUID())}<button class="btn btn-primary"${availability.available&&manualAllowed?'':' disabled'}>${catalogIcon('arrow-right')}${replay?t.runReplay:t.run}</button></form><p class="help">${manualAllowed?t.runHelp:t.runUnavailable}</p>${manualAllowed&&!availability.available&&availability.next?`<p class="help">${t.nextRun}: ${date(availability.next,lang)}</p>`:''}</section>
  <section class="desk-section"><h2>${t.runs}</h2>${last?`<ol class="desk-run-history">${data.status.recentRuns.map(run=>`<li><a href="${href(base+'/runs/'+encodeURIComponent(run.id),lang)}">${date(run.started_at,lang)} ${catalogIcon('arrow-right')}</a><bdi>${html(run.trigger)}</bdi></li>`).join('')}</ol>`:`<p>${t.noRuns}</p>`}</section>`,lang,base,session,replay);
}
export function sourcesPage(data:Awaited<ReturnType<typeof deskOverview>>,lang:Language,session:Session,replay=false){
 const t=discoveryText(lang);
 return deskPage(t.sources,`<p class="desk-note">${t.configHelp}</p><div class="desk-source-grid">${discoverySources.map(source=>{
 const health=data.status.sources.find(s=>s.source===source.id),latest=health?.latest;
 return `<article class="desk-surface"><div class="desk-section-heading"><h2>${published(source.name)}</h2>${status(source.enabled?'enabled':'disabled',lang)}</div>${safeLink(source.url,source.url)}<dl class="desk-pairs"><div><dt>${t.type}</dt><dd>${source.kind==='hack-club'?'API':'RSS'}</dd></div><div><dt>${t.scope}</dt><dd>${source.category==='morocco'?t.morocco:t.international}</dd></div><div><dt>${t.verification}</dt><dd>${status(!latest?'never':['failed','abandoned'].includes(latest.outcome)?'errorOutcome':health?.stale?'staleSource':'healthy',lang)}</dd></div><div><dt>${t.lastSuccess}</dt><dd>${health?.lastSuccessAt?date(health.lastSuccessAt,lang):t.never}</dd></div><div><dt>${t.lastError}</dt><dd>${latest?.error?published(latest.error):t.unknown}</dd></div></dl></article>`;
 }).join('')}</div>`,lang,base+'/sources',session,replay);
}
export function inboxPage(data:Awaited<ReturnType<typeof deskInbox>>,state:string,lang:Language,session:Session,replay=false){
 const t=discoveryText(lang),states=['awaiting','pending','deferred','duplicate','rejected','approved','all'];
 const path=base+'/inbox?state='+encodeURIComponent(state)+'&page='+data.page;
 return deskPage(t.inbox,`<nav class="desk-filters" aria-label="${t.verification}">${states.map(value=>`<a href="${href(base+'/inbox?state='+value,lang)}"${state===value?' aria-current="page"':''}>${html(t[value as DiscoveryWord]??(value==='duplicate'?t.duplicates:value))}</a>`).join('')}</nav>
  <p class="desk-count">${data.total} · ${t.page} ${data.page}</p><div class="desk-inbox">${data.rows.length?data.rows.map(candidate=>{
   const source=discoverySources.find(s=>s.id===candidate.source),elig=candidate.facts.moroccoEligibility as {status?:string;note?:string}|undefined;
   return `<article class="desk-inbox-row"><div><p class="kicker">${published(source?.name??candidate.source)}</p><h2><a href="${href(base+'/candidates/'+candidate.candidate_id,lang)}">${published(String(candidate.facts.title??t.unknown))}</a></h2><p>${show(candidate.facts.organizer,t.unknown)}</p><p>${candidate.facts.city?show(candidate.facts.city,t.unknown):factValue('format',candidate.facts.format,lang)}</p>${candidate.matches.length?`<p class="desk-warning">${catalogIcon('triangle-alert')}${t.duplicate} (${candidate.matches.length})</p>`:''}<p class="help">${t.moroccoEligibility}: ${elig?.status==='confirmed'?t.eligible:elig?.status==='excluded'?t.excluded:t.unconfirmed}${elig?.note?' · '+html(elig.note):''}</p>${safeLink(candidate.facts.eventUrl,t.originalUrl)} ${safeLink(candidate.source_url,t.feedUrl)}</div><div class="desk-inbox-meta">${status(candidate.state,lang)}<dl><dt>${t.registrationDeadline}</dt><dd>${typeof candidate.facts.registrationDeadline==='string'?date(candidate.facts.registrationDeadline,lang):t.unknown}</dd><dt>${t.discovered}</dt><dd>${date(candidate.discovered_at,lang)}</dd></dl><a class="btn btn-secondary" href="${href(base+'/candidates/'+candidate.candidate_id,lang)}">${t.details}${catalogIcon('arrow-right')}</a></div></article>`;
  }).join(''):`<p class="desk-surface">${t.noCandidates}</p>`}</div><nav class="desk-pagination" aria-label="${t.page}">${data.page>1?`<a class="btn btn-secondary" href="${href(base+'/inbox?state='+state+'&page='+(data.page-1),lang)}">${catalogIcon('arrow-left')}${t.prev}</a>`:''}${data.page*25<data.total?`<a class="btn btn-secondary" href="${href(base+'/inbox?state='+state+'&page='+(data.page+1),lang)}">${t.next}${catalogIcon('arrow-right')}</a>`:''}</nav>`,lang,path,session,replay);
}
export function candidatePage(c:DeskCandidate,lang:Language,session:Session,{replay=false,error='',field='',values=undefined,changed=false,verification=''}:{replay?:boolean;error?:string;field?:string;values?:URLSearchParams;changed?:boolean;verification?:string}={}){
 const t=discoveryText(lang),path=base+'/candidates/'+c.candidate_id,states=factStates(c),source=discoverySources.find(s=>s.id===c.source);
 const value=(key:string,fallback:unknown='')=>values?.has(key)?values.get(key)!:typeof fallback==='string'?fallback:'';
 const input=(key:string,label:string,fallback:unknown='',type='text',required=false)=>`<label>${label}<input name="${key}" type="${type}" value="${html(value(key,fallback))}"${required?' required':''}${field===key?' aria-invalid="true" aria-describedby="desk-errors"':''} maxlength="1000"${['url','date','time'].includes(type)?' dir="ltr"':' dir="auto"'}${type==='time'?' step="1"':''}></label>`;
 const select=(key:string,label:string,items:[string,string][],fallback:unknown)=>`<label>${label}<select name="${key}"${field===key?' aria-invalid="true" aria-describedby="desk-errors"':''}>${items.map(([keyValue,labelValue])=>`<option value="${html(keyValue)}"${value(key,fallback)===keyValue?' selected':''}>${labelValue}</option>`).join('')}</select></label>`;
 const common=hidden('csrf',session.csrf)+hidden('version',String(c.version))+hidden('reviewTag',c.reviewTag);
 const formStart=(cls='')=>`<form class="${cls}" method="post" action="${href(path,lang)}">${common}`;
 const note=input('note',t.note,values?.get('note')??'', 'text',true);
 const fieldTable=`<dl class="desk-facts">${states.map(f=>`<div><dt>${t[f.key as DiscoveryWord]}</dt><dd>${factValue(f.key,f.value,lang)}${status(f.state,lang)}${c.approved&&JSON.stringify(c.approved[f.key]??null)!==JSON.stringify(f.value)?`<p class="help">${t.reviewedValue}: ${factValue(f.key,c.approved[f.key],lang)}</p>`:''}${f.evidenceUrl?safeLink(f.evidenceUrl,t.evidenceUrl):''}</dd></div>`).join('')}</dl>`;
 const excerpt=c.evidence.filter(e=>e.current).map(e=>JSON.parse(e.observation) as Facts).find(e=>typeof e.sourceText==='string');
 const elig=c.facts.moroccoEligibility as {status?:string;note?:string}|undefined;
 const fields=`<div class="desk-form-grid">${input('organizer',t.organizer,c.facts.organizer)}${select('category',t.category,[['morocco',t.morocco],['international-online',t.international]],c.facts.category)}${select('format',t.format,[['unknown',t.unknown],['in-person',t.inPerson],['online',t.online],['hybrid',t.hybrid]],c.facts.format)}${input('countryCode',t.countryCode,c.facts.countryCode)}${input('city',t.city,c.facts.city)}${input('applicationUrl',t.applicationUrl,c.facts.applicationUrl,'url')}${input('rulesUrl',t.rulesUrl,c.facts.rulesUrl,'url')}${input('timeZone',t.timeZone,c.facts.timeZone)}${select('registrationStatus',t.registrationStatus,[['unknown',t.unknown],['open',t.open],['closed',t.closed]],'unknown')}${input('registrationNote',t.registrationNote)}${select('eligibility',t.moroccoEligibility,[['unknown',t.unknown],['confirmed',t.eligible],['excluded',t.excluded]],'unknown')}${input('eligibilityNote',t.eligibilityNote,elig?.note)}</div>
  <p class="help">${t.dateHelp}</p><div class="desk-date-grid">${dateFields.map(key=>{const day=sourceControls(c.facts[key],c.facts.timeZone);return `<fieldset class="desk-date"><legend>${t[key]}</legend>${input(key+'Date',t[key],day.date,'date')}${input(key+'Time',t.time,day.time,'time')}${select(key+'State',t.verification,[['unconfirmed',t.unconfirmed],['confirmed',t.confirmed],['conflicting',t.conflicting]],'unconfirmed')}<details><summary>${catalogIcon('chevron-down')}<span>${t.occurrence}</span></summary>${select(key+'Occurrence',t.occurrence,[['',t.unknown],['first',t.first],['second',t.second]],'')}</details></fieldset>`;}).join('')}</div>`;
 const participation=participationSchema.safeParse(c.facts.participation);
 const eligibleAction=c.base_state==='pending'&&!c.stale&&c.state!=='approved';
 return deskPage(String(c.facts.title??t.details),`<nav class="back"><a href="${href(base+'/inbox',lang)}">${catalogIcon('arrow-left')}${t.back}</a></nav>${changed?`<p class="save-notice" role="status">${catalogIcon('check')}${t.changed}</p>`:''}${error?`<div class="form-errors" id="desk-errors" role="alert"><h2>${html(error)}</h2>${field?`<a href="#review-form">${html(t[field as DiscoveryWord]??field)}</a>`:''}</div>`:''}
  <div class="desk-section-heading">${status(c.state,lang)}${c.stale?`<p class="desk-warning">${catalogIcon('triangle-alert')}${t.stale}</p>`:''}</div><div class="desk-detail-grid"><section class="desk-surface"><h2>${t.original}</h2><dl class="desk-pairs"><div><dt>${t.publisher}</dt><dd>${published(source?.name??c.source)}</dd></div><div><dt>${t.discovered}</dt><dd>${date(c.discovered_at,lang)}</dd></div><div><dt>${t.checked}</dt><dd>${date(c.checked_at,lang)}</dd></div></dl>${safeLink(c.source_url,t.feedUrl)} ${safeLink(c.facts.eventUrl,t.originalUrl)}${c.facts.review?safeLink((c.facts.review as {url:string}).url,t.evidenceUrl):''}<p class="help">${t.factHelp}</p>${excerpt?`<details class="desk-evidence"><summary>${catalogIcon('chevron-down')}<span>${t.excerpt}</span></summary><blockquote dir="auto">${published(String(excerpt.sourceText))}</blockquote>${excerpt.sourceTextTruncated?`<p class="help">${t.truncated}</p>`:''}</details>`:''}</section><section class="desk-surface"><h2>${t.matches}</h2>${c.matches.length?`<ul class="desk-matches">${c.matches.map(m=>`<li>${catalogIcon('triangle-alert')}<div>${m.candidate?`<a href="${href(base+'/candidates/'+m.id,lang)}">${published(m.title)}</a>`:published(m.title)}<p class="help">${m.reason==='same-official-url'?t.sameUrl:t.sameTitle}</p><bdi>${html(m.id)}</bdi></div></li>`).join('')}</ul>`:`<p>${t.noMatches}</p>`}</section></div>
  <section class="desk-section"><h2>${t.facts}</h2>${participation.success?participationDisclosure({participation:participation.data},lang):''}${fieldTable}${Array.isArray(c.facts.stages)?`<details class="desk-evidence"><summary>${catalogIcon('chevron-down')}<span>${t.knownStages}</span></summary><pre>${html(JSON.stringify(c.facts.stages,null,2))}</pre></details>`:''}</section>
  ${eligibleAction?`<section class="desk-surface desk-review" id="review-form"><h2>${t.review}</h2><p>${c.kind==='revision'?t.publishHelp:t.draftHelp}</p>${formStart('private-form desk-approval')}${c.kind==='evidence'?fields+input('evidenceUrl',t.evidenceUrl,(c.facts.review as {url?:string}|undefined)?.url??c.facts.eventUrl,'url',true)+`<label class="check"><input type="checkbox" name="attest" value="yes"${values?.get('attest')==='yes'?' checked':''}>${t.attest}</label>`:''}${c.matches.some(m=>!m.candidate)?`<label class="check"><input type="checkbox" name="distinct" value="yes">${t.distinct}</label>`:''}${c.kind==='revision'&&needsAcknowledgement(c)?`<label class="check"><input type="checkbox" name="acknowledgeConflicts" value="yes">${t.acknowledgeConflicts}</label>`:''}${note}<button name="action" value="approve" class="btn btn-primary">${catalogIcon('check')}${c.kind==='revision'?t.publish:t.createDraft}</button></form>
   ${formStart('private-form desk-disposition')}${note}<div class="private-actions"><button name="action" value="defer" class="btn btn-secondary">${catalogIcon('clock')}${t.defer}</button><button name="action" value="reject" class="btn btn-secondary">${catalogIcon('x')}${t.reject}</button></div>${c.kind==='evidence'&&c.matches.some(m=>!m.candidate)?select('duplicateOf',t.matches,c.matches.filter(m=>!m.candidate).map(m=>[m.id,html(m.title)] as [string,string]),c.matches.find(m=>!m.candidate)?.id)+`<button name="action" value="duplicate" class="btn btn-secondary">${catalogIcon('bookmark')}${t.markDuplicate}</button>`:''}</form></section>`:''}
  ${verification}<section class="desk-section"><h2>${t.evidenceHistory}</h2>${c.evidence.map(e=>`<details class="desk-evidence"><summary>${catalogIcon('chevron-down')}<span>${e.current?t.current:t.earlier} · ${date(e.first_seen_at,lang)} · <bdi>${html(e.source)}</bdi></span></summary>${safeLink(e.source_url,t.feedUrl)}<p>${t.raw}</p><pre>${html(JSON.stringify(JSON.parse(e.observation),null,2))}</pre></details>`).join('')}</section>
  <section class="desk-section"><h2>${t.history}</h2>${c.history.length?`<ol class="desk-action-history">${c.history.map(a=>`<li>${status(a.action==='draft'?'approved':a.action==='defer'?'deferred':a.action==='publish'?'approved':a.action==='reject'?'rejected':a.action,lang)}<p>${published(a.note)}</p><p class="help">${date(a.occurred_at,lang)} · ${t.actor}: <bdi>${html(a.actor_user_id)}</bdi></p></li>`).join('')}</ol>`:`<p>${t.noHistory}</p>`}<h3>${t.publicationHistory}</h3>${c.publication.map(a=>`<p>${html(a.action)} · ${date(a.occurred_at,lang)} · <bdi>${html(a.actor_user_id??t.unknown)}</bdi> · ${html(a.note??'')}</p>`).join('')}</section>`,lang,path,session,replay);
}
export function runPage(run:Awaited<ReturnType<typeof inspectSync>>,lang:Language,session:Session,replay=false){
 const t=discoveryText(lang);
 return deskPage(t.runs,`<p>${date(run.started_at,lang)}</p><bdi class="desk-id">${html(run.id)}</bdi><p class="help">${t.noChange}</p><div class="desk-source-grid">${run.sources.map(source=>`<article class="desk-surface"><h2>${published(discoverySources.find(s=>s.id===source.source)?.name??source.source)}</h2>${status(source.outcome==='failed'?'errorOutcome':source.outcome,lang)}<dl class="desk-pairs">${[[t.newDrafts,source.new_drafts],[t.proposals,source.proposed_changes],[t.candidates,source.new_candidates],[t.unchanged,source.unchanged_records],[t.attempts,source.attempts]].map(([label,value])=>`<div><dt>${label}</dt><dd>${value}</dd></div>`).join('')}</dl>${source.error?`<p class="desk-warning">${html(source.error)}</p>`:''}</article>`).join('')}</div>`,lang,base+'/runs/'+encodeURIComponent(run.id),session,replay);
}
