import {verificationPanel,verificationOverview} from './verification-view.ts';
import type { Database } from '../local-d1.ts';
import {automationPage} from './automation-page.ts';
import {automationControl} from '../automation/policy.ts';
import {saveAutomationSettings,runAutomation} from '../automation/service.ts';
import {runOwnerNotifications} from '../automation/notifications.ts';
import {sendPublicationTest} from '../automation/email-test.ts';
import {publicationTestPage} from './publication-test-page.ts';
import type { AuthConfig } from '../private/auth-config.ts';
import {findSession,validCsrf} from '../private/session.ts';
import type {DiscoveryDeskConfig} from '../discovery/config.ts';
import {DeskError,reviewCandidate,dateFields} from '../discovery/review.ts';
import {deskCandidate,deskInbox,deskOverview} from '../discovery/read.ts';
import {manualAvailability,runFromDesk} from '../discovery/run.ts';
import {inspectSync} from '../sync.ts';
import {form,only,RequestError} from './private-routes.ts';
import {languageOf} from './i18n.ts';
import {discoveryText,type DiscoveryWord} from './discovery-i18n.ts';
import {privateHref} from './private-page.ts';
import {messagePage,html,layout,parseFilters} from './catalog-page.ts';
import {candidatePage,deskPage,inboxPage,overviewPage,runPage,sourcesPage} from './discovery-page.ts';
import {ZodError} from 'zod';

