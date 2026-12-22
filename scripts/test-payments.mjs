// Real SQLite executes the same schema and conditional statements as Cloudflare D1.
// The async adapter below matches the subset of D1 used by functions/_lib/store.js.
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { paymentMode, money, paymentMatches, toCents, PRODUCTS, TIMES } from '../functions/_lib/payments.js';
import { SCHEMA, storeFor } from '../functions/_lib/store.js';
import { processVerifiedEvent } from '../functions/api/webhook/waffo.js';
import { onRequestGet as readOrder } from '../functions/api/order.js';
import { onRequestGet as readFile } from '../functions/api/file.js';
import { sampleOutline, inspectBinarySTL } from '../src/lib/geometry.js';

class Statement {
  constructor(db, sql, args = []) { this.db = db; this.sql = sql; this.args = args; }
  bind(...args) { return new Statement(this.db, this.sql, args); }
  async first() { return this.db.prepare(this.sql).get(...this.args) ?? null; }
  async run() { const info = this.db.prepare(this.sql).run(...this.args); return { success: true, meta: { changes: info.changes } }; }
  async all() { return { success: true, results: this.db.prepare(this.sql).all(...this.args) }; }
}
class D1Test {
  constructor() { this.db = new DatabaseSync(':memory:'); for (const sql of SCHEMA) this.db.exec(sql); }
  prepare(sql) { return new Statement(this.db, sql); }
  async batch(statements) { this.db.exec('BEGIN IMMEDIATE'); try { const out = statements.map(s => this.db.prepare(s.sql).run(...s.args)); this.db.exec('COMMIT'); return out; } catch (error) { this.db.exec('ROLLBACK'); throw error; } }
  reset() { for (const table of ['intents','designs','order_intents','revocations','refund_orders','processed_events','anomalies']) this.db.exec(`DELETE FROM ${table}`); }
  expiry(table, id) { return this.db.prepare(`SELECT expires_at FROM ${table} WHERE id=?`).get(id)?.expires_at; }
}
class MemoryKV { constructor() { this.map = new Map(); } async get(k) { return this.map.get(k) ?? null; } async put(k,v) { this.map.set(k,v); } }
const DB = new D1Test();
const env = { WAFFO_ENVIRONMENT:'test', PAYMENT_MODE:'test', PAYMENT_COPY_READY:'false', WAFFO_STORE_ID:'STO_test', WAFFO_MERCHANT_ID:'MER_test', WAFFO_EXPORT_PRODUCT_ID:'PROD_export', DB, RATE_LIMITS:new MemoryKV() };
const store = storeFor(env);
const intent='11111111-1111-4111-8111-111111111111';
const fileUrl=i=>`https://cutterbase.com/api/file?intent=${i}`;
const orderUrl=i=>`https://cutterbase.com/api/order?intent=${i}`;
async function addIntent(id=intent) {
  await store.putPending(id,{status:'pending',productKey:'export',productName:PRODUCTS.export.productName,amount:'10.00',currency:'USD',mode:'test',designId:id,createdAt:new Date().toISOString()},{outline:sampleOutline('star'),width:80,thickness:1.2,height:12});
}
const event=(id=intent,overrides={})=>({storeId:env.WAFFO_STORE_ID,mode:'test',eventType:'order.completed',eventId:'evt_1',data:{orderMetadata:{intent_id:id,product:'export'},orderMerchantExternalId:id,orderId:'ORD_1',paymentId:'PAY_1',productName:PRODUCTS.export.productName,currency:'USD',chargedAmount:'10.00',buyerEmail:'buyer@example.test',...overrides}});
const refundEvent=(id=intent,overrides={})=>({storeId:env.WAFFO_STORE_ID,mode:'test',eventType:'refund.succeeded',eventId:'evt_refund',data:{orderMetadata:{intent_id:id},orderMerchantExternalId:id,orderId:'ORD_1',refundedAmount:'10.00',...overrides}});
const publicOrder=async(id=intent,currentEnv=env)=>(await readOrder({request:new Request(orderUrl(id)),env:currentEnv})).json();

