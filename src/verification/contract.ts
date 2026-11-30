import {z} from 'zod';
import {createHash,createHmac} from 'node:crypto';
import {proofSchema} from '../automation/verification.ts';
export const verificationBase='/api/discovery/verification';
export const limits={candidates:4,documents:3,bytes:24576,documentBytes:262144,requests:6,runRequests:24,origins:1,redirects:0,retries:1,candidateMs:45000,runMs:180000,leaseMs:600000,cooldownMs:3600000,runsPerDay:6,apiMinute:40,apiDay:240} as const;
const id=z.string().regex(/^[a-zA-Z0-9_-]{1,100}$/),candidateId=z.string().regex(/^e-[1-9]\d*$/),digest=z.string().regex(/^[a-f0-9]{64}$/);
export const claimSchema=z.strictObject({version:z.literal(1),runId:id,limit:z.number().int().min(1).max(limits.candidates).default(2),selection:z.enum(['manual','daily']).default('manual'),candidateIds:z.array(candidateId).min(1).max(limits.candidates).optional()}).refine(b=>b.selection!=='daily'||!b.candidateIds,'Daily selection does not accept fixed candidate IDs');
// Client attestations and application checks cannot be smuggled into the trusted
// publication engine. Checks are reconstructed from the submitted documents.
export const documentSchema=proofSchema.omit({attestation:true,applicationCheck:true}).extend({evidenceLinkIssues:z.array(z.enum(['unapproved_official_evidence_link','official_links_truncated'])).max(2).optional(),evidenceLinks:z.array(z.strictObject({url:z.url({protocol:/^https$/}).max(2048),label:z.string().min(1).max(160),kind:z.enum(['application','rules'])})).max(3).optional()}).refine(doc=>{const {evidenceLinks:_,evidenceLinkIssues:__,...proof}=doc;return Buffer.byteLength(JSON.stringify(doc))<=7500&&Buffer.byteLength(JSON.stringify(proof))<=6500;},'Bounded evidence envelope required');
export type EvidenceDocument=z.infer<typeof documentSchema>;
export const failureCodes=['access_restricted','unavailable','invalid_document','budget_exhausted','unaudited_primary_origin','no_permitted_link','conflict','closed_or_historical','complete'] as const;
export const retrievalErrors=['DNS_PRIVATE','DNS_FAILURE','TLS_FAILURE','REDIRECT_REFUSED','ROBOTS_DENIED','SIZE_LIMIT','TIMEOUT','HTTP_403','HTTP_429','HTTP_5XX','UNSUPPORTED_ENCODING','INVALID_DOCUMENT','UNAVAILABLE'] as const;
export const resultSchema=z.strictObject({version:z.literal(1),runId:id,candidateId,fingerprint:digest,
 documents:z.array(documentSchema).max(limits.documents),stop:z.enum(failureCodes),failure:z.enum(retrievalErrors).optional(),
 metrics:z.strictObject({requests:z.number().int().min(0).max(limits.requests),bytes:z.number().int().min(0).max(limits.requests*limits.documentBytes),durationMs:z.number().min(0).max(limits.candidateMs+1000)})});
export const assignmentSchema=z.strictObject({id:candidateId,evidenceId:z.number().int().positive(),source:z.string().max(80),externalId:z.string().max(2048),title:z.string().min(1).max(300),eventUrl:z.string().max(2048),category:z.enum(['morocco','international-online']),fingerprint:digest,reviewVersion:z.number().int().min(0),knownDuplicate:z.boolean()});
export type Assignment=z.infer<typeof assignmentSchema>;
export type VerificationSubmission=z.infer<typeof resultSchema>;
export const hash=(s:string|Uint8Array)=>createHash('sha256').update(s).digest('hex');
export function mac(secret:string,path:string,timestamp:string,id:string,body:string|Uint8Array){return createHmac('sha256',secret).update(`verification-v1\nPOST\n${path}\n${timestamp}\n${id}\n${hash(body)}`).digest('hex');}
export function signedHeaders(secret:string,path:string,body:string,now=new Date()){const timestamp=String(Math.floor(now.getTime()/1000)),id=hash(path+'\n'+body);return {'Content-Type':'application/json','X-Verification-Time':timestamp,'X-Verification-Id':id,Authorization:'Verification-HMAC '+mac(secret,path,timestamp,id,body)};}
