import type { Source } from '../importer.ts';

export type DiscoveryEnvironment = { AUTH_MODE?:string; DISCOVERY_DESK_ENABLED?:string; DISCOVERY_OWNER_USER_IDS?:string };
export type DiscoveryDeskConfig = {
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
  return {owners};
}
