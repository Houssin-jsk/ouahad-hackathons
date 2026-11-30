import type { Source } from '../importer.ts';
import {publicationEmailConfig,type ResendConfig,type EmailEnvironment} from '../email/config.ts';
import type {VerificationEnvironment} from '../verification/api.ts';

export type DiscoveryEnvironment = EmailEnvironment & VerificationEnvironment & { AUTH_MODE?:string; DISCOVERY_DESK_ENABLED?:string; DISCOVERY_OWNER_USER_IDS?:string; AUTO_PUBLICATION_ENABLED?:string; OWNER_PUBLICATION_EMAIL_ENABLED?:string; AUTOMATION_VERIFIER_SECRET?:string };
export type DiscoveryDeskConfig = {
  verification?:boolean;
  publicationEmail?:ResendConfig; publicationTestEnabled?:boolean;
  automation?:{publicationAvailable:boolean;notificationLiveAvailable:boolean;verifierSecret?:string;localCapture?:boolean};
  owners:string[];
  manualRuns?:boolean;
  // Only injected by the local replay preview/tests. Normal operation uses the real configured adapters.
  sources?:()=>Promise<Source[]>;
  replay?:boolean;
};
export function discoveryDeskConfig(env:DiscoveryEnvironment,development=false):DiscoveryDeskConfig|undefined {
  if(env.DISCOVERY_DESK_ENABLED!=='true')return;
  const owners=(env.DISCOVERY_OWNER_USER_IDS??'').split(',').map(s=>s.trim()).filter(Boolean);
  if(!owners.length||owners.some(id=>!/^usr_[A-Za-z0-9_-]+$/.test(id)&&!(development&&env.AUTH_MODE==='demo'&&id==='dev-aya')))return;
  return {owners,verification:env.VERIFICATION_RUNNER_ENABLED==='true',publicationEmail:publicationEmailConfig(env)??undefined,publicationTestEnabled:env.OWNER_PUBLICATION_TEST_ENABLED==='true',automation:{publicationAvailable:env.AUTO_PUBLICATION_ENABLED==='true',notificationLiveAvailable:env.OWNER_PUBLICATION_EMAIL_ENABLED==='true',verifierSecret:env.AUTOMATION_VERIFIER_SECRET,localCapture:development}};
}
