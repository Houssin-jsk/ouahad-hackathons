import type { SourceObservation, Source } from '../importer.ts';
import type { Candidate } from '../model.ts';

// Small replaceable boundaries. No inference provider, framework or automatic approval is wired in.
export type FactState = 'confirmed' | 'unconfirmed' | 'conflicting';
export type FactAssessment = { value: unknown; state: FactState; evidenceUrl: string | null; note?: string };
export type Assessments = Record<string, FactAssessment>;
export interface SourceDiscovery { sources(): Promise<Source[]> }
export interface ContentRetrieval { retrieve(url: string): Promise<{url:string; text:string; checkedAt:string}> }
export interface EvidenceExtraction { extract(evidence:SourceObservation): Promise<Assessments> }
export interface EligibilityVerification { verify(evidence:SourceObservation): Promise<FactAssessment> }
export interface Deduplication { matches(title:string,url:string): Promise<{id:string;reason:string}[]> }
export interface MultilingualDraftGeneration { draft(evidence:SourceObservation): Promise<Partial<Record<'en'|'fr'|'ar',string>>> }
export interface HumanApproval { propose(candidate:Candidate,actorUserId:string): Promise<string> }
