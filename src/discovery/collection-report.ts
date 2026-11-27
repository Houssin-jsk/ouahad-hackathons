// Public-only quality report. No raw excerpts, environment, headers or credentials.
import {validateIntake, type IntakeBatch} from './intake-contract.ts';
export function collectionReport(input:unknown, now=new Date()){
 const value=input as {version?:unknown;runId?:unknown;batches?:unknown};
 if(value?.version!==1||typeof value.runId!=='string'||!Array.isArray(value.batches)||!value.batches.length||value.batches.length>320)throw new Error('Invalid collection bundle');
 const batches=value.batches.map(b=>validateIntake(b,now));
 if(batches.some(b=>b.runId!==value.runId))throw new Error('Mixed run identities');
 const sourceMap=new Map<string,IntakeBatch[]>();
 for(const b of batches){const rows=sourceMap.get(b.source)??[];rows.push(b);sourceMap.set(b.source,rows);}
 for(const rows of sourceMap.values())if(rows.length!==rows[0]!.parts||new Set(rows.map(b=>b.part)).size!==rows.length)throw new Error('Incomplete or duplicate source parts');
 const seen=new Set<string>(),urls=new Set<string>();let duplicateIdentities=0,duplicateUrls=0;
 const candidates=[];
 for(const b of batches){const c=b.candidate;if(!c)continue;const identity=JSON.stringify([b.source,c.externalId]);if(seen.has(identity)){duplicateIdentities++;continue;}seen.add(identity);if(urls.has(c.eventUrl))duplicateUrls++;urls.add(c.eventUrl);
  const end=c.eventEnd??c.eventStart;
  // Date-only events on today's date stay indeterminate, never "already ended".
  const temporal=end&&end.slice(0,10)<now.toISOString().slice(0,10)?'historical':c.eventStart&&c.eventStart.slice(0,10)>now.toISOString().slice(0,10)?'upcoming':'unknown';
  candidates.push({source:b.source,externalId:c.externalId,title:c.title,eventUrl:c.eventUrl,category:c.category,format:c.format,eventStart:c.eventStart??null,eventEnd:c.eventEnd??null,registrationDeadline:null,registrationStatus:c.registrationStatus,moroccoEligibility:c.moroccoEligibility.status,temporal,sourceUrl:b.retrieval.url,checkedAt:b.checkedAt,responseSha256:b.retrieval.sha256,excerptSha256:c.sourceTextDigest??null});
 }
 const sources=[...sourceMap].map(([source,parts])=>({source,outcome:parts[0]!.outcome,error:parts[0]!.error??null,candidates:parts.filter(b=>b.candidate).length,requests:parts[0]!.retrieval.requests,bytes:parts[0]!.retrieval.bytes,sourceUrl:parts[0]!.retrieval.url}));
 return {version:1,runId:value.runId,checkedAt:now.toISOString(),mode:'collection-only',sources,summary:{sourcesAttempted:sources.length,sourcesSuccessful:sources.filter(s=>s.outcome==='success').length,sourcesFailed:sources.filter(s=>s.outcome==='failed').length,announcementsSelected:batches.filter(b=>b.candidate).length,distinctCandidateIdentities:seen.size,duplicateIdentitiesRemoved:duplicateIdentities,duplicateEventUrls:duplicateUrls,adapterInternalDuplicateRemovals:null,historical:candidates.filter(c=>c.temporal==='historical').length,upcoming:candidates.filter(c=>c.temporal==='upcoming').length,unknownEventSchedule:candidates.filter(c=>c.temporal==='unknown').length,unknownRegistrationDeadlines:candidates.length,unknownMoroccoEligibility:candidates.length,externalRequests:sources.reduce((n,s)=>n+s.requests,0),responseBytes:sources.reduce((n,s)=>n+s.bytes,0)},candidates,notes:['Selected announcements require owner review; none is an approved open application.','No event-page follow-up requests were performed. Missing event dates, application deadlines and Morocco eligibility remain unconfirmed.','Internal adapter duplicate filtering is not instrumented; duplicate removal count refers only to normalized output identities.','Artifact excludes source excerpts and raw responses. No D1, intake, credentials or private data are used.']};
}
