// Node only. Pin the validated public DNS answer to the TLS request, preventing
// a second resolution from rebinding an approved hostname to a private address.
import {request} from 'node:https';
import {lookup} from 'node:dns';
import {isIP,BlockList} from 'node:net';
import {Readable} from 'node:stream';
// IANA special-purpose prefixes, not a blanket 192.0.0.0/16 exclusion.
// In particular, 192.0.66.2 is ordinary public address space, not 192.0.0.0/24.
const blocked4=new BlockList();for(const [ip,bits]of [['0.0.0.0',8],['10.0.0.0',8],['100.64.0.0',10],['127.0.0.0',8],['169.254.0.0',16],['172.16.0.0',12],['192.0.0.0',24],['192.0.2.0',24],['192.88.99.0',24],['192.168.0.0',16],['198.18.0.0',15],['198.51.100.0',24],['203.0.113.0',24],['224.0.0.0',4],['240.0.0.0',4]] as const)blocked4.addSubnet(ip,bits,'ipv4');
const global6=new BlockList();global6.addSubnet('2000::',3,'ipv6');const blocked6=new BlockList();for(const [ip,bits]of [['2001::',32],['2001:2::',48],['2001:10::',28],['2001:db8::',32],['2002::',16],['3fff::',20]] as const)blocked6.addSubnet(ip,bits,'ipv6');
export function isPublicAddress(address:string){
 if(isIP(address)===4)return !blocked4.check(address,'ipv4');
 return isIP(address)===6&&global6.check(address,'ipv6')&&!blocked6.check(address,'ipv6');
}
export type DnsObservation={host:string;decision:'allowed'|'blocked'|'failed';publicAddresses:string[];blockedCount:number};
export function dnsDecision(host:string,addresses:{address:string;family:number}[]):DnsObservation{const allowed=addresses.filter(a=>isPublicAddress(a.address));return {host,decision:addresses.length&&allowed.length===addresses.length?'allowed':'blocked',publicAddresses:allowed.map(a=>a.address),blockedCount:addresses.length-allowed.length};}
export const createPublicFetch=(observe:(event:DnsObservation)=>void=()=>{}):typeof fetch=>async(input,init)=>{
 const url=new URL(String(input));if(url.protocol!=='https:'||url.username||url.password||url.port||isIP(url.hostname))throw new Error('Public HTTPS host required');
 return new Promise<Response>((resolve,reject)=>{
  const call=request(url,{method:'GET',headers:{...Object.fromEntries(new Headers(init?.headers)),'Accept-Encoding':'identity'},signal:init?.signal??undefined,
   lookup:(hostname,options,done)=>lookup(hostname,{all:true},(error,addresses)=>{
    if(error){observe({host:hostname,decision:'failed',publicAddresses:[],blockedCount:0});return done(error,'',4);}const decision=dnsDecision(hostname,addresses);observe(decision);if(decision.decision!=='allowed')return done(new Error('Private or reserved DNS answer refused'),'',4);
    if(options.all)done(null,addresses);else done(null,addresses[0]!.address,addresses[0]!.family);
   })},incoming=>{
    if(incoming.headers['content-encoding']&&incoming.headers['content-encoding']!=='identity'){incoming.destroy();reject(new Error('Unsupported source encoding'));return;}
    const headers=new Headers();for(const [key,value]of Object.entries(incoming.headers))if(value!==undefined)headers.set(key,Array.isArray(value)?value.join(','):value);
    try{resolve(new Response([204,205,304].includes(incoming.statusCode??0)?null:Readable.toWeb(incoming) as ReadableStream<Uint8Array>,{status:incoming.statusCode??502,headers}));}catch(error){incoming.destroy();reject(error);}
   });call.on('error',reject);call.end();
 });
};
export const publicFetch=createPublicFetch();
