"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import { isSupabaseConfigured, supabase } from "@/lib/supabase";

type Role = "applicant" | "osa" | "department" | "sasp";
type Profile = { id: string; role: Role; first_name?: string; last_name?: string; student_id?: string; course?: string; year_level?: string; department_name?: string; email?: string };
type Application = { id: string; applicant_id: string; status: string; created_at: string; personal_data: any; notes?: string; };
type Requisition = { id: string; department_id: string; title: string; description: string; skills: string; slots: number; status: string; created_at: string; };

const roleNames: Record<Role,string> = { applicant:"Applicant", osa:"Office of Student Affairs", department:"Department", sasp:"SASP Committee" };
const stages = ["Submitted","OSA Review","Forwarded to SASP","SASP Approved","GTC Testing","Final Interview","For Placement","Placed"];
const label = (s:string) => s.replaceAll("_"," ").replace(/\b\w/g, c=>c.toUpperCase());

export default function Home() {
  const [mode,setMode] = useState<"login"|"register">("login");
  const [session,setSession] = useState<any>(null);
  const [profile,setProfile] = useState<Profile|null>(null);
  const [busy,setBusy] = useState(false);
  const [message,setMessage] = useState("");
  const [section,setSection] = useState("overview");
  const [applications,setApplications] = useState<Application[]>([]);
  const [requisitions,setRequisitions] = useState<Requisition[]>([]);
  const [staff,setStaff] = useState<Profile[]>([]);
  const [email,setEmail] = useState("");
  const [password,setPassword] = useState("");
  const [remember,setRemember] = useState(true);
  const [reg,setReg] = useState({first_name:"",last_name:"",student_id:"",contact_number:"",course:"",year_level:"",email:"",password:"",confirm:""});
  const [appForm,setAppForm] = useState({position:"General Student Assistant",course:"",year_level:"",message:""});
  const [reqForm,setReqForm] = useState({title:"",description:"",skills:"",slots:"1"});
  const [reviewNote,setReviewNote] = useState("");
  const [applicationFiles,setApplicationFiles] = useState<FileList|null>(null);
  const [selectedApp,setSelectedApp] = useState<Application|null>(null);

  useEffect(() => {
    if (!supabase) return;
    supabase.auth.getSession().then(({data}) => setSession(data.session));
    const {data:{subscription}} = supabase.auth.onAuthStateChange((_event,s) => setSession(s));
    return () => subscription.unsubscribe();
  },[]);

  useEffect(() => {
    if (session?.user) loadProfile(session.user.id);
    else { setProfile(null); setApplications([]); setRequisitions([]); }
  },[session]);

  async function loadProfile(id:string) {
    if (!supabase) return;
    const {data,error} = await supabase.from("profiles").select("*").eq("id",id).single();
    if (error) { setMessage("Your account profile is not ready. Ask OSA to check your account role."); return; }
    setProfile(data as Profile);
  }

  async function refreshData() {
    if (!supabase || !profile) return;
    if (profile.role === "applicant") {
      const {data} = await supabase.from("applications").select("*").order("created_at",{ascending:false});
      setApplications((data||[]) as Application[]);
      const {data:positions} = await supabase.from("requisitions").select("*").eq("status","approved").order("created_at",{ascending:false});
      setRequisitions((positions||[]) as Requisition[]);
    } else {
      const {data:apps} = await supabase.from("applications").select("*").order("created_at",{ascending:false});
      const {data:reqs} = await supabase.from("requisitions").select("*").order("created_at",{ascending:false});
      setApplications((apps||[]) as Application[]);
      setRequisitions((reqs||[]) as Requisition[]);
    }
  }

  useEffect(() => { if(profile) refreshData(); },[profile]);

  async function signIn(e:FormEvent) {
    e.preventDefault(); if(!supabase) return;
    setBusy(true); setMessage("");
    const {error} = await supabase.auth.signInWithPassword({email,password});
    setBusy(false); setMessage(error?.message || "");
  }

  async function register(e:FormEvent) {
    e.preventDefault();
    if(!supabase) return;
    if(reg.password !== reg.confirm) { setMessage("Passwords do not match."); return; }
    const normalizedEmail = reg.email.trim().toLowerCase();
    if(!normalizedEmail.endsWith("@gbox.ncf.edu.ph") && !normalizedEmail.endsWith("@ncf.edu.ph")) { setMessage("Please use your NCF school email address ending in @gbox.ncf.edu.ph."); return; }
    setBusy(true); setMessage("");
    const {data,error} = await supabase.auth.signUp({
      email:normalizedEmail,password:reg.password,
      options:{ data:{ role:"applicant", first_name:reg.first_name, last_name:reg.last_name, student_id:reg.student_id, contact_number:reg.contact_number, course:reg.course, year_level:reg.year_level } }
    });
    setBusy(false);
    if(error) setMessage(error.message);
    else setMessage(data.session ? "Account created. You can now continue." : "Registration received. Check your NCF email for the verification link.");
  }

  async function signOut() { if(supabase) await supabase.auth.signOut(); setSection("overview"); }

  async function submitApplication(e:FormEvent) {
    e.preventDefault(); if(!supabase || !profile) return;
    setBusy(true); setMessage("");
    const {data:created,error} = await supabase.from("applications").insert({
      applicant_id:profile.id, status:"submitted",
      personal_data:{position:appForm.position,course:appForm.course || profile.course,year_level:appForm.year_level || profile.year_level,message:appForm.message}
    }).select("id").single();
    if(error) { setBusy(false); setMessage(error.message); return; }
    const uploaded:string[] = [];
    if(applicationFiles && applicationFiles.length) {
      for (const file of Array.from(applicationFiles)) {
        const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g,"_");
        const path = `${profile.id}/${created.id}/${Date.now()}-${safeName}`;
        const {error:uploadError} = await supabase.storage.from("application-documents").upload(path,file,{upsert:false});
        if(uploadError) { setBusy(false); setMessage(`Application submitted, but a document upload failed: ${uploadError.message}`); return; }
        uploaded.push(path);
      }
      const {error:updateError} = await supabase.from("applications").update({
        personal_data:{position:appForm.position,course:appForm.course || profile.course,year_level:appForm.year_level || profile.year_level,message:appForm.message,documents:uploaded}
      }).eq("id",created.id);
      if(updateError) { setBusy(false); setMessage(`Application submitted, but document references could not be saved: ${updateError.message}`); return; }
    }
    setBusy(false);
    setMessage("Application submitted successfully.");
    setApplicationFiles(null);
    if(!error) { setSection("applications"); refreshData(); }
  }

  async function submitRequisition(e:FormEvent) {
    e.preventDefault(); if(!supabase || !profile) return;
    setBusy(true); setMessage("");
    const {error} = await supabase.from("requisitions").insert({
      department_id:profile.id,title:reqForm.title,description:reqForm.description,skills:reqForm.skills,slots:Number(reqForm.slots),status:"submitted"
    });
    setBusy(false); setMessage(error?.message || "Requisition submitted to OSA.");
    if(!error) { setReqForm({title:"",description:"",skills:"",slots:"1"}); setSection("requisitions"); refreshData(); }
  }

  async function updateApplication(app:Application,status:string) {
    if(!supabase) return;
    const {error} = await supabase.from("applications").update({status,notes:reviewNote || app.notes,updated_at:new Date().toISOString()}).eq("id",app.id);
    setMessage(error?.message || `Application updated: ${label(status)}.`);
    setSelectedApp(null); setReviewNote(""); refreshData();
  }

  async function updateRequisition(req:Requisition,status:string) {
    if(!supabase) return;
    const {error} = await supabase.from("requisitions").update({status,updated_at:new Date().toISOString()}).eq("id",req.id);
    setMessage(error?.message || `Requisition updated: ${label(status)}.`); refreshData();
  }

  const nav = useMemo(() => {
    if(profile?.role==="applicant") return [["overview","Overview"],["positions","Available positions"],["apply","Submit application"],["applications","My applications"],["profile","My profile"]];
    if(profile?.role==="department") return [["overview","Overview"],["new-requisition","New requisition"],["requisitions","My requisitions"],["assignments","Assigned assistants"],["profile","Department profile"]];
    if(profile?.role==="osa") return [["overview","Overview"],["applications","Student applications"],["requisitions","Department requisitions"],["records","Applicant records"],["placements","Placements"]];
    return [["overview","Overview"],["applications","Applicant evaluation"],["requisitions","Requisition review"]];
  },[profile]);

  if(!isSupabaseConfigured) return <SetupScreen/>;

  if(!session) return <main className="auth-shell">
    <section className="brand-panel"><div className="brand-lockup"><div className="seal">NCF</div><b>AssistFlow</b></div><div className="brand-copy"><h1>AssistFlow</h1><div className="gold-line"/><h2>Student Assistant Application and Placement System</h2><p>Naga College Foundation, Inc.</p></div></section>
    <section className="auth-panel">
      {mode==="login" ? <form className="auth-form" onSubmit={signIn}>
        <h2>Welcome back</h2><p className="muted">Log in with your NCF school email.</p>
        <label>School email *</label><input type="email" required placeholder="yourname@gbox.ncf.edu.ph" value={email} onChange={e=>setEmail(e.target.value)}/>
        <label>Password *</label><input type="password" required placeholder="Enter your password" value={password} onChange={e=>setPassword(e.target.value)}/>
        <div className="form-row between"><label className="check"><input type="checkbox" checked={remember} onChange={e=>setRemember(e.target.checked)}/> Remember me</label><button type="button" className="text-button" onClick={()=>setMessage("Contact OSA to request a password reset, or use the Supabase password recovery email flow.")}>Forgot password?</button></div>
        <button className="primary full" disabled={busy}>{busy?"Logging in...":"Log In"}</button>
        <p className="small">Don't have an account? <button type="button" className="text-button strong" onClick={()=>{setMode("register");setMessage("");}}>Create an account</button></p>
        {message && <p className="notice">{message}</p>}
      </form> : <form className="register-form" onSubmit={register}>
        <div className="mini-brand"><div className="seal small-seal">NCF</div><b>AssistFlow</b></div>
        <h2>Create your student account</h2><p className="muted">Register once, then fill out your application form. Students do not choose a department or position.</p>
        <div className="two-col">
          <div><label>First name *</label><input required value={reg.first_name} onChange={e=>setReg({...reg,first_name:e.target.value})}/></div>
          <div><label>Last name *</label><input required value={reg.last_name} onChange={e=>setReg({...reg,last_name:e.target.value})}/></div>
          <div><label>Student ID *</label><input required value={reg.student_id} onChange={e=>setReg({...reg,student_id:e.target.value})}/></div>
          <div><label>Contact number *</label><input required value={reg.contact_number} onChange={e=>setReg({...reg,contact_number:e.target.value})}/></div>
          <div><label>Course / Program *</label><select required value={reg.course} onChange={e=>setReg({...reg,course:e.target.value})}><option value="">Select course</option>{["BS Information Technology","BS Computer Science","BS Business Administration","BS Accountancy","Bachelor of Elementary Education","Bachelor of Secondary Education","Other"].map(x=><option key={x}>{x}</option>)}</select></div>
          <div><label>Year level *</label><select required value={reg.year_level} onChange={e=>setReg({...reg,year_level:e.target.value})}><option value="">Select year</option>{["1st Year","2nd Year","3rd Year","4th Year","5th Year"].map(x=><option key={x}>{x}</option>)}</select></div>
          <div className="span-2"><label>School email *</label><input type="email" required placeholder="yourname@gbox.ncf.edu.ph" value={reg.email} onChange={e=>setReg({...reg,email:e.target.value})}/></div>
          <div><label>Password *</label><input type="password" minLength={8} required value={reg.password} onChange={e=>setReg({...reg,password:e.target.value})}/></div>
          <div><label>Confirm password *</label><input type="password" minLength={8} required value={reg.confirm} onChange={e=>setReg({...reg,confirm:e.target.value})}/></div>
        </div>
        <label className="check terms"><input type="checkbox" required/> I agree to the Terms of Use and the Data Privacy Notice of Naga College Foundation, Inc.</label>
        <div className="info">ⓘ A verification email will be sent to your school email. Department, SASP and OSA accounts are created by OSA.</div>
        <button className="primary full" disabled={busy}>{busy?"Creating account...":"Create Account"}</button>
        <p className="small">Already have an account? <button type="button" className="text-button strong" onClick={()=>{setMode("login");setMessage("");}}>Log in</button></p>
        {message && <p className="notice">{message}</p>}
      </form>}
    </section>
  </main>;

  if(!profile) return <div className="loading-screen"><div className="spinner"/><p>Loading your AssistFlow account...</p>{message&&<p>{message}</p>}</div>;

  return <div className="app-layout">
    <aside className="sidebar">
      <div className="side-brand"><div className="seal small-seal">NCF</div><div><b>AssistFlow</b><small>NCF Student Assistant System</small></div></div>
      <div className="side-caption">{roleNames[profile.role]} WORKSPACE</div>
      <nav>{nav.map(([key,name])=><button key={key} className={section===key?"active":""} onClick={()=>setSection(key)}><span>{iconFor(key)}</span>{name}</button>)}</nav>
      <div className="side-bottom"><div className="user-chip"><div className="avatar">{(profile.first_name||"U")[0]}</div><div><b>{profile.first_name||profile.department_name||"User"} {profile.last_name||""}</b><small>{roleNames[profile.role]}</small></div></div><button className="logout" onClick={signOut}>↪ Sign out</button></div>
    </aside>
    <main className="workspace">
      <header className="topbar"><div><span className="eyebrow">NAGA COLLEGE FOUNDATION, INC.</span><h1>{nav.find(x=>x[0]===section)?.[1]||"Overview"}</h1></div><div className="top-actions"><span className="status-pill">● Connected account</span><button className="icon-button" onClick={refreshData}>↻</button></div></header>
      {message&&<div className="notice inline-notice">{message}<button onClick={()=>setMessage("")}>×</button></div>}
      {section==="overview"&&<Overview profile={profile} applications={applications} requisitions={requisitions} setSection={setSection}/>}
      {section==="profile"&&<ProfileCard profile={profile}/>}
      {section==="positions"&&<Positions requisitions={requisitions} setSection={setSection}/>}
      {section==="apply"&&<form className="panel form-panel" onSubmit={submitApplication}><h2>Student Assistant Application</h2><p className="muted">Complete your application details. OSA will review your submission.</p><label>Position / application type</label><input value={appForm.position} onChange={e=>setAppForm({...appForm,position:e.target.value})} required/><label>Course / Program</label><input value={appForm.course} onChange={e=>setAppForm({...appForm,course:e.target.value})} placeholder={profile.course||"Your course"}/><label>Year level</label><input value={appForm.year_level} onChange={e=>setAppForm({...appForm,year_level:e.target.value})} placeholder={profile.year_level||"Year level"}/><label>Additional information</label><textarea rows={4} value={appForm.message} onChange={e=>setAppForm({...appForm,message:e.target.value})}/><label>Required documents (PDF, JPG, PNG)</label><input type="file" accept=".pdf,.jpg,.jpeg,.png" multiple onChange={e=>setApplicationFiles(e.target.files)}/><p className="footnote">Upload only the documents requested by OSA. Maximum file size depends on your Supabase Storage settings.</p><button className="primary">Submit application</button></form>}
      {section==="applications"&&<DataTable title="Student applications" rows={applications} type="applications" onSelect={setSelectedApp}/>}
      {section==="new-requisition"&&<form className="panel form-panel" onSubmit={submitRequisition}><h2>Student Assistant Requisition</h2><p className="muted">Submit your department's manpower request to OSA.</p><label>Position title *</label><input required value={reqForm.title} onChange={e=>setReqForm({...reqForm,title:e.target.value})}/><label>Job description and responsibilities *</label><textarea required rows={4} value={reqForm.description} onChange={e=>setReqForm({...reqForm,description:e.target.value})}/><label>Required skills and qualifications *</label><textarea required rows={3} value={reqForm.skills} onChange={e=>setReqForm({...reqForm,skills:e.target.value})}/><label>Number of assistants / slots *</label><input type="number" min="1" max="50" required value={reqForm.slots} onChange={e=>setReqForm({...reqForm,slots:e.target.value})}/><button className="primary">Submit requisition</button></form>}
      {section==="requisitions"&&<DataTable title="Department requisitions" rows={requisitions} type="requisitions" onStatus={updateRequisition} role={profile.role}/>}
      {section==="records"&&<DataTable title="Applicant records" rows={applications} type="applications" onSelect={setSelectedApp}/>}
      {section==="placements"&&<DataTable title="Placement-ready applicants" rows={applications.filter(a=>["for_placement","placed"].includes(a.status))} type="applications" onSelect={setSelectedApp}/>}
      {section==="assignments"&&<DataTable title="Assigned assistants" rows={applications.filter(a=>a.status==="placed")} type="applications"/>}
      {selectedApp&&<div className="modal-backdrop" onClick={()=>setSelectedApp(null)}><div className="modal" onClick={e=>e.stopPropagation()}><button className="modal-close" onClick={()=>setSelectedApp(null)}>×</button><h2>Application review</h2><p className="muted">Application ID: {selectedApp.id}</p><p><b>Current status:</b> {label(selectedApp.status)}</p><pre>{JSON.stringify(selectedApp.personal_data,null,2)}</pre><label>Review note</label><textarea rows={3} value={reviewNote} onChange={e=>setReviewNote(e.target.value)}/><div className="button-row">{(profile.role==="osa"?["osa_review","forwarded_to_sasp","gtc_testing","final_interview","for_placement","placed","returned"]:profile.role==="sasp"?["sasp_approved","sasp_rejected","gtc_endorsed"]:[]).map(s=><button className="secondary" key={s} onClick={()=>updateApplication(selectedApp,s)}>{label(s)}</button>)}</div></div></div>}
      {section==="requisitions"&&profile.role!=="applicant"&&<p className="footnote">Workflow: Department submits → OSA reviews and forwards → SASP approves or rejects → OSA manages placement and slot fulfillment.</p>}
    </main>
  </div>;
}

