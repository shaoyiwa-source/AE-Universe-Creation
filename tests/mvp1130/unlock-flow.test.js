// node tests/mvp1130/unlock-flow.test.js — local, ECPay stage keys, memory order store. No network.
process.env.ECPAY_MODE='stage'; process.env.AE_ORDER_STORE='memory'; process.env.VERCEL_ENV='preview';
delete process.env.ECPAY_MERCHANT_ID; delete process.env.ECPAY_HASH_KEY; delete process.env.ECPAY_HASH_IV;
const assert=require('assert');
const dispatch=require('../../api/ecpay/create-order.js');
const ret=require('../../api/ecpay/return.js');
const result=require('../../api/payment/ecpay-v2/order-result.js');
const L=require('../../api/ecpay/_lib');
function mk(method,query,body,headers){return{method,query:query||{},body:body||'',headers:Object.assign({host:'x.vercel.app','x-forwarded-proto':'https'},headers||{})};}
function res(){const r={h:{},code:200,out:null,setHeader(k,v){this.h[k.toLowerCase()]=v},status(c){this.code=c;return this},json(o){this.out=o;return this},send(s){this.out=s;return this},end(s){this.out=s;return this}};return r;}
let n=0;const ok=(c,m)=>{assert.ok(c,m);n++;console.log('PASS',m)};
(async()=>{
 let r=res(); await dispatch(mk('GET',{route:'catalog'}),r);
 ok(r.code===200&&r.out.items.some(i=>i.sku==='APP-GUANGMING-SCREEN'&&i.price_tbd&&i.amount===1&&i.test_amount),'catalog: app price_tbd, stage test amount 1');
 ok(r.out.items.some(i=>i.sku==='WP-COLOR-ORBITS'&&i.amount===133),'catalog: wallpaper keeps server price 133');
 r=res(); await dispatch(mk('POST',{route:'app'},'sku=APP-GUANGMING-SCREEN',{origin:'https://evil.example','content-type':'application/x-www-form-urlencoded'}),r);
 ok(r.code===403,'create: cross-origin POST refused');
 r=res(); await dispatch(mk('POST',{route:'app'},'sku=APP-NOPE',{origin:'https://x.vercel.app','content-type':'application/x-www-form-urlencoded',accept:'application/json'}),r);
 ok(r.code===400,'create: unknown sku 400');
 r=res(); await dispatch(mk('POST',{route:'app'},'sku=APP-SHENGMING-GUANGYAO&amount=99999',{origin:'https://x.vercel.app','content-type':'application/x-www-form-urlencoded',accept:'application/json'}),r);
 ok(r.code===200&&r.out.amount===1&&r.out.sku==='APP-SHENGMING-SHENGGUANG'&&/^AEA52/.test(r.out.merchant_trade_no),'create: alias sku, client amount ignored, AEA52 trade no');
 ok(r.out.checkout_url.includes('payment-stage.ecpay.com.tw'),'create: stage cashier URL');
 ok(r.out.fields.CheckMacValue===L.createCheckMacValue(Object.fromEntries(Object.entries(r.out.fields).filter(([k])=>k!=='CheckMacValue')),L.STAGE_AIO.hashKey,L.STAGE_AIO.hashIV),'create: CheckMacValue valid');
 const tn=r.out.merchant_trade_no;
 // production must refuse test amount
 process.env.VERCEL_ENV='production'; r=res(); await dispatch(mk('GET',{route:'catalog'}),r); ok(r.out.payment===false,'production+stage: payment closed'); process.env.VERCEL_ENV='preview';
 // redeem before paid
 const code=require('../../api/_app-unlock').issueUnlockCode(require('../../api/payment/ecpay-v2/_lib').__unlockSecret(),tn);
 r=res(); await dispatch(mk('GET',{route:'redeem',code}),r); ok(r.out.ok===false&&r.out.error==='NOT_PAID','redeem: unpaid order refused');
 // order-result before paid
 r=res(); await result(mk('GET',{merchant_trade_no:tn,lang:'zh'}),r); ok(/正在確認付款/.test(r.out)&&!r.out.includes(code),'order-result: no code before paid');
 // forged callback (bad mac)
 const cb={MerchantID:L.STAGE_AIO.merchantID,MerchantTradeNo:tn,RtnCode:'1',RtnMsg:'paid',TradeNo:'2411290000000001',TradeAmt:'1',SimulatePaid:'0',CustomField1:'APP-SHENGMING-SHENGGUANG'};
 r=res(); await ret(mk('POST',{},new URLSearchParams({...cb,CheckMacValue:'00'}).toString(),{'content-type':'application/x-www-form-urlencoded'}),r); ok(r.code===400,'return: bad CheckMacValue rejected');
 // wrong amount
 const bad={...cb,TradeAmt:'2'}; bad.CheckMacValue=L.createCheckMacValue(bad,L.STAGE_AIO.hashKey,L.STAGE_AIO.hashIV);
 r=res(); await ret(mk('POST',{},new URLSearchParams(bad).toString(),{'content-type':'application/x-www-form-urlencoded'}),r);
 r=res(); await dispatch(mk('GET',{route:'redeem',code}),r); ok(r.out.ok===false,'return: wrong amount does not unlock');
 // simulated
 const sim={...cb,SimulatePaid:'1'}; sim.CheckMacValue=L.createCheckMacValue(sim,L.STAGE_AIO.hashKey,L.STAGE_AIO.hashIV);
 r=res(); await ret(mk('POST',{},new URLSearchParams(sim).toString(),{'content-type':'application/x-www-form-urlencoded'}),r);
 r=res(); await dispatch(mk('GET',{route:'redeem',code}),r); ok(r.out.ok===false,'return: SimulatePaid does not unlock');
 // real paid
 const good={...cb}; good.CheckMacValue=L.createCheckMacValue(good,L.STAGE_AIO.hashKey,L.STAGE_AIO.hashIV);
 r=res(); await ret(mk('POST',{},new URLSearchParams(good).toString(),{'content-type':'application/x-www-form-urlencoded'}),r); ok(r.out==='1|OK','return: paid callback 1|OK');
 r=res(); await ret(mk('POST',{},new URLSearchParams(good).toString(),{'content-type':'application/x-www-form-urlencoded'}),r); ok(r.out==='1|OK','return: replay idempotent');
 r=res(); await result(mk('GET',{merchant_trade_no:tn,lang:'zh'}),r); ok(r.out.includes(code)&&r.out.includes('?unlock=')&&/測試環境/.test(r.out),'order-result: shows unlock code + app link + stage note');
 r=res(); await dispatch(mk('GET',{route:'redeem',code:code.toLowerCase()}),r); ok(r.out.ok===true&&r.out.sku==='APP-SHENGMING-SHENGGUANG'&&r.h['access-control-allow-origin']==='*','redeem: paid code ok (case-insensitive, CORS)');
 const tampered=code.slice(0,-1)+(code.endsWith('A')?'B':'A');
 r=res(); await dispatch(mk('GET',{route:'redeem',code:tampered}),r); ok(r.out.ok===false&&r.out.error==='INVALID_CODE','redeem: tampered code refused');
 // owner price set later
 const cat=require('../../api/_app-unlock'); cat.APP_CATALOG['APP-GUANGMING-SCREEN'].amount=0; 
 process.env.ECPAY_MODE='live'; process.env.ECPAY_MERCHANT_ID='x';process.env.ECPAY_HASH_KEY='k';process.env.ECPAY_HASH_IV='i';
 r=res(); await dispatch(mk('POST',{route:'app'},'sku=APP-GUANGMING-SCREEN',{origin:'https://x.vercel.app','content-type':'application/x-www-form-urlencoded',accept:'application/json'}),r);
 ok(r.code===409&&r.out.error==='PRICE_TBD','live mode + no owner price: 409 PRICE_TBD (no order, no charge)');
 console.log(n+' PASS');
})().catch(e=>{console.error('FAIL',e);process.exit(1)});