assert.equal(paymentMode(env),'test'); assert.equal(paymentMode({...env,PAYMENT_MODE:'live',WAFFO_ENVIRONMENT:'prod',PAYMENT_COPY_READY:'true'}),'live'); assert.equal(TIMES.sessionSeconds,3600);
assert.equal(money('10.00'),'10.00'); for(const bad of ['10','10.004','0xa','1e1','',true,[10],{},null]) assert.equal(money(bad),null);
assert.equal(toCents('10.81'),1081); assert.equal(toCents('10.004'),null); assert.equal(toCents('0xa'),null);
assert.equal(paymentMatches({chargedAmount:'10.00',taxAmount:'0.00'},'10.00'),true);
assert.equal(paymentMatches({chargedAmount:'10.81',taxAmount:'0.81',listPrice:{subtotal:'10.00',taxAmount:'0.81',total:'10.81',discountAmount:'0.00'}},'10.00'),true,'tax-exclusive $10 product with $0.81 tax must unlock');
for(const bad of [{chargedAmount:'10.00',taxAmount:'0.81'},{chargedAmount:'10.81',taxAmount:'0.80'},{chargedAmount:'10.81',listPrice:{subtotal:'9.00',taxAmount:'0.81',total:'10.81'}},{chargedAmount:'10.81',taxAmount:'0.81',listPrice:{subtotal:'10.00',taxAmount:'0.81',total:'10.81',discountAmount:'1.00'}}]) assert.equal(paymentMatches(bad,'10.00'),false,JSON.stringify(bad));

await addIntent();
assert.equal((await readFile({request:new Request(fileUrl(intent)),env})).status,402);
assert.equal((await processVerifiedEvent(event(),env)).status,200);
let rec=await store.getIntent(intent); assert.equal(rec.status,'paid'); assert.equal(rec.buyerEmail,'buyer@example.test'); assert.equal(await store.getOrderIntent('ORD_1'),intent);
let ttl=DB.expiry('designs',intent)-Date.now(); assert.ok(Math.abs(ttl-TIMES.designPaidSeconds*1000)<10000,'paid design gets a fresh 30-day TTL');
let api=await publicOrder(); assert.equal(api.paid,true); assert.equal(api.downloadable,true); assert.equal(api.deliveryState,'ready'); assert.equal('buyerEmail' in api,false);
let file=await readFile({request:new Request(fileUrl(intent)),env}); assert.equal(file.status,200); assert.equal(file.headers.get('content-type'),'model/stl'); const info=inspectBinarySTL(new Uint8Array(await file.arrayBuffer())); assert.ok(info.triangles>=100); assert.ok(Math.abs(info.max[0]-info.min[0]-80)<.001);

// Duplicate and conflicting orders cannot overwrite the paid record or its time.
const paidAt=rec.paidAt; assert.equal((await processVerifiedEvent(event(intent,{}),env)).status,200); assert.equal((await store.getIntent(intent)).paidAt,paidAt);
// A buyer in a taxed jurisdiction pays more cash but still bought the $10.00 taxable subtotal.
DB.reset(); await addIntent(); const taxed=event(); taxed.data.chargedAmount='10.81'; taxed.data.taxAmount='0.81'; taxed.data.listPrice={subtotal:'10.00',taxAmount:'0.81',total:'10.81',listTotal:'10.81',discountAmount:'0.00'};
assert.equal((await processVerifiedEvent(taxed,env)).status,200); let taxedRec=await store.getIntent(intent); assert.equal(taxedRec.status,'paid'); assert.equal(taxedRec.paidAmount,'10.81');
let taxedFile=await readFile({request:new Request(fileUrl(intent)),env}); assert.equal(taxedFile.status,200,'taxed buyer receives the STL'); await taxedFile.arrayBuffer();
// Restore the normal paid fixture for later conflict checks.
DB.reset(); await addIntent(); assert.equal((await processVerifiedEvent(event(),env)).status,200); rec=await store.getIntent(intent);
assert.equal((await processVerifiedEvent({...event(intent,{orderId:'ORD_other'}),eventId:'evt_other_order'},env)).status,500); assert.equal((await store.getIntent(intent)).orderId,'ORD_1');
assert.equal((await processVerifiedEvent(refundEvent(),env)).status,200);
rec=await store.getIntent(intent); assert.equal(rec.status,'refunded'); assert.ok(await store.getRevocation(intent)); assert.equal((await readFile({request:new Request(fileUrl(intent)),env})).status,403);
assert.equal((await processVerifiedEvent(event(),env)).status,200); assert.equal((await store.getIntent(intent)).status,'refunded'); api=await publicOrder(); assert.equal(api.paid,false); assert.equal(api.deliveryState,'refunded');

