import type {Participation} from './participation.ts';
export const participationCopy={
 en:{eligible:'All eligible entrants',unspecified:'Scope unconfirmed',phaseUnknown:'Phase unconfirmed',fees:'Mandatory fees — including later rounds',unknown:'Fees not fully verified',free:'Free',team:'per team',person:'per person',entry:'per entry',conditions:'Participation conditions',all:'All teams',outside:'Teams outside India',india:'Teams in India',round2:'Round 2',entryRound:'Registration / Round 1',registration:'Registration',allRounds:'All rounds'},
 fr:{eligible:'Tous les participants admissibles',unspecified:'Public concerné non confirmé',phaseUnknown:'Phase non confirmée',fees:'Frais obligatoires — y compris les phases suivantes',unknown:'Frais non entièrement vérifiés',free:'Gratuit',team:'par équipe',person:'par personne',entry:'par inscription',conditions:'Conditions de participation',all:'Toutes les équipes',outside:'Équipes hors de l’Inde',india:'Équipes en Inde',round2:'Phase 2',entryRound:'Inscription / Phase 1',registration:'Inscription',allRounds:'Toutes les phases'},
 ar:{eligible:'جميع المشاركين المؤهلين',unspecified:'الفئة المعنية غير مؤكدة',phaseUnknown:'المرحلة غير مؤكدة',fees:'الرسوم الإلزامية — بما فيها المراحل اللاحقة',unknown:'الرسوم غير مؤكدة بالكامل',free:'مجاني',team:'لكل فريق',person:'لكل شخص',entry:'لكل تسجيل',conditions:'شروط المشاركة',all:'جميع الفرق',outside:'الفرق خارج الهند',india:'الفرق في الهند',round2:'المرحلة الثانية',entryRound:'التسجيل / المرحلة الأولى',registration:'التسجيل',allRounds:'جميع المراحل'},
};
export function feeLines(p:Participation,lang:keyof typeof participationCopy){const t=participationCopy[lang];return p.fees.map(f=>{
 const phase=({'Round 2':t.round2,'Registration / Round 1':t.entryRound,Registration:t.registration,'All rounds':t.allRounds,'Unspecified phase':t.phaseUnknown}[f.phase]??f.phase);
 const scope=({'All eligible entrants':t.eligible,Unspecified:t.unspecified,'All teams':t.all,'Teams outside India':t.outside,'Teams in India':t.india}[f.scope]??f.scope);
 const amount=f.amount===0?t.free:f.currency?new Intl.NumberFormat(lang==='ar'?'ar-MA':lang==='fr'?'fr-MA':'en-GB',{style:'currency',currency:f.currency,currencyDisplay:'code'}).format(f.amount):String(f.amount);
 return `${phase}: ${amount} ${t[f.unit]} · ${scope}`;
 });}