export async function discoveryRoutes(request:Request,db:Database,auth:AuthConfig,config:DiscoveryDeskConfig|undefined,now:()=>Date){
 const url=new URL(request.url),path=url.pathname;
 if(path!=='/admin/discovery'&&!path.startsWith('/admin/discovery/'))return null;
 const lang=languageOf(url.searchParams.get('lang')),t=discoveryText(lang),method=request.method;
 const send=(status:number,body:string)=>new Response(method==='HEAD'?null:body,{status,headers:{
  'Content-Type':'text/html; charset=utf-8','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff',
  'Referrer-Policy':'same-origin','Content-Security-Policy':"default-src 'none'; style-src 'self'; font-src 'self'; img-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
 }});
 const redirect=(target:string)=>new Response(null,{status:303,headers:{Location:privateHref(target,lang),'Cache-Control':'private, no-store'}});
 const denied=()=>layout(t.desk,'detail',`<section class="empty"><h1>${t.desk}</h1><p>${t.forbidden}</p></section>`,{filters:parseFilters(new URLSearchParams({lang})),section:'/',pagePath:path,sectionLabel:t.desk});
 // Closed by default, including absent production configuration. No demo/test fallback.
 if(!config||auth.mode==='disabled'||auth.mode==='unavailable')return send(404,messagePage('notFound',lang));
 const session=await findSession(db,request.headers.get('cookie'),now(),auth.policy);
 if(!session?.user_id)return method==='GET'||method==='HEAD'?redirect('/sign-in?next='+encodeURIComponent(path+url.search)):send(401,denied());
 if(!config.owners.includes(session.user_id))return send(403,denied());
 if(!['GET','HEAD','POST'].includes(method))return send(405,html(t.invalid));
 const id=/^\/admin\/discovery\/candidates\/((?:e-\d+)|(?:r-[a-f0-9-]{36}))$/.exec(path)?.[1];
 let data:URLSearchParams|undefined;
 try{
  if(method==='POST'){
   if(request.headers.get('origin')!==url.origin)throw new DeskError('invalid',403);
   data=await form(request);if(!validCsrf(session,data.get('csrf')??''))throw new DeskError('invalid',403);
   if(path==='/admin/discovery/notification-test'){
    only(data,['command','confirm']);
    if(!config.publicationTestEnabled||!config.publicationEmail||data.get('confirm')!=='send-one-owner-test')throw new DeskError('invalid',403);
    await sendPublicationTest(db,config.publicationEmail,session.user_id,data.get('command')??'',lang,now());
    return redirect('/admin/discovery/notification-test');
   }
   if(path==='/admin/discovery/automation'){
    only(data,['action','enabled','stop','notifications','maximum','version','source','allow','candidate','command']);
    const action=data.get('action'),control=await automationControl(db),automation=config.automation??{publicationAvailable:false,notificationLiveAvailable:false};
    if(action==='settings'||action==='source'){
     if(Number(data.get('version'))!==control.version)throw new DeskError('stale',409);
     await saveAutomationSettings(db,session.user_id,{version:control.version,enabled:action==='source'?!!control.enabled:data.get('enabled')==='yes',emergencyStop:action==='source'?!!control.emergency_stop:data.get('stop')==='yes',notifications:action==='source'?!!control.notifications_enabled:data.get('notifications')==='yes',maxPerRun:action==='source'?control.max_per_run:Number(data.get('maximum')),...action==='source'?{source:data.get('source'),sourceEnabled:data.get('allow')==='yes'}:{}},now());
    }else if(action==='stop')await saveAutomationSettings(db,session.user_id,{version:control.version,enabled:false,emergencyStop:true,notifications:!!control.notifications_enabled,maxPerRun:control.max_per_run},now());
    else if(action==='evaluate'||action==='publish'){
     const candidate=data.get('candidate')??'',command=data.get('command')??'';if(!/^e-\d+$/.test(candidate)||!/^[\w-]{1,100}$/.test(command))throw new DeskError('invalid');
     await runAutomation(db,session.user_id,automation,{now:now(),runId:command,ids:[candidate],dryRun:action!=='publish'});
    }else if(action==='recheck'){
     const candidate=data.get('candidate')??'';if(!/^e-\d+$/.test(candidate)||!await deskCandidate(db,candidate))throw new DeskError('invalid');
     await db.prepare("INSERT INTO automation_rechecks VALUES(?,?,?,'pending') ON CONFLICT(candidate_id) DO UPDATE SET requested_by=excluded.requested_by,requested_at=excluded.requested_at,state='pending'").bind(candidate,session.user_id,now().toISOString()).run();
    }else if(action==='capture'&&automation.localCapture)await runOwnerNotifications(db,{capture:true,language:lang,now:now()});
    else throw new DeskError('invalid');
    return redirect('/admin/discovery/automation');
   }
   if(path==='/admin/discovery/run'){
    only(data,['command']);const result=await runFromDesk(db,config,session.user_id,data.get('command')??'',now);
    return redirect('/admin/discovery/runs/'+encodeURIComponent(result.run_id));
   }
   if(!id)throw new DeskError('notFound',404);
   only(data,['action','version','reviewTag','note','duplicateOf','distinct','attest','evidenceUrl','organizer','category','format','countryCode','city','timeZone',
    'applicationUrl','rulesUrl','registrationStatus','registrationNote','eligibility','eligibilityNote','acknowledgeConflicts',
    ...dateFields.flatMap(key=>[key+'Date',key+'Time',key+'Occurrence',key+'State'])]);
   const action=data.get('action');if(!['approve','reject','defer','duplicate'].includes(action??''))throw new DeskError('invalid');
   const next=await reviewCandidate(db,id,session.user_id,action as 'approve'|'reject'|'defer'|'duplicate',data,now());
   return redirect('/admin/discovery/candidates/'+next+'?changed=1');
  }
  if(path==='/admin/discovery')return send(200,overviewPage(await deskOverview(db,now()),await manualAvailability(db,now()),lang,session,config.replay,config.manualRuns));
  if(path==='/admin/discovery/sources')return send(200,sourcesPage(await deskOverview(db,now()),lang,session,config.replay));
  if(path==='/admin/discovery/automation')return send(200,await automationPage(db,lang,session,config.automation??{publicationAvailable:false,notificationLiveAvailable:false}));
  if(path==='/admin/discovery/notification-test')return send(200,await publicationTestPage(db,lang,session,!!config.publicationTestEnabled&&!!config.publicationEmail));
  if(path==='/admin/discovery/inbox'){
   const state=url.searchParams.get('state')??'awaiting',page=Number(url.searchParams.get('page')??1);
   if(!['awaiting','all','pending','deferred','duplicate','approved','rejected'].includes(state)||!Number.isSafeInteger(page)||page<1||page>100000)throw new DeskError('invalid');
   return send(200,inboxPage(await deskInbox(db,state,page),state,lang,session,config.replay));
  }
  if(path==='/admin/discovery/verification'&&config.verification)return send(200,deskPage(lang==='ar'?'التحقق':lang==='fr'?'Vérification':'Verification',await verificationOverview(db,lang),lang,path,session,config.replay));
  if(id){const candidate=await deskCandidate(db,id);if(!candidate)throw new DeskError('notFound',404);return send(200,candidatePage(candidate,lang,session,{replay:config.replay,changed:url.searchParams.get('changed')==='1',verification:config.verification?await verificationPanel(db,id,lang,candidate,now()):''}));}
  const run=/^\/admin\/discovery\/runs\/([^/]{1,512})$/.exec(path)?.[1];
  if(run){let report;try{report=await inspectSync(db,decodeURIComponent(run),now());}catch{throw new DeskError('notFound',404);}return send(200,runPage(report,lang,session,config.replay));}
  throw new DeskError('notFound',404);
 }catch(error){
  const code=error instanceof DeskError?error.code:error instanceof RequestError||error instanceof ZodError?'invalid':'unavailable';
  const status=error instanceof DeskError||error instanceof RequestError?error.status:error instanceof ZodError?400:500;
  if(status===500)console.error(JSON.stringify({type:'discovery-request',outcome:'failed'}));
  // Retain edits, but never carry an old evidence attestation into a refreshed review.
  if(status===409)for(const key of ['attest','acknowledgeConflicts','distinct'])data?.delete(key);
  const message=t[(code==='duplicate'?'duplicateError':code) as DiscoveryWord]??t.invalid;
  if(id){const candidate=await deskCandidate(db,id);if(candidate)return send(status,candidatePage(candidate,lang,session,{replay:config.replay,error:message,field:error instanceof DeskError?error.field:undefined,values:data}));}
  return send(status,deskPage(t.desk,`<div class="form-errors" role="alert">${html(message)}</div>`,lang,path,session,config.replay));
 }
}
