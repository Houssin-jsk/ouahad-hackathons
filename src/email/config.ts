import { z } from "zod";
export type EmailEnvironment={
  OWNER_PUBLICATION_EMAIL_ENABLED?:string; OWNER_PUBLICATION_TEST_ENABLED?:string; DISCOVERY_OWNER_USER_IDS?:string;
  EMAIL_DELIVERY_MODE?:string; EMAIL_PUBLIC_ENABLED?:string; EMAIL_MAILBOX_TEST_VERIFIED?:string;
  EMAIL_FROM?:string; RESEND_API_KEY?:string; EMAIL_ENCRYPTION_KEY?:string; EMAIL_OWNER_ADDRESSES?:string; EMAIL_SMOKE_ALLOWED?:string;
  EMAIL_ADDRESS_MODE?:string; EMAIL_REMINDER_MODE?:string; EMAIL_OWNER_USER_IDS?:string;
};
// Owner notices are independent of public login/reminder rollout. Both the Desk
// allowlist and the existing email owner allowlist must identify the same user.
export function publicationEmailConfig(env:EmailEnvironment):ResendConfig|null{
 const base=resendConfig(env),users=(env.EMAIL_OWNER_USER_IDS??'').split(',').map(v=>v.trim()).filter(Boolean),owners=(env.DISCOVERY_OWNER_USER_IDS??'').split(',').map(v=>v.trim());
 if(!base||base.ownerAddresses.length!==1||users.length!==1||!/^usr_[\w-]+$/.test(users[0]!)||!owners.includes(users[0]!))return null;
 return {...base,ownerOnly:true,googleOnly:true,ownerUserIds:users,ownerPublicationEnabled:true,allowedKinds:['publication']};
}
export type ResendConfig={mode:"resend";apiKey:string;encryptionKey:string;from:string;publicEnabled:boolean;ownerAddresses:string[];ownerOnly?:boolean;
  ownerUserIds?:string[];googleOnly?:boolean;ownerPublicationEnabled?:boolean;allowedKinds?:("signin"|"reminder-address"|"reminder"|"publication")[]};
export function resendConfig(env:EmailEnvironment):ResendConfig|null{
  if(env.EMAIL_DELIVERY_MODE!=="resend")return null;
  try{
    const from=env.EMAIL_FROM??"",match=/^(?:[^<>\r\n]+ <([^<>\s]+@notify\.ouahad\.space)>|([^<>\s]+@notify\.ouahad\.space))$/.exec(from);
    if(!match||!z.email().safeParse(match[1]??match[2]).success||!env.RESEND_API_KEY?.trim()||/[\r\n]/.test(env.RESEND_API_KEY))return null;
    if(!/^[A-Za-z0-9_-]{43}$/.test(env.EMAIL_ENCRYPTION_KEY??""))return null;
    const ownerAddresses=(env.EMAIL_OWNER_ADDRESSES??"").split(",").map((v)=>v.trim().toLowerCase()).filter(Boolean);
    if(ownerAddresses.some((v)=>!z.email().safeParse(v).success))return null;
    return {mode:"resend",apiKey:env.RESEND_API_KEY!,encryptionKey:env.EMAIL_ENCRYPTION_KEY!,from,
      publicEnabled:env.EMAIL_PUBLIC_ENABLED==="true"&&env.EMAIL_MAILBOX_TEST_VERIFIED==="true",ownerAddresses};
  }catch{return null;}
}

// Address verification and reminder delivery have their own rollout gates. Neither enables login.
export function accountEmailConfig(env:EmailEnvironment,kind:"address"|"reminder"):ResendConfig|null{
  const mode=kind==="address"?env.EMAIL_ADDRESS_MODE:env.EMAIL_REMINDER_MODE;
  const config=resendConfig(env);if(!config)return null;
  if(mode==="public"&&config.publicEnabled)return {...config,ownerOnly:false,googleOnly:true,allowedKinds:["reminder-address","reminder"]};
  if(mode!=="owner")return null;
  const users=(env.EMAIL_OWNER_USER_IDS??"").split(",").map(value=>value.trim()).filter(Boolean);
  if(!config.ownerAddresses.length||!users.length||users.some(value=>!/^usr_[\w-]+$/.test(value)))return null;
  return {...config,ownerOnly:true,ownerUserIds:users,googleOnly:true,allowedKinds:["reminder-address","reminder"]};
}