function iconFor(k:string){return ({overview:"⌂",positions:"▦",apply:"＋",applications:"▤",profile:"◉","new-requisition":"＋",requisitions:"▤",assignments:"♙",records:"▣",placements:"✓"} as any)[k]||"•";}

function Overview({profile,applications,requisitions,setSection}:any){
  const isApplicant=profile.role==="applicant";
  const cards=isApplicant?[["My applications",applications.length,"▤"],["Available positions",requisitions.length,"▦"],["Latest status",applications[0]?label(applications[0].status):"No submission","◷"]]:[["Student applications",applications.length,"▤"],["Department requests",requisitions.length,"▦"],["Pending review",applications.filter((x:any)=>["submitted","osa_review","forwarded_to_sasp"].includes(x.status)).length,"◷"]];
  return <><div className="welcome"><div><span className="eyebrow">ASSISTFLOW WORKSPACE</span><h2>Welcome, {profile.first_name||profile.department_name||roleNames[profile.role]}!</h2><p>Manage your student assistant application and placement activities.</p></div><div className="welcome-mark">NCF</div></div><div className="stats">{cards.map(([t,v,i]:any)=><div className="stat-card" key={t}><span>{i}</span><small>{t}</small><strong>{v}</strong></div>)}</div><div className="content-grid"><div className="panel"><div className="panel-heading"><div><h3>Recent activity</h3><p className="muted">Latest records in your workspace</p></div><button className="text-button" onClick={()=>setSection(isApplicant?"applications":"applications")}>View all →</button></div>{applications.length?applications.slice(0,4).map((a:any)=><div className="activity" key={a.id}><div className="activity-dot"/><div><b>Student application</b><small>{new Date(a.created_at).toLocaleDateString()} · {label(a.status)}</small></div><span className="tag">{label(a.status)}</span></div>):<Empty text="No student applications to display yet."/>}</div><div className="panel quick-panel"><h3>Quick actions</h3>{(isApplicant?[["apply","Submit application"],["positions","View available positions"],["applications","Track application"]]:profile.role==="department"?[["new-requisition","Create requisition"],["requisitions","Track requisitions"]]:[["applications","Review applications"],["requisitions","Review requisitions"],["placements","View placements"]]).map(([k,t]:any)=><button className="quick-link" key={k} onClick={()=>setSection(k)}>{t}<span>→</span></button>)}</div></div></>;
}
function Empty({text}:any){return <div className="empty"><span>▤</span><p>{text}</p></div>}
function Positions({requisitions,setSection}:any){return <div className="panel"><h2>Available Student Assistant Opportunities</h2><p className="muted">Approved requisitions with open slots.</p>{requisitions.length?requisitions.map((r:any)=><div className="position" key={r.id}><div><h3>{r.title}</h3><p>{r.description}</p><small>Skills: {r.skills} · Slots: {r.slots}</small></div><button className="primary" onClick={()=>setSection("apply")}>Apply</button></div>):<Empty text="There are no approved positions available right now."/>}</div>}
function DataTable({title,rows,type,onSelect,onStatus,role}:any){return <div className="panel"><div className="panel-heading"><div><h2>{title}</h2><p className="muted">Shared AssistFlow records</p></div><span className="count">{rows.length} records</span></div>{rows.length?<div className="table-wrap"><table><thead><tr><th>{type==="applications"?"Applicant / Application":"Position / Request"}</th><th>Date submitted</th><th>Status</th><th>Action</th></tr></thead><tbody>{rows.map((r:any)=><tr key={r.id}><td><b>{type==="applications"?(r.personal_data?.position||"Student application"):r.title}</b><small className="cell-sub">{type==="applications"?(r.personal_data?.course||"Applicant record"):r.description}</small></td><td>{new Date(r.created_at).toLocaleDateString()}</td><td><span className="tag">{label(r.status)}</span></td><td>{type==="applications"?<button className="text-button" onClick={()=>onSelect?.(r)}>Review →</button>:role==="osa"?<div className="inline-actions"><button className="text-button" onClick={()=>onStatus(r,"forwarded_to_sasp")}>Forward</button><button className="text-button" onClick={()=>onStatus(r,"returned")}>Return</button></div>:role==="sasp"?<div className="inline-actions"><button className="text-button" onClick={()=>onStatus(r,"approved")}>Approve</button><button className="text-button" onClick={()=>onStatus(r,"rejected")}>Reject</button></div>:<span>—</span>}</td></tr>)}</tbody></table></div>:<Empty text="No records are available yet."/>}</div>}
function ProfileCard({profile}:any){return <div className="panel profile-panel"><h2>Account profile</h2><div className="profile-grid">{Object.entries(profile).filter(([k])=>!["id"].includes(k)).map(([k,v])=><div key={k}><small>{label(k)}</small><b>{String(v||"—")}</b></div>)}</div></div>}
function SetupScreen(){return <main className="setup"><div className="seal">NCF</div><h1>AssistFlow setup required</h1><p>Connect this application to your Supabase project before using login and the stakeholder portals.</p><ol><li>Create a Supabase project.</li><li>Run <b>supabase/schema.sql</b> in the SQL Editor.</li><li>Add your Supabase Project URL and anon key to Vercel Environment Variables.</li><li>Redeploy the project.</li></ol><p className="muted">See README.md for the complete setup guide.</p></main>}
