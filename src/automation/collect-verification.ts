// Retrieval/parsing runs only in Node, never in a Worker scheduled handler.
import {DiscoveryTransport,contentHash} from '../discovery/transport.ts';
import {plainText} from '../discovery/expansion.ts';
import {proofSchema,primaryAllowed,extractVerification,type Proof} from './verification.ts';
// The first <article> may be a sidebar card or author biography. Prefer the
// announcement containing h1; otherwise begin at the primary page heading.
export function primaryRegion(html:string){
 const visible=html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,' ').replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi,' ');
 const main=/<main\b[^>]*>([\s\S]*?)<\/main>/i.exec(visible)?.[1]??visible;
 const articles=[...main.matchAll(/<article\b[^>]*>([\s\S]*?)<\/article>/gi)].filter(m=>/<h1\b/i.test(m[1]!));
 let region=articles.length===1?articles[0]![1]!:main;
 const h1=/<h1\b[^>]*>([\s\S]*?)<\/h1>/i.exec(region);
 if(h1)region=region.slice(h1.index);
 const end=/<(?:article|footer)\b|<h[2-6]\b[^>]*>\s*(?:Articles similaires|Autres Actualités|Related posts)/i.exec(region);
 if(end)region=region.slice(0,end.index);
 return {region,heading:h1?plainText(h1[1]!):undefined};
}
// Claims parsed from a public document are not authorization to publish. The
// caller must still use the audited source/attestation/publication gate.
export function documentProof(html:string,url:string,retrievedAt:string,mode:'live'|'recorded'='live'):Proof{
 if(Buffer.byteLength(html)>262144)throw new Error('Primary document size exceeded');let event:Proof['event'];
 const scripts=[...html.matchAll(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)].slice(0,8);const events:Record<string,any>[]=[],nodes:Record<string,any>[]=[];let description='',registrationWindow:Proof['registrationWindow'];
 for(const script of scripts){if(script[1]!.length>32768)continue;try{const data=JSON.parse(script[1]!);const list=Array.isArray(data)?data:data['@graph']??[data];if(Array.isArray(list))for(const d of list.slice(0,32))if(d&&typeof d==='object'){nodes.push(d);if(d['@type']==='Event')events.push(d);}}catch{}}
 if(events.length===1){const e=events[0]!,address=e.location?.address,format=e.eventAttendanceMode==='https://schema.org/OnlineEventAttendanceMode'?'online':e.eventAttendanceMode==='https://schema.org/OfflineEventAttendanceMode'?'in-person':e.eventAttendanceMode==='https://schema.org/MixedEventAttendanceMode'?'hybrid':undefined;
  // Resolve only local JSON-LD nodes, never an @id network request.
  const organizations=typeof e.organizer?.['@id']==='string'?nodes.filter(n=>n['@type']==='Organization'&&n['@id']===e.organizer['@id']&&typeof n.name==='string'):[];
  const organizer=e.organizer?.name??(organizations.length===1?organizations[0]!.name:undefined);
  const candidate={...(typeof e.name==='string'?{name:e.name}:{}),...(typeof organizer==='string'?{organizer}:{}),...(typeof e.audience?.audienceType==='string'?{audience:e.audience.audienceType}:{}),...(typeof e.startDate==='string'?{start:e.startDate}:{}),...(typeof e.endDate==='string'?{end:e.endDate}:{}),...(format?{format}:{}),...(typeof address?.addressLocality==='string'?{city:address.addressLocality}:{}),...(typeof address?.addressCountry==='string'?{country:address.addressCountry}:{})};event=proofSchema.shape.event.parse(candidate);
  if(typeof e.description==='string')description=plainText(e.description).slice(0,1200);
  const windows=(Array.isArray(e.subEvent)?e.subEvent:[]).slice(0,16).filter((s:any)=>typeof s?.name==='string'&&/\bregistration\b/i.test(s.name)&&!/submission/i.test(s.name));
  if(windows.length===1){const w=windows[0],parsed=proofSchema.shape.registrationWindow.safeParse({label:w.name,start:w.startDate,end:w.endDate,url:w.url,...e.offers?.availability==='https://schema.org/InStock'&&e.offers?.validThrough===w.endDate?{availability:'https://schema.org/InStock'}:{}});if(parsed.success&&Date.parse(parsed.data!.start)<=Date.parse(parsed.data!.end))registrationWindow=parsed.data;}
 }
 const ruleExcerpts:string[]=[];
 const addRule=(value:unknown)=>{if(typeof value!=='string')return;const quote=plainText(value).slice(0,400);if(quote&&!ruleExcerpts.includes(quote)&&ruleExcerpts.length<8)ruleExcerpts.push(quote);};
 // Preserve material clauses outside the short display excerpt. Never execute scripts.
 const readable=html.replace(/\\n/g,' ').replace(/\*\*/g,'');
 for(const pattern of [/Before Round 2 closes,? submit your code[^"<\\]{0,180}/gi,/No code submission is needed during[^"<\\]{0,100}/gi])for(const match of readable.matchAll(pattern))addRule(match[0]);
 const primaryText=plainText(primaryRegion(html).region);for(const m of primaryText.matchAll(/[^.!?]{0,60}(?:mandatory fee|frais obligatoires|round 2 fee|no mandatory fees|all rounds are free|US\$|\bUSD|\bMAD|₹)[^.!?]{0,220}/gi))addRule(m[0]);
 for(const e of events)for(const sub of (Array.isArray(e.subEvent)?e.subEvent:[]).slice(0,16))if(/fee|free|code submission/i.test(sub.description??''))addRule(sub.description);
 for(const node of nodes)if(node['@type']==='FAQPage')for(const q of (Array.isArray(node.mainEntity)?node.mainEntity:[]).slice(0,40).sort((a:any,b:any)=>Number(/outside India|round 1 are free/i.test(b.acceptedAnswer?.text??''))-Number(/outside India|round 1 are free/i.test(a.acceptedAnswer?.text??''))))if(/free|fee|who can participate|international/i.test(q.name??''))addRule(q.acceptedAnswer?.text);
 const {region,heading}=primaryRegion(html),links:NonNullable<Proof['links']>=[];let linkBytes=0;
 for(const match of region.matchAll(/<a\b[^>]*\bhref=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)){
  const label=plainText(match[2]!);if(!/register now|join the jam|link to sign up|soumettre votre candidature|formulaire (?:de candidature|d.inscription)|pour postuler/i.test(label))continue;
  try{const u=new URL(plainText(match[1]!),url);if(u.protocol!=='https:'||u.username||u.password||u.port||u.href.length>2048||label.length>160||links.some(l=>l.url===u.href))continue;const link={url:u.href,label};if(linkBytes+Buffer.byteLength(JSON.stringify(link))>1800)break;links.push(link);linkBytes+=Buffer.byteLength(JSON.stringify(link));if(links.length===4)break;}catch{/* Unsafe anchors remain unverified. */}
 }
 let text=[plainText(region),description?'JSON-LD Event.description: '+description:''].filter(Boolean).join(' ').slice(0,3500);const base={version:1 as const,url,retrievedAt,responseHash:contentHash(html),responseBytes:Buffer.byteLength(html),mode,...ruleExcerpts.length?{ruleExcerpts}:{},...event?{event}:{},...registrationWindow?{registrationWindow}:{},...heading&&heading.length<=300?{heading}:{},...links.length?{links}:{}};
 while(Buffer.byteLength(JSON.stringify({...base,text}))>6200&&text.length)text=text.slice(0,-100);
 return proofSchema.parse({...base,text});
}
export async function retrieveVerification(source:string,url:string,transport:DiscoveryTransport,clock=()=>new Date(),mode:'live'|'recorded'='live'):Promise<Proof>{
 if(!primaryAllowed(source,url))throw new Error('Primary origin is not audited');const html=await transport.text(url,262144,4,'verify:'+source);let proof=documentProof(html,url,clock().toISOString(),mode);
 const application=extractVerification(source,url,proof).facts.applicationUrl;
 if(typeof application==='string')try{const target=new URL(application);if(target.origin!==new URL(url).origin||target.username||target.password||target.port||target.protocol!=='https:')throw new Error('Unaudited application origin');const page=await transport.text(target.href,262144,2,'verify:'+source);const observed=/Registration status\s*:\s*Open\b/i.test(plainText(page))?'open' as const:/Registration (?:status\s*:\s*Closed|is closed)/i.test(plainText(page))?'closed' as const:undefined;proof.applicationCheck={...observed?{status:observed}:{},url:target.href,checkedAt:clock().toISOString(),responseHash:contentHash(page),responseBytes:Buffer.byteLength(page)};}catch{/* Primary facts survive; the gate defers an unavailable/unapproved application link. */}
 while(Buffer.byteLength(JSON.stringify(proof))>6200&&proof.text.length)proof.text=proof.text.slice(0,-100);
 return proofSchema.parse(proof);
}
