import type {Database} from '../local-d1.ts';
// Counts native D1 calls and SQL statements separately; CPU is not inferred from wall time.
export function measuredDatabase(db:Database){const metrics={calls:0,statements:0,rowsRead:0,rowsWritten:0},original=new WeakMap<object,any>();
 const record=(r:any)=>{for(const row of Array.isArray(r)?r:[r]){metrics.rowsRead+=Number(row?.meta?.rows_read??0);metrics.rowsWritten+=Number(row?.meta?.rows_written??0);}return r;};
 const wrap=(statement:any):any=>{const proxy=new Proxy(statement,{get(target,key){if(key==='bind')return(...args:unknown[])=>wrap(target.bind(...args));if(key==='first')return async(column?:string)=>{metrics.calls++;metrics.statements++;const result=record(await target.all()),row=result.results[0];return row?(column?row[column]??null:row):null;};if(['all','run','raw'].includes(String(key)))return async(...args:unknown[])=>{metrics.calls++;metrics.statements++;return record(await target[key](...args));};return target[key];}});original.set(proxy,statement);return proxy;};
 return {metrics,db:{prepare:(sql:string)=>wrap(db.prepare(sql)),batch:async(statements:any[])=>{metrics.calls++;metrics.statements+=statements.length;return record(await db.batch(statements.map(s=>original.get(s)??s)));}} as Database};
}
