import {createHash} from 'node:crypto';
import type {Database} from '../local-d1.ts';

export const userAgent='OuahadDiscovery/2.1 (+https://hackathons.ouahad.space)';
export function publicUrl(href:string,origins:string[]){
 const u=new URL(href);
 if(u.protocol!=='https:'||u.username||u.password||u.port||!u.hostname.includes('.')||u.hostname.includes(':')||/^\d+(\.\d+){3}$/.test(u.hostname)||/\.(?:local|localhost|internal|test|invalid|example)$/.test(u.hostname)||!origins.includes(u.origin))throw new Error('URL outside audited HTTPS origins');
 return u;
}
// Fail closed on ambiguous syntax; this crawler has no need for exotic robots rules.
export function robotsAllowed(text:string,path:string){
 if(/<html|<!doctype/i.test(text))throw new Error('robots.txt returned HTML');
 const groups:{agents:string[];rules:{allow:boolean;path:string}[]}[]=[];let group:typeof groups[number]|undefined;
 for(const line of text.split(/\r?\n/)){const match=/^\s*([\w-]+)\s*:\s*(.*?)\s*(?:#.*)?$/.exec(line);if(!match)continue;const key=match[1]!.toLowerCase(),value=match[2]!;
  if(key==='user-agent'){if(!group||group.rules.length){group={agents:[],rules:[]};groups.push(group);}group.agents.push(value.toLowerCase());}
  else if(group&&['allow','disallow'].includes(key)&&value)group.rules.push({allow:key==='allow',path:value});
 }
 const specific=groups.filter(g=>g.agents.some(a=>a!=='*'&&userAgent.toLowerCase().includes(a))),selected=specific.length?specific:groups.filter(g=>g.agents.includes('*'));
 const matches=selected.flatMap(g=>g.rules).filter(r=>new RegExp('^'+r.path.split('*').map(p=>p.replace(/[.+?^{}()|[\]\\]/g,'\\$&')).join('.*').replace(/\\\$$/,'$')).test(path)).sort((a,b)=>b.path.length-a.path.length||Number(b.allow)-Number(a.allow));
 return matches[0]?.allow??true;
}
export class DiscoveryTransport{
 sourceRequests=new Map<string,number>();
 requests=0;bytes=0;private hosts=new Map<string,{requests:number;robots?:string;last:number;owner:string;blocked?:boolean;queue:Promise<void>}>();private allowed:string[];
 private db:Database|null;private fetcher:typeof fetch;private now:()=>number;private pause:(ms:number)=>Promise<void>;private spacing:number;
 constructor(db:Database|null,origins:string[],fetcher:typeof fetch=fetch,now=()=>Date.now(),pause=(ms:number)=>new Promise<void>(r=>setTimeout(r,ms)),spacing=250){this.db=db;this.allowed=origins;this.fetcher=fetcher;this.now=now;this.pause=pause;this.spacing=Math.max(250,spacing);}
 async text(href:string,maxBytes:number,maxRequests=4,leaseSource=''){
  const u=publicUrl(href,this.allowed);let host=this.hosts.get(u.origin);
  if(!host){const stamp=this.now(),key='http-origin:'+u.origin;let owner='external-node-process';if(this.db){owner=await this.db.prepare('SELECT run_id FROM sync_leases WHERE source=? AND expires_at>?').bind(leaseSource,new Date(stamp).toISOString()).first<string>('run_id')??'';if(!owner)throw new Error('An active source sync lease is required');const claim=await this.db.prepare(`INSERT INTO sync_leases(source,run_id,expires_at) VALUES(?,?,?) ON CONFLICT(source) DO UPDATE SET run_id=excluded.run_id,expires_at=excluded.expires_at WHERE sync_leases.expires_at<=?`).bind(key,owner,new Date(stamp+60000).toISOString(),new Date(stamp).toISOString()).run();if(claim.meta.changes!==1)throw new Error('Origin cooldown/another discovery run: retry after one minute');}host={requests:0,last:0,owner,queue:Promise.resolve()};this.hosts.set(u.origin,host);}
  const rawRequest=async(url:string,limit:number)=>{
   if(host!.blocked)throw new Error('Origin rate limited; retry in a later run');
   if(this.requests>=40||host!.requests>=6||maxRequests<=0)throw new Error('Request budget exhausted');maxRequests--;host!.requests++;this.requests++;this.sourceRequests.set(leaseSource,(this.sourceRequests.get(leaseSource)??0)+1);
   const wait=Math.max(0,this.spacing-(this.now()-host!.last));if(wait)await this.pause(wait);host!.last=this.now();
   const response=await this.fetcher(url,{redirect:'manual',signal:AbortSignal.timeout(8000),headers:{'User-Agent':userAgent,Accept:'text/html, application/rss+xml, application/json, text/plain'}});
   if(response.status>=300&&response.status<400){await response.body?.cancel();throw new Error('Redirect refused: review the canonical registry URL');}
   if(!response.ok){if(response.status===429){host!.blocked=true;const value=response.headers.get('retry-after')??'60',delay=/^\d+$/.test(value)?Number(value)*1000:Date.parse(value)-this.now();const until=new Date(this.now()+Math.min(86400000,Math.max(60000,Number.isFinite(delay)?delay:60000))).toISOString();if(this.db)await this.db.prepare('UPDATE sync_leases SET expires_at=? WHERE source=? AND run_id=?').bind(until,'http-origin:'+u.origin,host!.owner).run();}await response.body?.cancel();throw new Error('HTTP '+response.status);}
   if(Number(response.headers.get('content-length'))>limit){await response.body?.cancel();throw new Error('Response byte budget exceeded');}
   const reader=response.body?.getReader();if(!reader)throw new Error('Empty source response');let size=0,result='';const decoder=new TextDecoder();try{for(;;){const {value,done}=await reader.read();if(done)break;size+=value.byteLength;this.bytes+=value.byteLength;if(size>limit)throw new Error('Response byte budget exceeded');result+=decoder.decode(value,{stream:true});}return result+decoder.decode();}finally{await reader.cancel();}
  };
  const request=async(url:string,limit:number)=>{const previous=host!.queue;let release!:()=>void;host!.queue=new Promise<void>(r=>{release=r;});await previous;try{return await rawRequest(url,limit);}finally{release();}};
  if(host.robots===undefined){try{host.robots=await request(u.origin+'/robots.txt',32768);}catch(e){if((e as Error).message==='HTTP 404')host.robots='';else throw e;}}
  if(!robotsAllowed(host.robots,u.pathname+u.search))throw new Error('Access disallowed by robots policy');
  for(let attempt=0;;attempt++){try{return await request(u.href,maxBytes);}catch(e){if(attempt>=1||!/(?:HTTP (?:408|5\d\d)|Timeout|fetch failed|aborted)/i.test(String(e)))throw e;await this.pause(500);}}
 }
}
export const contentHash=(s:string)=>createHash('sha256').update(s).digest('hex');
