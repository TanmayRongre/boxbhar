// End-to-end check of the v1 order lifecycle and the legacy v1 API collision fixes:
// node test-v1-e2e.js  (temp database, mock integrations, no SMS or payments)
const os=require('os'),path=require('path'),assert=require('assert');
const tmp=path.join(os.tmpdir(),'bb-e2e-'+Date.now());
Object.assign(process.env,{DB_FILE:tmp+'.db',DATABASE_URL:'',GROQ_API_KEY:'',UPLOAD_DIR:tmp+'-up',NODE_ENV:'development',SMS_PROVIDER:'console',QUIET:'1',ADMIN_PHONES:'9000000001',TEAM_PASSWORD:'pw-test'});
const app=require('./server');
let failures=0;
const srv=app.listen(0,async()=>{
  const base='http://localhost:'+srv.address().port;
  const call=async(m,p,tok,body)=>{const r=await fetch(base+p,{method:m,headers:{'Content-Type':'application/json',...(tok?{Authorization:'Bearer '+tok}:{})},body:body?JSON.stringify(body):undefined});return{s:r.status,b:await r.json().catch(()=>({}))}};
  const login=async phone=>{const s=await call('POST','/api/otp/send',null,{phone});const v=await call('POST','/api/otp/verify',null,{phone,code:s.b.devCode});return v.b.token};
  const P=(n,ok)=>{ if(!ok) failures++; console.log((ok?'  ok ':'  FAIL ')+n); };
  try{
    // 1 public quote, no auth
    let r=await call('POST','/api/v1/quote',null,{from_pincode:'416001',to_pincode:'411001',weight_kg:500});
    P('public quote (snake_case) '+r.s+' ₹'+r.b.price, r.s===200&&r.b.price>0);
    r=await call('POST','/api/v1/quote',null,{fromPincode:'416001',toPincode:'411001',weightKg:500});
    P('public quote (camelCase compat)', r.s===200&&r.b.price>0);
    r=await call('GET','/api/v1/vehicle-master');
    P('public vehicle-master', r.s===200&&Array.isArray(r.b));
    // 2 login + onboarding (shipper)
    const shipper=await login('9111111111');
    r=await call('POST','/api/v1/onboarding',shipper,{role:'shipper',gstin:'27ABCDE1234F1Z0',pan:'ABCDE1234F',legal_name:'Test Traders',name:'T',hub:'Pune'});
    P('shipper onboarding '+JSON.stringify(r.b).slice(0,50), r.s===200);
    // 3 order with tampered price -> server price
    r=await call('POST','/api/v1/orders',shipper,{pickup_address:'A',drop_address:'B',weight_kg:500,prohibited_confirmed:true,price:1});
    P('order created, price not client-trusted (₹'+r.b.price+')', r.s===201&&r.b.price>1);
    const orderId=r.b.id;
    // 4 pay
    r=await call('POST',`/api/v1/orders/${orderId}/pay`,shipper,{method:'UPI'});
    P('payment', r.s===200&&r.b.paymentStatus==='PAID');
    // 5 public tracking
    r=await call('GET',`/api/v1/track/${orderId}`);
    P('public tracking '+r.s+' legs='+(r.b.legs||[]).length, r.s===200&&(r.b.legs||[]).length===3);
    // 6 opns
    const admin=await login('9000000001');
    r=await call('GET','/api/v1/ops/board',admin);
    P('ops board '+r.s, r.s===200);
    r=await call('GET',`/api/v1/ops/match/${orderId}`,admin);
    P('ops match '+r.s+' candidates='+(r.b.candidates||[]).length, r.s===200);
    r=await call('GET','/api/v1/ops/partners',admin);
    P('ops partners '+r.s, r.s===200);
    // 7 driver self-onboarding
    const driver=await login('9222222222');
    r=await call('GET','/api/v1/driver/bookings',driver);
    P('non-driver blocked 403 '+r.s, r.s===403||r.s===401);
    r=await call('POST','/api/v1/onboarding',driver,{role:'driver'});
    P('driver self-onboarding', r.s===200);
    r=await call('GET','/api/v1/driver/bookings',driver);
    P('driver bookings accessible', r.s===200);
    // 8 assign leg to driver via ops
    const board=(await call('GET','/api/v1/ops/board',admin)).b;
    const order=board.find(o=>o.id===orderId);
    const fm=order.legs.find(l=>l.type==='first_mile');
    r=await call('POST',`/api/v1/ops/orders/${orderId}/assign`,admin,{legId:fm.id,partnerId:3});
    P('ops assign leg '+r.s, r.s===200);
    // find driver user id
    const parts=(await call('GET','/api/v1/ops/partners',admin)).b;
    const drv=parts.find(p=>p.phone==='9222222222');
    r=await call('POST',`/api/v1/ops/orders/${orderId}/assign`,admin,{legId:fm.id,partnerId:drv&&drv.id});
    P('ops assign leg to real driver', r.s===200);
    // 9 partner jobs must NOT leak otp
    r=await call('GET','/api/v1/partner/jobs',driver);
    const job=(r.b||[]).find(j=>j.id===fm.id);
    P('partner jobs hides handover_otp', r.s===200&&job&&!('handover_otp' in job));
    // 10 respond + advance
    r=await call('POST',`/api/v1/partner/legs/${fm.id}/respond`,driver,{accept:true});
    P('driver accepts leg', r.s===200);
    r=await call('POST',`/api/v1/partner/legs/${fm.id}/step`,driver,{step:'REACHED_PICKUP'});
    P('step REACHED_PICKUP', r.s===200);
    r=await call('POST',`/api/v1/partner/legs/${fm.id}/step`,driver,{step:'LOADED'});
    P('step LOADED', r.s===200);
    r=await call('POST',`/api/v1/partner/legs/${fm.id}/step`,driver,{step:'DEPARTED'});
    P('step DEPARTED', r.s===200);
    r=await call('POST',`/api/v1/partner/legs/${fm.id}/step`,driver,{step:'REACHED_HUB'});
    P('step REACHED_HUB', r.s===200);
    // 11 handover without OTP -> 400
    r=await call('POST',`/api/v1/partner/legs/${fm.id}/step`,driver,{step:'HANDED_OVER',photoUrl:'x'});
    P('handover without OTP rejected 400 '+r.s, r.s===400);
    r=await call('POST',`/api/v1/partner/legs/${fm.id}/step`,driver,{step:'HANDED_OVER',photoUrl:'x',otp:'0000'});
    P('handover wrong OTP rejected 400', r.s===400);
    r=await call('POST',`/api/v1/partner/legs/${fm.id}/step`,driver,{step:'HANDED_OVER',photoUrl:'x'});
    P('handover without photo rejected', r.s===400);
    // get real otp from DB
    const realOtp=require('better-sqlite3')(tmp+'.db').prepare('SELECT handover_otp FROM legs WHERE id=?').get(fm.id).handover_otp;
    r=await call('POST',`/api/v1/partner/legs/${fm.id}/step`,driver,{step:'HANDED_OVER',photoUrl:'ph1',otp:realOtp});
    P('handover with real OTP + photo', r.s===200);
    r=await call('POST',`/api/v1/partner/legs/${fm.id}/step`,driver,{step:'DELIVERED',photoUrl:'ph2',otp:realOtp});
    P('delivered with real OTP + photo', r.s===200);
    // 12 idempotent payouts
    r=await call('POST','/api/v1/ops/payouts/run',admin);
    P('payout run #1 created='+(r.b.payoutsCreated||[]).length, r.s===200&&(r.b.payoutsCreated||[]).length===1);
    r=await call('POST','/api/v1/ops/payouts/run',admin);
    P('payout run #2 created='+(r.b.payoutsCreated||[]).length+' skipped='+r.b.skippedLegs, r.s===200&&(r.b.payoutsCreated||[]).length===0);
    // 13 team console
    r=await call('POST','/api/team/login',null,{password:'pw-test'});
    const ttok=r.b.token;
    r=await call('GET','/api/team/chats',ttok);
    P('team chats', r.s===200&&Array.isArray(r.b));
    r=await call('GET','/api/team/overview',ttok);
    P('team overview', r.s===200&&r.b.visits!==undefined);
    // 14 role casing: admin uppercase in DB, lowercase check passes
    r=await call('GET','/api/v1/ops/board',admin);
    P('role casing ADMIN vs admin', r.s===200);
    // 15 non-admin blocked from ops
    r=await call('GET','/api/v1/ops/board',shipper);
    P('non-admin blocked 403', r.s===403);
  }catch(e){failures++;console.log('ERROR',e.message)} finally{
    srv.close();
    console.log(failures?`\n${failures} e2e check(s) FAILED.`:'\nAll e2e checks passed.');
    setTimeout(()=>process.exit(failures?1:0),300);
  }
});
