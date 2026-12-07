import {useEffect,useState} from 'react';
import {useLocation} from 'wouter';
import {useAuth} from '@/hooks/use-auth';
import {apiRequest,queryClient} from '@/lib/queryClient';
import {confirmCurrentPlan,confirmFreePlan} from '@/lib/planSelection';
import Pricing from '@/components/video-marketing/TermPricingPreview';

export default function SelectPlanV2(){
 const {user,isLoading}=useAuth();
 const [,navigate]=useLocation();
 const [working,setWorking]=useState(false);
 const [error,setError]=useState<string|null>(null);
 const [showBook,setShowBook]=useState(false);
 useEffect(()=>{if(!isLoading&&!user)navigate('/login');},[isLoading,user,navigate]);
 async function finish(updated?:any){
  setWorking(true);setError(null);
  try{const account=updated??await confirmCurrentPlan(apiRequest);queryClient.setQueryData(['/api/auth/me'],account);setShowBook(true);}
  finally{setWorking(false);}
 }
 if(isLoading||!user)return <div style={{padding:40,color:'#101828',background:'#ffffff',minHeight:'100vh'}} role="status">Loading your account...</div>;
 const existing=user.planConfirmed||user.role==='admin'||['starter','growth','pro','elite'].includes(user.plan);
 const bookUrl='https://calendly.com/aryan07surana/30min?'+new URLSearchParams({name:user.name||'',email:user.email||''}).toString();
 const bookModal=showBook&&<div role="dialog" aria-modal="true" aria-labelledby="book-title" data-testid="book-with-us" style={{position:'fixed',inset:0,zIndex:1000,background:'rgba(16,24,40,.55)',backdropFilter:'blur(4px)',display:'flex',alignItems:'center',justifyContent:'center',padding:20}}>
  <div style={{background:'#fff',borderRadius:24,padding:'44px 36px',maxWidth:480,width:'100%',textAlign:'center',boxShadow:'0 30px 80px rgba(16,24,40,.35)'}}>
   <div style={{fontSize:44,marginBottom:10}}>🚀</div>
   <h2 id="book-title" style={{fontSize:30,fontWeight:900,margin:'0 0 12px',color:'#101828'}}>Book with us</h2>
   <p style={{fontSize:17,lineHeight:1.5,color:'#475467',margin:'0 0 28px'}}>We help you scale your audience and scale your content.</p>
   <a href={bookUrl} target="_blank" rel="noopener noreferrer" onClick={()=>setTimeout(()=>navigate('/dashboard'),300)} style={{display:'block',background:'linear-gradient(135deg,#2e78ef,#1d5fd6)',color:'#fff',fontWeight:800,fontSize:17,padding:'16px 24px',borderRadius:14,textDecoration:'none',boxShadow:'0 10px 30px rgba(46,120,239,.35)'}}>Book a free call →</a>
   <button type="button" onClick={()=>navigate('/dashboard')} style={{marginTop:14,background:'none',border:'none',color:'#667085',fontSize:14,cursor:'pointer'}}>Maybe later, take me to my dashboard</button>
  </div>
 </div>;
 return <div className="plan-selection" style={{minHeight:'100vh',background:'#ffffff',color:'#101828',fontFamily:'Inter,Arial,sans-serif'}}>
  <header style={{maxWidth:1248,margin:'0 auto',padding:'20px 24px',display:'flex',justifyContent:'space-between',gap:16,flexWrap:'wrap',alignItems:'center',borderBottom:'1px solid #e3e9f3'}}>
   <a href="/oravini" style={{color:'#2e78ef',textDecoration:'none',fontSize:13}}>← Back to Oravini</a>
   <span style={{fontSize:11,letterSpacing:'.12em',color:'#667085'}}>CHOOSE YOUR PLAN</span>
  </header>
  <div style={{maxWidth:950,margin:'28px auto 0',padding:'0 24px',textAlign:'center',fontSize:13,lineHeight:1.8,color:'#5b6575'}}>
   {user.surveyCompleted&&<p>Your answers are saved.</p>}
   <p>Choose the AI credits and hosting allowance that fit your work. Prices and prepaid terms are the same as on the main pricing page.</p>
   {existing&&<button type="button" disabled={working} onClick={()=>{void finish().catch(()=>setError('We could not open your dashboard. Please try again.'));}} style={{marginTop:12,padding:'12px 18px',borderRadius:10,border:'1px solid #bcd3f7',background:'#eff5fd',color:'#2e78ef',cursor:working?'wait':'pointer'}}> {working?'Opening dashboard...':'Continue with my current plan →'}</button>}
   {error&&<p role="alert">{error}</p>}
  </div>
  <Pricing onSelectFree={async()=>{const updated=await confirmFreePlan(apiRequest);await finish(updated);}} onPaymentVerified={async()=>{await finish();}}/>
 {bookModal}
 </div>;
}
