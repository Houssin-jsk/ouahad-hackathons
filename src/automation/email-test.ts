import {randomUUID} from 'node:crypto';
import type {Database} from '../local-d1.ts';
import type {ResendConfig} from '../email/config.ts';
import {enqueueEmail,deliveryStatus} from '../email/queue.ts';
import {dispatchTransactionalEmail} from '../email/service.ts';
import {layout} from '../email/templates.ts';

export async function verifiedPublicationOwner(db:Database,config:ResendConfig,user:string){
 return config.ownerUserIds?.length===1&&config.ownerUserIds[0]===user&&config.ownerAddresses.length===1&&Boolean(await db.prepare("SELECT 1 FROM email_reminder_settings s JOIN provider_identities p ON p.user_id=s.user_id WHERE s.user_id=? AND s.delivery_email=? AND s.verified_at IS NOT NULL AND s.verification_kind='mailbox-code' AND p.issuer='https://accounts.google.com'").bind(user,config.ownerAddresses[0]).first());
}
export async function authorizePublicationTest(db:Database,delivery:string,user:string|null,address:string,now:Date){
 return Boolean(user&&await db.prepare("SELECT t.id FROM owner_publication_tests t JOIN email_reminder_settings s ON s.user_id=t.user_id WHERE t.delivery_id=? AND t.user_id=? AND t.created_at>? AND s.delivery_email=? AND s.verified_at IS NOT NULL AND s.verification_kind='mailbox-code'").bind(delivery,user,new Date(now.getTime()-3600000).toISOString(),address).first());
}
const copy={en:{title:'[TEST] Ouahad publication email — no event published',body:'Owner-only delivery test. No hackathon was created or published. Automatic publication and AI remain off.'},fr:{title:'[TEST] E-mail de publication Ouahad — aucun événement publié',body:'Test de livraison réservé au propriétaire. Aucun hackathon créé ou publié. La publication automatique et l’IA restent désactivées.'},ar:{title:'[TEST] اختبار بريد نشر Ouahad — لم تُنشر أي فعالية',body:'اختبار تسليم للمالك فقط. لم يُنشأ أو يُنشر أي هاكاثون. النشر التلقائي والذكاء الاصطناعي معطّلان.'}};
export async function sendPublicationTest(db:Database,config:ResendConfig,user:string,command:string,language:'en'|'fr'|'ar',now=new Date(),fetcher?:typeof fetch){
 if(!/^[a-f0-9-]{36}$/.test(command)||!await verifiedPublicationOwner(db,config,user))throw new Error('Verified configured owner required');
 // A single atomic claim prevents concurrent fresh commands exceeding one/day.
 await db.prepare("INSERT OR IGNORE INTO owner_publication_tests(id,user_id,language,created_at) SELECT ?,?,?,? WHERE NOT EXISTS(SELECT 1 FROM owner_publication_tests WHERE user_id=? AND created_at>?)").bind(command,user,language,now.toISOString(),user,new Date(now.getTime()-86400000).toISOString()).run();
 const test=await db.prepare('SELECT * FROM owner_publication_tests WHERE id=? AND user_id=?').bind(command,user).first<{created_at:string;language:'en'|'fr'|'ar';delivery_id:string|null}>();
 if(!test)return {state:'limited'};
 const t=copy[test.language],expires=new Date(Date.parse(test.created_at)+3600000);
 const delivery=await enqueueEmail(db,config,'publication','owner-test:'+command,{to:config.ownerAddresses,subject:t.title,text:t.body,html:layout(test.language,t.title,t.body,`<h1>${t.title}</h1><p>${t.body}</p>`,'OUAHAD · TEST')},expires,now,{user,challenge:'owner-publication-test:'+command});
 await db.prepare('UPDATE owner_publication_tests SET delivery_id=? WHERE id=? AND user_id=? AND(delivery_id IS NULL OR delivery_id=?)').bind(delivery,command,user,delivery).run();
 await dispatchTransactionalEmail(db,config,delivery,{now,fetcher});
 const status=await deliveryStatus(db,delivery);return {state:status?.state??'missing'};
}
export const publicationTestCommand=()=>randomUUID();