// Out-of-order refund with only inherited orderMerchantExternalId.
DB.reset(); await addIntent(); assert.equal((await processVerifiedEvent(refundEvent(intent,{orderId:'ORD_early',orderMetadata:undefined}),env)).status,200); assert.ok(await store.getRevocation(intent));
assert.equal((await processVerifiedEvent(event(intent,{orderId:'ORD_early',orderMetadata:undefined}),env)).status,200); assert.equal((await store.getIntent(intent)).status,'refunded'); assert.equal((await readFile({request:new Request(fileUrl(intent)),env})).status,403);

// No metadata or external id: refund marker arrives first and blocks later payment.
const orphan='22222222-2222-4222-8222-222222222222';
assert.equal((await processVerifiedEvent({storeId:env.WAFFO_STORE_ID,mode:'test',eventType:'refund.succeeded',eventId:'evt_orphan_refund',data:{orderId:'ORD_orphan',refundedAmount:'10.00'}},env)).status,200); assert.ok(await store.getRefundForOrder('ORD_orphan'));
await addIntent(orphan); assert.equal((await processVerifiedEvent(event(orphan,{orderMetadata:undefined,orderId:'ORD_orphan',paymentId:'PAY_orphan'}),env)).status,200);
assert.equal((await store.getIntent(orphan)).status,'refunded'); assert.ok(await store.getRevocation(orphan)); assert.equal((await readFile({request:new Request(fileUrl(orphan)),env})).status,403);

// Refunds remain valid while checkout is disabled or after switching to another environment.
DB.reset(); await addIntent(); await processVerifiedEvent(event(),env);
const liveEnv={...env,PAYMENT_MODE:'live',WAFFO_ENVIRONMENT:'prod',PAYMENT_COPY_READY:'true'};
api=await publicOrder(intent,liveEnv); assert.equal(api.paid,true); assert.equal(api.downloadable,false); assert.equal(api.deliveryState,'unavailable'); assert.equal((await readFile({request:new Request(fileUrl(intent)),env:liveEnv})).status,403);
assert.equal((await processVerifiedEvent({...refundEvent(),eventId:'evt_refund_after_live_switch'},liveEnv)).status,200); assert.equal((await store.getIntent(intent)).status,'refunded');
const disabledEnv={...env,PAYMENT_MODE:'disabled'}; DB.reset(); await addIntent(); await processVerifiedEvent(event(),disabledEnv); api=await publicOrder(intent,disabledEnv); assert.equal(api.paid,true); assert.equal(api.downloadable,false); assert.equal(api.deliveryState,'closed'); assert.equal((await readFile({request:new Request(fileUrl(intent)),env:disabledEnv})).status,503);
assert.equal((await processVerifiedEvent({...refundEvent(),eventId:'evt_refund_disabled'},disabledEnv)).status,200); assert.equal((await readFile({request:new Request(fileUrl(intent)),env})).status,403);

// Atomic race regressions: two different paid orders cannot both win.
DB.reset(); await addIntent(); await addIntent(orphan);
const shared=event(intent,{orderId:'ORD_A'}), rival=event(orphan,{orderId:'ORD_B'});
// Point the rival's metadata at the same intent to force a true same-row race.
rival.data.orderMetadata.intent_id=intent; rival.data.orderMerchantExternalId=intent;
const races=await Promise.all([processVerifiedEvent(shared,env),processVerifiedEvent(rival,env)]); console.log('same-intent order race HTTP',races.map(r=>r.status)); rec=await store.getIntent(intent); assert.equal(rec.status,'paid'); assert.ok(['ORD_A','ORD_B'].includes(rec.orderId));
assert.equal(await store.getOrderIntent(rec.orderId),intent); assert.equal(await store.getOrderIntent(rec.orderId==='ORD_A'?'ORD_B':'ORD_A'),null);

