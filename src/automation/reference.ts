import type {Database} from '../local-d1.ts';
import {evidenceStatement} from '../discovery/evidence-write.ts';
import {z} from 'zod';
import {primaryAllowed} from './verification.ts';
const item=z.object({source:z.string(),externalId:z.string(),title:z.string(),eventUrl:z.url(),category:z.enum(['morocco','international-online']),format:z.enum(['online','in-person','hybrid','unknown']),eventStart:z.string().nullable(),eventEnd:z.string().nullable(),sourceUrl:z.url(),checkedAt:z.iso.datetime(),responseSha256:z.string()});
export async function loadReferenceCandidates(db:Database,input:unknown){const report=z.object({runId:z.string(),candidates:z.array(item).max(32)}).parse(input);for(const c of report.candidates){const {source,externalId,sourceUrl,checkedAt,responseSha256,...facts}=c;await evidenceStatement(db,{source,externalId,feedUrl:sourceUrl,checkedAt,fields:{...facts,registrationStatus:'unknown',moroccoEligibility:{status:'unknown'},reference:{runId:report.runId,mode:'recorded-public-source-report',sha256:responseSha256}}},null,null).run();}return report.candidates;}
