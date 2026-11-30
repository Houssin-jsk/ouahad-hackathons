import {createHash,createHmac} from 'node:crypto';
import {z} from 'zod';
import {verificationSchema,extractVerification,primaryAllowed} from '../automation/verification.ts';
import registry from '../../data/discovery-registry.json' with {type:'json'};
export const intakePath='/api/discovery/intake';
export const intakeLimits={bytes:16384,candidates:1,parts:32,minute:60,day:600,clockSkew:300,maxAge:7*86400000} as const;
export const intakeSources=registry.filter(s=>s.enabled&&s.state==='approved'&&s.adapter!=='manual');
export const digest=(text:string|Uint8Array)=>createHash('sha256').update(text).digest('hex');
export function signature(secret:string,timestamp:string,id:string,body:string|Uint8Array){return createHmac('sha256',secret).update(`v1\nPOST\n${intakePath}\n${timestamp}\n${id}\n${digest(body)}`).digest('hex');}
export function signingHeaders(secret:string,id:string,body:string,now=new Date()){const timestamp=String(Math.floor(now.getTime()/1000));return {'Content-Type':'application/json','X-Discovery-Timestamp':timestamp,'X-Discovery-Id':id,Authorization:`Discovery-HMAC ${signature(secret,timestamp,id,body)}`};}
export function safePublicLink(value:string){const u=new URL(value);if(!['https:','http:'].includes(u.protocol)||u.username||u.password||u.port||!u.hostname.includes('.')||u.hostname.includes(':')||/^\d+(\.\d+){3}$/.test(u.hostname)||/(?:^|\.)(?:localhost|local|internal|test|invalid|example)$/.test(u.hostname))throw new Error('Unsafe evidence URL');return value;}
const link=z.string().max(2048).refine(v=>{try{safePublicLink(v);return true;}catch{return false;}});
const hash=z.string().regex(/^[a-f0-9]{64}$/);
const date=z.union([z.iso.date(),z.iso.datetime({offset:true})]);
export const candidateSchema=z.strictObject({externalId:z.string().min(1).max(2048),title:z.string().trim().min(1).max(300),eventUrl:link,category:z.enum(['morocco','international-online']),format:z.enum(['online','in-person','hybrid','unknown']),eventStart:date.nullable().optional(),eventEnd:date.nullable().optional(),sourceText:z.string().max(2048).optional(),sourceTextDigest:hash.optional(),sourceTextTruncated:z.boolean().optional(),registrationStatus:z.literal('unknown'),moroccoEligibility:z.strictObject({status:z.literal('unknown')})});
export const intakeSchema=z.strictObject({version:z.literal(1),runId:z.string().regex(/^[a-zA-Z0-9_-]{1,100}$/),source:z.string().max(80),checkedAt:z.iso.datetime(),part:z.number().int().min(0).max(31),parts:z.number().int().min(1).max(32),outcome:z.enum(['success','failed']),error:z.string().regex(/^(?:HTTP_[1-5][0-9]{2}|TIMEOUT|RATE_LIMITED|ROBOTS_DENIED|SIZE_LIMIT|INVALID_SOURCE|UNAVAILABLE)$/).optional(),retrieval:z.strictObject({url:link,sha256:hash,bytes:z.number().int().min(0).max(2097152),requests:z.number().int().min(0).max(4),mode:z.enum(['live','recorded'])}),candidate:candidateSchema.nullable(),verification:verificationSchema.optional()});
export type IntakeBatch=z.infer<typeof intakeSchema>;
export function validateIntake(value:unknown,now=new Date()):IntakeBatch{
 const b=intakeSchema.parse(value),s=intakeSources.find(s=>s.id===b.source);if(!s||b.retrieval.url!==s.url||b.part>=b.parts||b.retrieval.bytes>s.maxBytes||b.retrieval.requests>s.requestBudget)throw new Error('Source manifest mismatch');
 const age=now.getTime()-Date.parse(b.checkedAt);if(age< -120000||age>intakeLimits.maxAge)throw new Error('Stale source verification');
 if(b.outcome==='failed'?(b.candidate!==null||!b.error||b.parts!==1):(!!b.error||b.retrieval.requests<1||b.retrieval.bytes<1||b.candidate===null&&b.parts!==1))throw new Error('Invalid source outcome');
 if(b.verification){if(!b.candidate||b.outcome!=='success'||b.verification.url!==b.candidate.eventUrl||!primaryAllowed(b.source,b.verification.url)||Math.abs(now.getTime()-Date.parse(b.verification.retrievedAt))>6*3600000)throw new Error('Invalid verification provenance');if(!('failure' in b.verification))extractVerification(b.source,b.candidate.eventUrl,b.verification);}
 if(b.candidate){const c=b.candidate;if(c.category!==s.scope||c.eventStart&&c.eventEnd&&Date.parse(c.eventEnd)<Date.parse(c.eventStart))throw new Error('Candidate facts mismatch');if(s.adapter==='html-index'){const u=new URL(c.eventUrl);if(u.origin!==new URL(s.url).origin||!u.pathname.startsWith(s.linkPrefix)||c.externalId!==c.eventUrl)throw new Error('Candidate origin mismatch');}
 if(c.sourceText!==undefined&&!c.sourceTextDigest||c.sourceTextTruncated===true&&!c.sourceTextDigest)throw new Error('Missing text provenance');if(c.sourceText!==undefined&&c.sourceTextTruncated!==true&&digest(c.sourceText)!==c.sourceTextDigest)throw new Error('Text digest mismatch');}
 return b;
}
export function batchId(b:IntakeBatch){return digest(`${b.runId}\n${b.source}\n${b.part}`);}
export function manifest(b:IntakeBatch){const {part:_,candidate:__,verification:___,...shared}=b;return digest(JSON.stringify(shared));}