// A second intent cannot join an order id already owned by another intent; a later order-only refund still finds the owner.
DB.reset(); await addIntent(); await addIntent(orphan);
assert.equal((await processVerifiedEvent(event(intent,{orderId:'ORD_SHARED'}),env)).status,200);
assert.equal((await processVerifiedEvent(event(orphan,{orderId:'ORD_SHARED'}),env)).status,500);
assert.equal((await store.getIntent(orphan)).status,'pending'); assert.equal(await store.getOrderIntent('ORD_SHARED'),intent);
assert.equal((await processVerifiedEvent({storeId:env.WAFFO_STORE_ID,mode:'test',eventType:'refund.succeeded',eventId:'evt_shared_refund',data:{orderId:'ORD_SHARED',refundedAmount:'10.00'}},env)).status,200);
assert.equal((await store.getIntent(intent)).status,'refunded'); assert.equal((await store.getIntent(orphan)).status,'pending');

// Refund racing payment: regardless of which batch reaches SQLite first, final state is revoked.
DB.reset(); await addIntent(); const refundRace=refundEvent(intent,{eventId:'evt_race_refund'}); await Promise.all([processVerifiedEvent(event(intent,{orderId:'ORD_RACE'}),env),processVerifiedEvent(refundRace,env)]);
assert.equal((await store.getIntent(intent)).status,'refunded'); assert.ok(await store.getRevocation(intent)); assert.equal((await readFile({request:new Request(fileUrl(intent)),env})).status,403);

// Chargeback.filed shares the terminal revocation path.
DB.reset(); await addIntent(); await processVerifiedEvent(event(intent,{orderId:'ORD_CB'}),env); assert.equal((await processVerifiedEvent({storeId:env.WAFFO_STORE_ID,mode:'test',eventType:'chargeback.filed',eventId:'evt_cb',data:{orderId:'ORD_CB',orderMerchantExternalId:intent,disputedAmount:'10.00'}},env)).status,200); assert.equal((await readFile({request:new Request(fileUrl(intent)),env})).status,403);

// Wrong store/mode/product/amount/missing reference never unlock a pending file.
for(const [label,build] of [['store',()=>event(intent,{...{},}) ],['amount',()=>{let e=event();e.data.chargedAmount='1.00';return e;}],['array amount',()=>{let e=event();e.data.chargedAmount=[10];return e;}],['product',()=>{let e=event();e.data.productName='Other';return e;}]]){DB.reset();await addIntent();let e=build();if(label==='store')e.storeId='STO_other';await processVerifiedEvent(e,env);assert.equal((await store.getIntent(intent)).status,'pending');assert.equal((await readFile({request:new Request(fileUrl(intent)),env})).status,402);}
DB.reset();await addIntent();assert.equal((await processVerifiedEvent({...event(),eventId:'evt_mode',mode:'prod'},env)).status,200);assert.equal((await store.getIntent(intent)).status,'pending');
let missing=event();delete missing.data.orderMetadata;delete missing.data.orderMerchantExternalId;DB.reset();await addIntent();await processVerifiedEvent(missing,env);assert.equal((await store.getIntent(intent)).status,'pending');
DB.reset(); assert.equal((await processVerifiedEvent(event(),env)).status,503);

// Expired design reports 410 and the order page agrees; unpaid rows expire too.
DB.reset();await addIntent();await processVerifiedEvent(event(),env);DB.db.prepare('DELETE FROM designs WHERE id=?').run(intent);assert.equal((await readFile({request:new Request(fileUrl(intent)),env})).status,410);api=await publicOrder();assert.equal(api.paid,true);assert.equal(api.downloadable,false);assert.equal(api.deliveryState,'expired');
DB.reset();await addIntent();assert.ok(DB.expiry('intents',intent)-Date.now()>6.9*86400000);DB.db.prepare('UPDATE intents SET expires_at=? WHERE id=?').run(Date.now()-1,intent);assert.equal(await store.getIntent(intent),null);
console.log('D1 SQLite payment checks passed: atomic races, strict money, TTL reset, idempotency, out-of-order refunds, mode switches, chargeback and STL delivery.');
