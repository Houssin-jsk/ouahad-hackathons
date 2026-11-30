// Local captures only. Deliberately does not read Resend config, secrets or production bindings.
import {openLocalD1,migrate} from '../src/local-d1.ts';
import {runOwnerNotifications} from '../src/automation/notifications.ts';
const [language='en',...extra]=process.argv.slice(2);if(!['en','fr','ar'].includes(language)||extra.length)throw new Error('Use node scripts/automation-notifications.ts [en|fr|ar]');
const r=await openLocalD1('.local/d1-automation');try{await migrate(r.db);console.log(JSON.stringify(await runOwnerNotifications(r.db,{capture:true,language:language as 'en'|'fr'|'ar'})));}finally{await r.close();}
