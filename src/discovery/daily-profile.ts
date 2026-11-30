import {discoveryRegistry} from './expansion.ts';
import {discoverySources} from '../discovery-config.ts';
// The Worker retains its existing six-feed timer. Do not collect those twice.
export const dailyCron='17 7 * * *'; // Proposed UTC only; no active YAML trigger.
export const dailyBounds={sources:3,candidatesPerSource:8,batches:24,collectionMs:120000,submissionMs:120000,verificationCandidates:4} as const;
export function dailySources(){
 const ids=['emi-news','add-news','hcp-tanger'];
 const active=new Set(discoverySources.filter(s=>s.enabled).map(s=>s.id));
 for(const id of ids){const s=discoveryRegistry.find(s=>s.id===id);if(!s||!s.enabled||s.state!=='approved'||s.adapter!=='html-index'||s.maxBytes>524288||s.requestBudget>4||active.has(id))throw Error('Daily source ownership/budget discrepancy');}
 return ids;
}
