import Chart from 'chart.js/auto';
import * as cloud from './cloud.js';
import { askClaude, aiErrorMessage, getAIKey, setAIKey, hasAIKey, NoKeyError, AI_MODEL } from './ai.js';
import { isNative, exportFile, shareText } from './native.js';

// Escape user/AI text before it goes into innerHTML templates.
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const safeEmoji=s=>esc([...String(s||'')].slice(0,2).join(''));

// ══════════════════════════════════════════════
// AUTH  (Firebase email/password, or local-only offline mode)
// ══════════════════════════════════════════════
const MODE_KEY='astro_mode'; // 'local' when the user chose offline mode
let SESSION=null;            // {uid,name,email,local:boolean}
let unwatchState=null;
function switchAuth(t){
  document.querySelectorAll('.atab').forEach(x=>x.classList.remove('on'));
  document.querySelectorAll('.aform').forEach(x=>x.classList.remove('on'));
  if(t==='login'){document.querySelectorAll('.atab')[0].classList.add('on');document.getElementById('af-login').classList.add('on')}
  else{document.querySelectorAll('.atab')[1].classList.add('on');document.getElementById('af-reg').classList.add('on')}
}
function busy(btnSel,on,label){const b=document.querySelector(btnSel);if(!b)return;b.disabled=on;if(label)b.textContent=label}
async function doLogin(){
  const u=document.getElementById('l-u').value.trim(),p=document.getElementById('l-p').value;
  const err=document.getElementById('l-err');err.textContent='';
  if(!u||!p){err.textContent='Please fill in all fields';return}
  busy('#af-login .abtn',true,'Launching...');
  try{await cloud.login(u,p)}catch(e){err.textContent=cloud.authMessage(e);busy('#af-login .abtn',false,'Launch into Astro')}
}
async function doReg(){
  const name=document.getElementById('r-n').value.trim(),email=document.getElementById('r-e').value.trim(),pass=document.getElementById('r-p').value;
  const err=document.getElementById('r-err');err.textContent='';
  if(!name||!email||!pass){err.textContent='Please fill in all fields';return}
  if(pass.length<10){err.textContent='Password must be at least 10 characters';return}
  busy('#af-reg .abtn',true,'Creating...');
  try{pendingName=name;await cloud.register(name,email,pass)}catch(e){pendingName=null;err.textContent=cloud.authMessage(e);busy('#af-reg .abtn',false,'Create Account')}
}
let pendingName=null;
async function forgotPw(){
  const u=document.getElementById('l-u').value.trim();const err=document.getElementById('l-err');
  if(!u){err.textContent='Type your email above first';return}
  try{await cloud.resetPassword(u);err.style.color='var(--acc)';err.textContent='Reset link sent. Check your inbox.'}catch(e){err.style.color='';err.textContent=cloud.authMessage(e)}
}
function demoLogin(){
  try{localStorage.setItem(MODE_KEY,'local')}catch{}
  startApp({uid:'local',name:'Explorer',email:'',local:true});
}
async function logout(){
  if(!confirm(SESSION?.local?'Leave offline mode? Your offline data stays on this device.':'Sign out of Astro?'))return;
  try{localStorage.removeItem(MODE_KEY)}catch{}
  if(SESSION&&!SESSION.local){try{save();await cloud.flush()}catch{}try{await cloud.logout()}catch{}}
  location.reload();
}
async function startApp(user){
  SESSION=user;CU=user.uid;
  document.getElementById('auth').style.display='none';
  document.getElementById('boot').style.display='flex';
  await loadData();
  document.getElementById('boot').style.display='none';
  document.getElementById('app').style.display='flex';
  document.getElementById('sb-name').textContent=user.name;
  document.getElementById('sb-av').textContent=(user.name||'?').slice(0,2).toUpperCase();
  initApp();
  if(!user.local)startSync();
}
// Cloud sync: pull remote on start (done in loadData), push on every save,
// and live-apply newer states written by other devices.
function setSyncStatus(s){
  const el=document.getElementById('sync-pill');if(!el)return;
  const map={synced:['☁ Synced','ok'],syncing:['⟳ Syncing','busy'],offline:['⚡ Offline','off'],error:['⚠ Sync error','err'],local:['📱 This device only','off']};
  const [t,c]=map[s]||map.synced;el.textContent=t;el.className='sync-pill '+c;
}
function startSync(){
  if(unwatchState)unwatchState();
  unwatchState=cloud.watchState(CU,(data,updatedAt)=>{
    if(updatedAt<=(D._updatedAt||0))return;
    D=normalize(data);D._updatedAt=updatedAt;saveLocal();
    applySettings();updateXPBar();updateBadges();
    const busyUI=document.querySelector('.modal-ov.open')||document.getElementById('note-editor').classList.contains('open');
    if(!busyUI)nav(CView);
  },setSyncStatus);
}

// ══════════════════════════════════════════════
// DATA
// ══════════════════════════════════════════════
let CU='';
const COLS=['teal','gold','pur','coral'];
// Local calendar date (YYYY-MM-DD). toISOString() would give the UTC date,
// which is the wrong day for most of the evening/morning outside UTC.
function ymd(d){return`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`}
const TD=new Date(),TDS=ymd(TD);
function aD(n){const d=new Date();d.setDate(d.getDate()+n);return ymd(d)}
function sD(n){const d=new Date();d.setDate(d.getDate()-n);return ymd(d)}
function DK(){return`astro_data_${CU}`}
const clone=o=>JSON.parse(JSON.stringify(o));
const NC_COLORS={teal:'#10D4A8',gold:'#F5C84A',pur:'#8B7CF6',coral:'#FF7B6E',blue:'#4E9EF5',gray:'#3E4F6A'};
const DEF={
  tasks:[
    {id:1,title:"Finish Q2 report presentation",priority:"high",due:TDS,done:false,tag:"work",stage:"inprog"},
    {id:2,title:"Review client proposal — Nexus Design",priority:"high",due:TDS,done:false,tag:"hustle",stage:"todo"},
    {id:3,title:"Study for Advanced Statistics exam",priority:"medium",due:aD(2),done:false,tag:"study",stage:"todo"},
    {id:4,title:"Set up automated invoice system",priority:"medium",due:aD(4),done:false,tag:"hustle",stage:"inprog"},
    {id:5,title:"Reply to 3 pending emails",priority:"low",due:TDS,done:true,tag:"work",stage:"done"},
    {id:6,title:"Monthly expense reconciliation",priority:"high",due:aD(1),done:false,tag:"finance",stage:"todo"},
    {id:7,title:"Update portfolio website",priority:"medium",due:aD(6),done:false,tag:"hustle",stage:"todo"},
  ],
  transactions:[
    {id:1,desc:"Talabat order",amount:-4.750,category:"food",date:TDS,type:"expense"},
    {id:2,desc:"Freelance Design Payment",amount:350,category:"income",date:sD(1),type:"income"},
    {id:3,desc:"Spotify Premium",amount:-1.990,category:"subscriptions",date:sD(2),type:"expense"},
    {id:4,desc:"Lulu Hypermarket",amount:-18.350,category:"groceries",date:sD(3),type:"expense"},
    {id:5,desc:"Part-time Tutoring",amount:120,category:"income",date:sD(4),type:"income"},
    {id:6,desc:"Careem rides",amount:-6.500,category:"transport",date:sD(5),type:"expense"},
    {id:7,desc:"Zain mobile bill",amount:-12,category:"bills",date:sD(6),type:"expense"},
    {id:8,desc:"Netflix",amount:-3.500,category:"subscriptions",date:sD(7),type:"expense"},
    {id:9,desc:"Content Writing Gig",amount:150,category:"income",date:sD(9),type:"income"},
    {id:10,desc:"Shawarma dinner",amount:-2.250,category:"food",date:sD(10),type:"expense"},
  ],
  budgets:[
    {category:"Food & Dining",allocated:120,icon:"🍜"},
    {category:"Transport",allocated:40,icon:"🚗"},
    {category:"Subscriptions",allocated:15,icon:"📱"},
    {category:"Groceries",allocated:90,icon:"🛒"},
    {category:"Bills",allocated:60,icon:"⚡"},
    {category:"Health",allocated:30,icon:"💊"},
    {category:"Entertainment",allocated:25,icon:"🎮"},
  ],
  projects:[
    {id:1,name:"Nexus Brand Identity",client:"Nexus Ventures",rate:15,hours:18.5,status:"active",earned:277.5,target:450,color:"teal"},
    {id:2,name:"Tech Blog Content",client:"Q8 Tech Hub",rate:8,hours:12,status:"active",earned:96,target:160,color:"gold"},
    {id:3,name:"Stats Tutoring",client:"3 Students",rate:7,hours:20,status:"active",earned:140,target:140,color:"pur"},
  ],
  goals:[
    {id:1,name:"Emergency Fund",target:3000,current:1260,icon:"🛡️"},
    {id:2,name:"New Laptop",target:450,current:225,icon:"💻"},
    {id:3,name:"Japan Trip",target:1200,current:215,icon:"✈️"},
  ],
  habits:[
    {id:1,name:"Morning meditation",icon:"🧘",freq:"daily",streak:7,target:21,log:{}},
    {id:2,name:"Read 20 pages",icon:"📚",freq:"daily",streak:3,target:30,log:{}},
    {id:3,name:"Exercise 30 mins",icon:"💪",freq:"daily",streak:12,target:30,log:{}},
    {id:4,name:"No junk food",icon:"🥗",freq:"daily",streak:5,target:21,log:{}},
  ],
  notes:[
    {id:1,title:"Weekly Planning Template",body:"## This Week's Goals\n\n1. Complete client deliverables\n2. Study for upcoming exam\n3. Log all expenses\n\n## Notes\n\nRemember to check email in batches — not constantly.",color:"teal",created:Date.now()-86400000,updated:Date.now()-3600000},
    {id:2,title:"Side Hustle Ideas",body:"- Content writing for SaaS companies\n- Canva template creation\n- Online tutoring (Statistics, Math)\n- Notion template sales\n- YouTube shorts automation",color:"gold",created:Date.now()-172800000,updated:Date.now()-172800000},
  ],
  visions:[
    {id:1,title:"Own a Tesla",desc:"My dream car by 30",emoji:"🚗",bg:"linear-gradient(135deg,#0D1F3C,#1A3A6B)",deadline:"2027-01-01",progress:15},
    {id:2,title:"Work from Bali",desc:"Remote work, tropical life",emoji:"🌴",bg:"linear-gradient(135deg,#0D2E1A,#1B6B3A)",deadline:"2026-06-01",progress:40},
    {id:3,title:"Build a SaaS",desc:"Launch my own product",emoji:"🚀",bg:"linear-gradient(135deg,#1A0D2E,#3D1B6B)",deadline:"2026-12-31",progress:20},
  ],
  recordings:[],
  moods:[],
  chatHistory:[],
  notifications:[],
  gamification:{xp:2340,achievements:[],streak:7,lastActive:TDS,focusSessions:0,tasksCompleted:0,habitsCompleted:0},
  settings:{accent:'teal'}
};

let D={};
let charts={};let CView='dashboard';let taskFilt='all';let taskViewMode='list';
let editNoteId=null;let noteCol='teal';let noteSaveT=null;
let mediaRec=null;let recStream=null;let recChunks=[];let recTimer=null;let recSecs=0;let recognition=null;let liveTranscript='';
let chatHist=[];
let focusInterval=null;let focusRunning=false;let focusSecondsLeft=1500;let focusTotalSeconds=1500;let focusIsBreak=false;let focusSessions=0;let focusWorkMins=25;let focusBreakMins=5;
let activeTimers={};
let aiSugs=[];

// Fresh state for a new cloud account (the sample data is only for offline/demo mode).
const EMPTY={tasks:[],transactions:[],budgets:clone(DEF.budgets),projects:[],goals:[],habits:[],notes:[],visions:[],recordings:[],moods:[],chatHistory:[],notifications:[],
  gamification:{xp:0,achievements:[],streak:0,lastActive:'',focusSessions:0,tasksCompleted:0,habitsCompleted:0},settings:{accent:'teal'}};
function normalize(d){
  d=d&&typeof d==='object'?d:clone(EMPTY);
  for(const k of Object.keys(EMPTY))if(d[k]==null)d[k]=clone(EMPTY[k]);
  for(const k of Object.keys(EMPTY.gamification))if(d.gamification[k]==null)d.gamification[k]=clone(EMPTY.gamification[k]);
  d.tasks.forEach(t=>{if(!t.stage)t.stage=t.done?'done':'todo'});
  return d;
}
function readLocal(){try{const s=localStorage.getItem(DK());return s?JSON.parse(s):null}catch{return null}}
function saveLocal(){try{localStorage.setItem(DK(),JSON.stringify(D))}catch(e){}}
async function loadData(){
  const local=readLocal();
  if(SESSION.local){D=normalize(local||clone(DEF));return}
  setSyncStatus('syncing');
  let remote=null;
  try{remote=await Promise.race([cloud.fetchState(CU),new Promise((_,r)=>setTimeout(()=>r(new Error('timeout')),8000))])}
  catch{setSyncStatus('offline')}
  if(remote&&remote.updatedAt>=((local&&local._updatedAt)||0)){D=normalize(remote.data);D._updatedAt=remote.updatedAt}
  else if(local){D=normalize(local);if(!remote||(local._updatedAt||0)>remote.updatedAt)pushNow()}
  else{D=normalize(null);pushNow()}
  saveLocal();
}
function pushNow(){D._updatedAt=Date.now();if(!SESSION.local)cloud.pushState(CU,D,D._updatedAt)}
function save(){pushNow();saveLocal()}

// ══════════════════════════════════════════════
// GAMIFICATION
// ══════════════════════════════════════════════
const LEVELS=[0,100,300,600,1000,1500,2200,3000,4000,5200,6800,8600,11000,14000,18000];
const RANKS=['Rookie','Explorer','Achiever','Go-Getter','Hustler','Pro','Expert','Elite','Master','Legend'];
function getLevel(xp){let l=0;while(l<LEVELS.length-1&&xp>=LEVELS[l+1])l++;return l+1}
function getNextXP(xp){const l=getLevel(xp);return l<LEVELS.length?LEVELS[l]:LEVELS[LEVELS.length-1]}
function getRank(xp){const l=Math.min(getLevel(xp)-1,RANKS.length-1);return RANKS[l]}
function addXP(amt,reason=''){
  D.gamification.xp=(D.gamification.xp||0)+amt;save();updateXPBar();
  showAchToast(`+${amt} XP`,reason||'Great work!','⭐');
}
function updateXPBar(){
  const xp=D.gamification.xp||0;const lv=getLevel(xp);const cur=LEVELS[lv-1]||0;const next=getNextXP(xp);
  const pct=Math.min(((xp-cur)/(next-cur))*100,100);
  const el=document.getElementById('xp-bar');if(el)el.style.width=pct+'%';
  const lvEl=document.getElementById('sb-level');if(lvEl)lvEl.textContent='Level '+lv;
  const xpEl=document.getElementById('sb-xp');if(xpEl)xpEl.textContent=xp.toLocaleString();
  const rankEl=document.getElementById('sb-rank');if(rankEl)rankEl.textContent=getRank(xp);
}
let achToastT=null;
function showAchToast(title,sub,icon='🏆'){
  const t=document.getElementById('ach-toast');
  document.getElementById('ach-title').textContent=title;
  document.getElementById('ach-sub').textContent=sub;
  document.getElementById('ach-icon').textContent=icon;
  t.classList.add('show');clearTimeout(achToastT);
  achToastT=setTimeout(()=>t.classList.remove('show'),3000);
}
function checkAchievements(){
  const g=D.gamification;const ach=g.achievements||[];
  const checks=[
    {id:'first_task',check:()=>(g.tasksCompleted||0)>=1,title:'First Step!',sub:'Complete your first task',icon:'✅',xp:50},
    {id:'task_10',check:()=>(g.tasksCompleted||0)>=10,title:'Getting Things Done',sub:'Complete 10 tasks',icon:'💪',xp:100},
    {id:'habit_7',check:()=>D.habits.some(h=>h.streak>=7),title:'Week Warrior',sub:'Reach a 7-day habit streak',icon:'🔥',xp:150},
    {id:'habit_30',check:()=>D.habits.some(h=>h.streak>=30),title:'Iron Will',sub:'Reach a 30-day habit streak',icon:'⚡',xp:500},
    {id:'focus_5',check:()=>(g.focusSessions||0)>=5,title:'In The Zone',sub:'Complete 5 focus sessions',icon:'🎯',xp:100},
    {id:'xp_1000',check:()=>(g.xp||0)>=1000,title:'Rising Star',sub:'Earn 1,000 XP',icon:'⭐',xp:0},
    {id:'xp_5000',check:()=>(g.xp||0)>=5000,title:'Astro Elite',sub:'Earn 5,000 XP',icon:'🚀',xp:0},
  ];
  checks.forEach(c=>{if(!ach.includes(c.id)&&c.check()){ach.push(c.id);g.achievements=ach;if(c.xp>0)g.xp=(g.xp||0)+c.xp;save();showAchToast(c.title,c.sub,c.icon)}});
}

// ══════════════════════════════════════════════
// NAVIGATION
// ══════════════════════════════════════════════
const PT={dashboard:'Dashboard',tasks:'Tasks',habits:'Habits',finance:'Finance',hustles:'Side Hustles',focus:'Focus Mode',vision:'Vision Board',notes:'Notes',recordings:'Recordings',social:'Social',aichat:'AI Assistant'};
function nav(v){
  CView=v;
  document.querySelectorAll('.view').forEach(x=>x.classList.remove('on'));
  document.querySelectorAll('.nb').forEach(b=>{if(b.getAttribute('onclick')===`nav('${v}')`)b.classList.add('on');else b.classList.remove('on')});
  document.querySelectorAll('.bni').forEach(b=>{if(b.id===`bni-${v}`)b.classList.add('on');else b.classList.remove('on')});
  document.getElementById('view-'+v).classList.add('on');
  document.getElementById('page-title').textContent=PT[v]||v;
  Object.values(charts).forEach(c=>{try{c.destroy()}catch(e){}});charts={};
  renderView(v);updateBadges();
}
function renderView(v){
  if(v==='dashboard')rDash();else if(v==='tasks')rTasks();else if(v==='habits')rHabits();
  else if(v==='finance')rFinance();else if(v==='hustles')rHustles();
  else if(v==='focus')rFocusPage();else if(v==='vision')rVision();
  else if(v==='notes')rNotes();else if(v==='recordings')rRecordings();
  else if(v==='social')rSocial();else if(v==='aichat')rAIChat();
}

// ══════════════════════════════════════════════
// COMPUTED
// ══════════════════════════════════════════════
const CUR='KWD';
// Summary amounts: KWD 1,234.5 (up to 3 decimals, no trailing zeros)
function fMY(n){return CUR+' '+Math.abs(n).toLocaleString('en',{minimumFractionDigits:0,maximumFractionDigits:3})}
// Exact amounts: KWD 12.750
function fK(n){return CUR+' '+Math.abs(n).toLocaleString('en',{minimumFractionDigits:3,maximumFractionDigits:3})}
function fD(d){if(!d)return'—';return new Date(d+'T00:00:00').toLocaleDateString('en',{month:'short',day:'numeric'})}
function isOD(d){return d&&d<TDS}
function getInc(){const mo=TDS.slice(0,7);return D.transactions.filter(t=>t.type==='income'&&t.date.startsWith(mo)).reduce((s,t)=>s+t.amount,0)}
function getExp(){const mo=TDS.slice(0,7);return Math.abs(D.transactions.filter(t=>t.type==='expense'&&t.date.startsWith(mo)).reduce((s,t)=>s+t.amount,0))}
function getPending(){return D.tasks.filter(t=>!t.done)}
function getTodayT(){return D.tasks.filter(t=>!t.done&&t.due===TDS)}
function getTE(){return D.projects.reduce((s,p)=>s+p.earned,0)}
function getSR(){const i=getInc(),e=getExp();return i>0?Math.max(0,Math.round((1-e/i)*100)):0}
function getBSpent(cat){const m={'Food & Dining':'food','Transport':'transport','Subscriptions':'subscriptions','Groceries':'groceries','Bills':'bills','Health':'health','Entertainment':'entertainment'};const k=m[cat]||cat.toLowerCase();return Math.abs(D.transactions.filter(t=>t.category===k&&t.type==='expense').reduce((s,t)=>s+t.amount,0))}
function todayHabitsDone(){return D.habits.filter(h=>h.log&&h.log[TDS]).length}
function updateBadges(){
  const n=getPending().length;
  ['sb-tb','mb-tb'].forEach(id=>{const el=document.getElementById(id);if(el){el.textContent=n;if(id==='mb-tb')el.style.display=n>0?'flex':'none'}});
  const hTodo=D.habits.filter(h=>!h.log||!h.log[TDS]).length;
  const hb=document.getElementById('sb-hb');if(hb)hb.textContent=hTodo;
  const unr=D.notifications.filter(n=>!n.read).length;
  const nb=document.getElementById('notif-bdg');if(nb){nb.textContent=unr;nb.style.display=unr>0?'flex':'none'}
}

// ══════════════════════════════════════════════
// DASHBOARD
// ══════════════════════════════════════════════
let todayMood=null;
async function rDash(){
  const inc=getInc(),exp=getExp(),pend=getPending().length,todT=getTodayT().length,te=getTE(),sr=getSR();
  const hDone=todayHabitsDone(),hTotal=D.habits.length;
  const lastMood=D.moods.find(m=>m.date===TDS);
  todayMood=lastMood?lastMood.mood:null;

  document.getElementById('view-dashboard').innerHTML=`
  <div class="g4 mb16">
    <div class="sc teal"><div class="slbl">Due Today</div><div class="sv teal">${todT}</div><div class="ssub">${pend} pending total</div></div>
    <div class="sc gold"><div class="slbl">Month Income</div><div class="sv gold">${fMY(inc)}</div><div class="ssub">${fMY(exp)} spent</div></div>
    <div class="sc pur"><div class="slbl">Hustle Earned</div><div class="sv pur">${fMY(te)}</div><div class="ssub">${D.projects.filter(p=>p.status==='active').length} active</div></div>
    <div class="sc coral"><div class="slbl">Habits Today</div><div class="sv coral">${hDone}/${hTotal}</div><div class="ssub">${D.gamification.streak||0} day streak 🔥</div></div>
  </div>

  <!-- AI SUGGESTIONS -->
  <div id="dash-ai-sugs"></div>

  <div class="g2" style="align-items:start;gap:16px">
    <div>
      <div class="stitle">Today's Tasks <span class="dim">Priority focus</span></div>
      ${getTodayT().slice(0,4).map(t=>tHTML(t)).join('')||`<div class="card"><div class="empty">All clear for today 🎉</div></div>`}
      <div class="card mt12">
        <div class="ch"><div class="ct">7-Day Spending</div></div>
        <div class="cwrap"><canvas id="c-spend"></canvas></div>
      </div>
    </div>
    <div>
      <div class="stitle">Mood & Energy <span class="dim">How are you today?</span></div>
      <div class="card mb16">
        <div style="text-align:center;font-size:12px;color:var(--txt2);margin-bottom:8px">How's your energy right now?</div>
        <div class="mood-row">
          ${['😴','😕','😐','🙂','🔥'].map((e,i)=>`<button class="mood-btn${todayMood===i+1?' sel':''}" onclick="logMood(${i+1},'${e}')">${e}</button>`).join('')}
        </div>
        <div id="mood-label" style="text-align:center;font-size:12px;color:var(--txt2);margin-top:8px">${todayMood?getMoodLabel(todayMood):'Tap to log your energy'}</div>
        ${D.moods.length>1?`<div class="cwrap" style="height:80px;margin-top:12px"><canvas id="c-mood"></canvas></div>`:''}
      </div>
      <div class="stitle">Habits Snapshot</div>
      <div class="card mb16">
        ${D.habits.slice(0,4).map(h=>{const done=h.log&&h.log[TDS];return`
        <div style="display:flex;align-items:center;gap:10px;padding:8px 0;border-bottom:1px solid var(--bord)">
          <div style="width:26px;height:26px;border-radius:50%;border:${done?'none':'1.5px solid var(--bord2)'};background:${done?'var(--acc)':'transparent'};display:flex;align-items:center;justify-content:center;font-size:${done?'12':'13'}px;cursor:pointer;transition:.15s;flex-shrink:0" onclick="quickCheckHabit(${h.id})">${done?'✓':safeEmoji(h.icon)}</div>
          <div style="flex:1"><div style="font-size:13px;font-weight:${done?'400':'500'};${done?'text-decoration:line-through;color:var(--txt3)':''}">${esc(h.name)}</div></div>
          <div style="font-size:11px;font-weight:700;color:var(--gold);display:flex;align-items:center;gap:3px">🔥${h.streak}</div>
        </div>`}).join('')}
        <div style="padding-top:10px"><button class="btn btn-g btn-sm" style="width:100%" onclick="nav('habits')">All habits →</button></div>
      </div>
      <div class="stitle">XP & Progress</div>
      <div class="card">
        <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:10px">
          <div><div style="font-family:'Space Grotesk',sans-serif;font-size:22px;font-weight:700;color:var(--gold)">${(D.gamification.xp||0).toLocaleString()} XP</div><div style="font-size:11px;color:var(--txt2)">${getRank(D.gamification.xp||0)} · Level ${getLevel(D.gamification.xp||0)}</div></div>
          <div style="text-align:right"><div style="font-size:22px">🔥</div><div style="font-size:11px;color:var(--gold);font-weight:600">${D.gamification.streak||0} day streak</div></div>
        </div>
        <div class="bar-t" style="height:6px"><div style="height:100%;border-radius:99px;background:linear-gradient(90deg,var(--gold),var(--acc));width:${Math.min(((D.gamification.xp||0)-LEVELS[getLevel(D.gamification.xp||0)-1])/(getNextXP(D.gamification.xp||0)-LEVELS[getLevel(D.gamification.xp||0)-1])*100,100)}%;transition:width .5s"></div></div>
        <div style="display:flex;justify-content:space-between;margin-top:6px;font-size:10px;color:var(--txt2)"><span>Level ${getLevel(D.gamification.xp||0)}</span><span>Level ${getLevel(D.gamification.xp||0)+1}</span></div>
        <div style="margin-top:14px;display:flex;gap:8px;flex-wrap:wrap">
          ${(D.gamification.achievements||[]).slice(-6).map(id=>{const a={first_task:'✅',task_10:'💪',habit_7:'🔥',habit_30:'⚡',focus_5:'🎯',xp_1000:'⭐',xp_5000:'🚀'}[id]||'🏆';return`<div title="${id}" style="font-size:20px">${a}</div>`}).join('')||`<div style="font-size:12px;color:var(--txt2)">Complete tasks & habits to earn badges!</div>`}
        </div>
      </div>
    </div>
  </div>`;
  setTimeout(()=>{initSpendChart();if(D.moods.length>1)initMoodChart();loadAISuggestions()},50);
}
function getMoodLabel(m){return['','😴 Exhausted','😕 Low energy','😐 Neutral','🙂 Good','🔥 On fire!'][m]||''}
function logMood(m,e){
  todayMood=m;
  D.moods=D.moods.filter(x=>x.date!==TDS);
  D.moods.unshift({date:TDS,mood:m,emoji:e});
  if(D.moods.length>60)D.moods=D.moods.slice(0,60);
  save();
  document.querySelectorAll('.mood-btn').forEach((b,i)=>b.classList.toggle('sel',i+1===m));
  const lbl=document.getElementById('mood-label');if(lbl)lbl.textContent=getMoodLabel(m);
  addXP(10,'Mood logged!');
}
function tHTML(t){const od=isOD(t.due)&&!t.done;return`<div class="task-item${t.done?' done':''}"><div class="tchk" onclick="toggleTask(${t.id})"><div class="chi"></div></div><div class="task-title">${esc(t.title)}</div><div class="tmeta"><span class="tag ${t.priority}">${t.priority}</span><span class="tag ${t.tag}">${t.tag}</span>${t.due?`<span class="tdue${od?' od':''}">${fD(t.due)}</span>`:''}</div></div>`}
function initSpendChart(){
  const c=document.getElementById('c-spend');if(!c)return;
  const days=[];for(let i=6;i>=0;i--){const d=new Date();d.setDate(d.getDate()-i);const ds=ymd(d);const v=Math.abs(D.transactions.filter(t=>t.date===ds&&t.type==='expense').reduce((s,t)=>s+t.amount,0));days.push({l:d.toLocaleDateString('en',{weekday:'short'}),v})}
  charts.spend=mkChart(c,{type:'bar',data:{labels:days.map(d=>d.l),datasets:[{data:days.map(d=>d.v),backgroundColor:days.map(d=>d.v>25?'rgba(245,200,74,.7)':'rgba(16,212,168,.7)'),borderRadius:5,borderSkipped:false}]},options:{responsive:true,maintainAspectRatio:false,plugins:{legend:{display:false},tooltip:{callbacks:{label:c=>fK(c.raw)}}},scales:{x:{grid:{display:false},ticks:{color:'#7A8BAA',font:{size:10}}},y:{grid:{color:'rgba(255,255,255,.04)'},ticks:{color:'#7A8BAA',font:{size:9},callback:v=>v},border:{display:false}}}}})
}
// Re-renders can overlap (local change + live sync update), so always free the canvas first.
function mkChart(c,cfg){Chart.getChart(c)?.destroy();return new Chart(c,cfg)}
const accColor=()=>getComputedStyle(document.body).getPropertyValue('--acc').trim()||'#10D4A8';
function initMoodChart(){
  const c=document.getElementById('c-mood');if(!c)return;
  const last7=[];for(let i=6;i>=0;i--){const d=new Date();d.setDate(d.getDate()-i);const ds=ymd(d);const m=D.moods.find(x=>x.date===ds);last7.push({l:d.toLocaleDateString('en',{weekday:'short'}),v:m?m.mood:null})}
  charts.mood=mkChart(c,{type:'line',data:{labels:last7.map(d=>d.l),datasets:[{data:last7.map(d=>d.v),borderColor:accColor(),backgroundColor:'rgba(16,212,168,.08)',pointBackgroundColor:accColor(),pointRadius:4,tension:.4,fill:true,spanGaps:true}]},options:{responsive:true,maintainAspectRatio:false,plugins:{legend:{display:false}},scales:{x:{grid:{display:false},ticks:{color:'#7A8BAA',font:{size:9}}},y:{min:1,max:5,grid:{color:'rgba(255,255,255,.04)'},ticks:{color:'#7A8BAA',font:{size:9},callback:v=>['','😴','😕','😐','🙂','🔥'][v]||''},border:{display:false}}}}})
}
async function loadAISuggestions(){
  const el=document.getElementById('dash-ai-sugs');if(!el)return;
  if(aiSugs.length>0){renderAISugs(el);return}
  el.innerHTML=`<div class="ai-sug-card mb16"><div class="ai-sug-label">✦ Astro AI — Loading your personalised suggestions...</div><div class="ai-sug-text" style="color:var(--txt2)">Analysing your tasks, habits, finances and mood...</div></div>`;
  const localSugs=()=>[{title:'Daily Planning',text:'You have '+getPending().length+' pending tasks. Consider blocking 30 minutes this morning to prioritise your top 3 for today.',action:'Schedule focus time',type:'schedule'},{title:'Financial Check',text:'Your savings rate is '+getSR()+'% this month. '+(getSR()<20?'Consider reducing discretionary spending to hit your 20% target.':'Great job — you\'re on track for your goals.'),action:'Review budget',type:'finance'}];
  if(!hasAIKey()){aiSugs=localSugs();renderAISugs(el);return}
  try{
    const ctx=buildCtx();
    const res=await callAI(`You are Astro AI, a smart productivity coach. Based on this user's data, generate exactly 2 smart suggestions in JSON format. Each suggestion should be specific, actionable, and based on the actual data. Return ONLY valid JSON array like: [{"title":"suggestion title","text":"2 sentence specific suggestion","action":"approve_label","type":"schedule|finance|habit|task"}]

User data: ${ctx}
Today's mood: ${todayMood?getMoodLabel(todayMood):'not logged yet'}
Overdue tasks: ${D.tasks.filter(t=>!t.done&&isOD(t.due)).map(t=>t.title).join(', ')||'none'}
Low streaks: ${D.habits.filter(h=>h.streak<3).map(h=>h.name).join(', ')||'none'}`);
    try{
      const clean=res.replace(/```json|```/g,'').trim();
      aiSugs=JSON.parse(clean);
    }catch{aiSugs=localSugs()}
    renderAISugs(el);
  }catch(e){aiSugs=localSugs();renderAISugs(el)}
}
function renderAISugs(el){
  if(!aiSugs||aiSugs.length===0){el.innerHTML='';return}
  el.innerHTML=`<div class="stitle">✦ Smart Suggestions <span class="dim">AI powered</span></div>`+aiSugs.map((s,i)=>`
  <div class="ai-sug-card mb8" id="sug-${i}">
    <div class="ai-sug-label">✦ ${esc(s.type||'Insight')}</div>
    <div style="font-family:'Space Grotesk',sans-serif;font-weight:600;font-size:13px;margin-bottom:5px">${esc(s.title)}</div>
    <div class="ai-sug-text">${esc(s.text)}</div>
    <div class="ai-sug-actions">
      <button class="sug-approve" onclick="approveSug(${i})">${esc(s.action||'Apply')}</button>
      <button class="sug-dismiss" onclick="dismissSug(${i})">Dismiss</button>
    </div>
  </div>`).join('');
}
function approveSug(i){const action=esc(aiSugs[i]?.action||'Done');const el=document.getElementById('sug-'+i);if(el){el.style.opacity='.4';el.style.pointerEvents='none';el.querySelector('.ai-sug-actions').innerHTML=`<span style="font-size:12px;color:var(--acc)">✓ Applied — ${action}</span>`}addXP(20,'Suggestion applied!')}
function dismissSug(i){const el=document.getElementById('sug-'+i);if(el)el.style.display='none'}

// ══════════════════════════════════════════════
// TASKS
// ══════════════════════════════════════════════
function rTasks(){
  const filtered=fTasks(taskFilt);
  document.getElementById('view-tasks').innerHTML=`
  <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:12px">
    <div class="tabs" style="margin:0;flex:1">
      <button class="tab${taskFilt==='all'?' on':''}" onclick="setTF('all')">All (${getPending().length})</button>
      <button class="tab${taskFilt==='today'?' on':''}" onclick="setTF('today')">Today (${getTodayT().length})</button>
      <button class="tab${taskFilt==='high'?' on':''}" onclick="setTF('high')">High (${D.tasks.filter(t=>t.priority==='high'&&!t.done).length})</button>
      <button class="tab${taskFilt==='done'?' on':''}" onclick="setTF('done')">Done (${D.tasks.filter(t=>t.done).length})</button>
    </div>
    <div style="display:flex;gap:6px;margin-left:10px">
      <button class="btn btn-g btn-sm${taskViewMode==='list'?' on':''}" onclick="setTV('list')" title="List view">☰</button>
      <button class="btn btn-g btn-sm${taskViewMode==='kanban'?' on':''}" onclick="setTV('kanban')" title="Kanban view">⊞</button>
    </div>
  </div>
  <div class="qadd mb12"><input id="qi-t" placeholder="Quick add a task... press Enter" onkeydown="if(event.key==='Enter')qaTask()"><select id="qi-p"><option value="high">🔴 High</option><option value="medium" selected>🟡 Med</option><option value="low">🟢 Low</option></select><select id="qi-tg"><option value="work">Work</option><option value="hustle">Hustle</option><option value="study">Study</option><option value="personal">Personal</option></select><button class="btn btn-p btn-sm" onclick="qaTask()">Add</button></div>
  <div id="task-view-area">
    ${taskViewMode==='kanban'?kanbanHTML():
    filtered.length===0?'<div class="empty">No tasks here!</div>':
    filtered.map(t=>`<div class="task-item${t.done?' done':''}">
      <div class="tchk" onclick="toggleTask(${t.id})"><div class="chi"></div></div>
      <div class="task-title">${esc(t.title)}</div>
      <div class="tmeta">
        <span class="tag ${t.priority}">${t.priority}</span>
        <span class="tag ${t.tag}">${t.tag}</span>
        ${t.due?`<span class="tdue${isOD(t.due)&&!t.done?' od':''}">${fD(t.due)}</span>`:''}
        <button onclick="delTask(${t.id})" style="background:none;border:none;cursor:pointer;color:var(--txt3);padding:2px 4px;border-radius:4px;transition:.1s;line-height:1" onmouseover="this.style.color='var(--danger)'" onmouseout="this.style.color='var(--txt3)'">×</button>
      </div>
    </div>`).join('')}
  </div>`;
}
function kanbanHTML(){
  const cols=[{id:'todo',label:'To Do',cls:'kcol-todo'},{id:'inprog',label:'In Progress',cls:'kcol-prog'},{id:'done',label:'Done',cls:'kcol-done'}];
  return`<div class="kanban-board">${cols.map(col=>{
    const tasks=D.tasks.filter(t=>t.stage===col.id);
    return`<div class="kanban-col ${col.cls}">
      <div class="kanban-col-title">${col.label}<span class="kanban-col-cnt">${tasks.length}</span></div>
      ${tasks.map(t=>`<div class="kcard" onclick="moveTask(${t.id})"><div style="margin-bottom:5px">${esc(t.title)}</div><div style="display:flex;gap:4px;flex-wrap:wrap"><span class="tag ${t.priority}">${t.priority}</span><span class="tag ${t.tag}">${t.tag}</span></div></div>`).join('')||`<div style="text-align:center;padding:20px;color:var(--txt3);font-size:12px">Drop tasks here</div>`}
    </div>`;
  }).join('')}</div>`;
}
function moveTask(id){
  const t=D.tasks.find(x=>x.id===id);if(!t)return;
  const stages=['todo','inprog','done'];const cur=stages.indexOf(t.stage||'todo');t.stage=stages[(cur+1)%stages.length];
  if(t.stage==='done'){t.done=true;D.gamification.tasksCompleted=(D.gamification.tasksCompleted||0)+1;addXP(30,'Task moved to done!')}
  else t.done=false;
  save();rTasks();
}
function fTasks(f){if(f==='today')return D.tasks.filter(t=>!t.done&&t.due===TDS);if(f==='high')return D.tasks.filter(t=>t.priority==='high'&&!t.done);if(f==='done')return D.tasks.filter(t=>t.done);return D.tasks.filter(t=>!t.done)}
function setTF(f){taskFilt=f;rTasks()}
function setTV(m){taskViewMode=m;rTasks()}
function toggleTask(id){const t=D.tasks.find(t=>t.id===id);if(t){const wasDone=t.done;t.done=!t.done;t.stage=t.done?'done':(t.stage==='done'?'todo':t.stage);if(!wasDone){D.gamification.tasksCompleted=(D.gamification.tasksCompleted||0)+1;addXP(25,'Task completed!');checkAchievements()}save();renderView(CView);updateBadges()}}
function delTask(id){D.tasks=D.tasks.filter(t=>t.id!==id);save();rTasks();updateBadges()}
function qaTask(){const ti=document.getElementById('qi-t');if(!ti)return;const title=ti.value.trim();if(!title)return;D.tasks.unshift({id:Date.now(),title,priority:document.getElementById('qi-p').value,tag:document.getElementById('qi-tg').value,due:TDS,done:false,stage:'todo'});save();rTasks();updateBadges();ti.value='';schedNotifs()}

// ══════════════════════════════════════════════
// HABITS
// ══════════════════════════════════════════════
function rHabits(){
  const todayDone=D.habits.filter(h=>h.log&&h.log[TDS]).length;
  document.getElementById('view-habits').innerHTML=`
  <div class="g3 mb16">
    <div class="sc teal"><div class="slbl">Done Today</div><div class="sv teal">${todayDone}/${D.habits.length}</div></div>
    <div class="sc gold"><div class="slbl">Best Streak</div><div class="sv gold">${Math.max(0,...D.habits.map(h=>h.streak||0))} 🔥</div></div>
    <div class="sc pur"><div class="slbl">Total Habits</div><div class="sv pur">${D.habits.length}</div></div>
  </div>
  <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px">
    <div class="stitle" style="margin:0">Your Habits</div>
    <button class="btn btn-p btn-sm" onclick="openModal('modal-habit')">+ Add Habit</button>
  </div>
  ${D.habits.length===0?`<div class="empty">No habits yet. Build your first one!</div>`:
  D.habits.map(h=>{
    const done=h.log&&h.log[TDS];
    const pct=Math.min(Math.round((h.streak||0)/(h.target||21)*100),100);
    const last7=[];for(let i=6;i>=0;i--){const d=new Date();d.setDate(d.getDate()-i);const ds=ymd(d);last7.push(h.log&&h.log[ds]?'done':ds<TDS?'missed':'future')}
    return`<div class="habit-item${done?' done-today':''}">
      <div class="habit-check" onclick="checkHabit(${h.id})">${done?'✓':safeEmoji(h.icon)}</div>
      <div class="habit-info">
        <div class="habit-name">${esc(h.name)}</div>
        <div class="habit-meta">
          <span>${esc(h.freq)}</span>
          <div class="bar-t" style="height:3px;width:80px;display:inline-block;vertical-align:middle"><div class="bar-f ok" style="width:${pct}%"></div></div>
          <span>${pct}% to goal</span>
        </div>
      </div>
      <div style="text-align:right">
        <div class="habit-streak">🔥 ${h.streak||0}</div>
        <div class="habit-dots">${last7.map(s=>`<div class="hdot${s==='done'?' done':s==='missed'?' missed':''}"></div>`).join('')}</div>
      </div>
    </div>`;
  }).join('')}
  <div class="card mt16">
    <div class="ct mb12">Habit Consistency (7 days)</div>
    <div class="cwrap"><canvas id="c-habits"></canvas></div>
  </div>`;
  setTimeout(initHabitChart,50);
}
function checkHabit(id){
  const h=D.habits.find(x=>x.id===id);if(!h)return;
  if(h.log&&h.log[TDS]){delete h.log[TDS];if(h.streak>0)h.streak--;}
  else{if(!h.log)h.log={};h.log[TDS]=true;h.streak=(h.streak||0)+1;D.gamification.habitsCompleted=(D.gamification.habitsCompleted||0)+1;addXP(20,'Habit completed!');checkAchievements();}
  save();rHabits();updateBadges();
}
function quickCheckHabit(id){checkHabit(id);if(CView==='dashboard')rDash()}
function initHabitChart(){
  const c=document.getElementById('c-habits');if(!c)return;
  const days=[];for(let i=6;i>=0;i--){const d=new Date();d.setDate(d.getDate()-i);const ds=ymd(d);const done=D.habits.filter(h=>h.log&&h.log[ds]).length;days.push({l:d.toLocaleDateString('en',{weekday:'short'}),v:done})}
  charts.habits=mkChart(c,{type:'bar',data:{labels:days.map(d=>d.l),datasets:[{data:days.map(d=>d.v),backgroundColor:'rgba(139,124,246,.7)',borderRadius:5,borderSkipped:false,label:'Habits done'}]},options:{responsive:true,maintainAspectRatio:false,plugins:{legend:{display:false}},scales:{x:{grid:{display:false},ticks:{color:'#7A8BAA',font:{size:10}}},y:{grid:{color:'rgba(255,255,255,.04)'},min:0,max:D.habits.length,ticks:{color:'#7A8BAA',font:{size:10},stepSize:1},border:{display:false}}}}})
}
function submitHabit(){
  const name=document.getElementById('nh-n').value.trim();if(!name)return;
  D.habits.push({id:Date.now(),name,icon:document.getElementById('nh-ic').value||'✨',freq:document.getElementById('nh-fr').value,streak:0,target:parseInt(document.getElementById('nh-tg').value)||21,log:{}});
  save();closeModal('modal-habit');rHabits();updateBadges();document.getElementById('nh-n').value='';
}

// ══════════════════════════════════════════════
// FINANCE
// ══════════════════════════════════════════════
function rFinance(){
  const inc=getInc(),exp=getExp();
  document.getElementById('view-finance').innerHTML=`
  <div class="g4 mb16">
    <div class="sc teal"><div class="slbl">Month Income</div><div class="sv teal">${fMY(inc)}</div></div>
    <div class="sc coral"><div class="slbl">Month Expenses</div><div class="sv coral">${fMY(exp)}</div></div>
    <div class="sc pur"><div class="slbl">Net Balance</div><div class="sv pur" style="color:${inc-exp>0?'var(--acc)':'var(--danger)'}">${inc-exp>=0?'+':''}${fMY(inc-exp)}</div></div>
    <div class="sc gold"><div class="slbl">Savings Rate</div><div class="sv gold">${getSR()}%</div></div>
  </div>

  <div class="analytics-grid">
    <div class="card"><div class="ct mb8">Income vs Expenses</div><div class="cwrap-lg"><canvas id="c-ie"></canvas></div></div>
    <div class="card"><div class="ct mb8">Spending by Category</div><div class="cwrap-lg"><canvas id="c-cat"></canvas></div></div>
  </div>

  <div class="g2 mt16" style="align-items:start">
    <div>
      <div class="stitle">Budget Tracker</div>
      <div class="card">
        ${D.budgets.map(b=>{const s=getBSpent(b.category);const p=Math.min(Math.round(s/b.allocated*100),100);const cls=p>90?'over':p>70?'warn':'ok';return`<div style="margin-bottom:12px"><div style="display:flex;justify-content:space-between;margin-bottom:4px;font-size:12.5px"><span>${b.icon} ${b.category}</span><span style="color:var(--txt2);font-size:11px">${fMY(s)} / ${fMY(b.allocated)}</span></div><div class="bar-t"><div class="bar-f ${cls}" style="width:${p}%"></div></div></div>`}).join('')}
      </div>
    </div>
    <div>
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px">
        <div class="stitle" style="margin:0">Transactions</div>
        <button class="btn btn-p btn-sm" onclick="openModal('modal-tx')">+ Add</button>
      </div>
      <div class="card">${D.transactions.slice(0,10).map(t=>`<div class="tx-item ${t.type==='income'?'tx-in':'tx-ex'}"><div class="tx-ico">${{food:'🍜',income:'💰',subscriptions:'📱',groceries:'🛒',transport:'🚗',bills:'⚡',health:'💊',entertainment:'🎮',other:'💳'}[t.category]||'💳'}</div><div class="tx-info"><div class="tx-desc">${esc(t.desc)}</div><div class="tx-cat">${esc(t.category)}</div></div><div><div class="tx-amt">${t.type==='income'?'+':'−'}${fK(t.amount)}</div><div class="tx-dt">${fD(t.date)}</div></div></div>`).join('')}</div>
      <div class="card mt12">
        <div class="ct mb12">Savings Goals</div>
        ${D.goals.map(g=>{const p=Math.min(Math.round(g.current/g.target*100),100);return`<div style="margin-bottom:12px"><div style="display:flex;justify-content:space-between;margin-bottom:4px"><span style="font-size:13px">${safeEmoji(g.icon)} ${esc(g.name)}</span><span class="sg" style="font-size:12px;font-weight:700;color:var(--acc)">${p}%</span></div><div class="bar-t" style="height:5px"><div class="bar-f ok" style="width:${p}%"></div></div><div style="display:flex;justify-content:space-between;font-size:10px;color:var(--txt2);margin-top:3px"><span>${fMY(g.current)}</span><span>${fMY(g.target)}</span></div></div>`}).join('')}
      </div>
    </div>
  </div>`;
  setTimeout(()=>{initIEChart();initCatChart()},50);
}
function initIEChart(){
  const c=document.getElementById('c-ie');if(!c)return;
  const days=[];for(let i=6;i>=0;i--){const d=new Date();d.setDate(d.getDate()-i);const ds=ymd(d);const i2=D.transactions.filter(t=>t.date===ds&&t.type==='income').reduce((s,t)=>s+t.amount,0);const e=Math.abs(D.transactions.filter(t=>t.date===ds&&t.type==='expense').reduce((s,t)=>s+t.amount,0));days.push({l:d.toLocaleDateString('en',{weekday:'short'}),i:i2,e})}
  charts.ie=mkChart(c,{type:'bar',data:{labels:days.map(d=>d.l),datasets:[{label:'Income',data:days.map(d=>d.i),backgroundColor:'rgba(16,212,168,.7)',borderRadius:4,borderSkipped:false},{label:'Expenses',data:days.map(d=>d.e),backgroundColor:'rgba(255,123,110,.6)',borderRadius:4,borderSkipped:false}]},options:{responsive:true,maintainAspectRatio:false,plugins:{legend:{labels:{color:'#7A8BAA',font:{size:10},boxWidth:10,boxHeight:10}}},scales:{x:{grid:{display:false},ticks:{color:'#7A8BAA',font:{size:10}}},y:{grid:{color:'rgba(255,255,255,.04)'},ticks:{color:'#7A8BAA',font:{size:9},callback:v=>v},border:{display:false}}}}})
}
function initCatChart(){
  const c=document.getElementById('c-cat');if(!c)return;
  const cats={};D.transactions.filter(t=>t.type==='expense').forEach(t=>{cats[t.category]=(cats[t.category]||0)+Math.abs(t.amount)});
  const sorted=Object.entries(cats).sort((a,b)=>b[1]-a[1]).slice(0,6);
  const colors=['rgba(255,123,110,.8)','rgba(245,200,74,.8)','rgba(139,124,246,.8)','rgba(16,212,168,.8)','rgba(78,158,245,.8)','rgba(244,114,182,.8)'];
  charts.cat=mkChart(c,{type:'doughnut',data:{labels:sorted.map(s=>s[0]),datasets:[{data:sorted.map(s=>s[1]),backgroundColor:colors,borderWidth:0}]},options:{responsive:true,maintainAspectRatio:false,cutout:'60%',plugins:{legend:{position:'right',labels:{color:'#7A8BAA',font:{size:10},boxWidth:10,boxHeight:10,padding:8}},tooltip:{callbacks:{label:c=>fK(c.raw)}}}}})
}

// ══════════════════════════════════════════════
// HUSTLES
// ══════════════════════════════════════════════
function rHustles(){
  const te=getTE(),th=D.projects.reduce((s,p)=>s+p.hours,0),ar=th>0?te/th:0;
  const colorMap={teal:'rgba(16,212,168,.8)',gold:'rgba(245,200,74,.8)',pur:'rgba(139,124,246,.8)',coral:'rgba(255,123,110,.8)'};
  document.getElementById('view-hustles').innerHTML=`
  <div class="g3 mb16">
    <div class="sc teal"><div class="slbl">Total Earned</div><div class="sv teal">${fMY(te)}</div></div>
    <div class="sc gold"><div class="slbl">Hours Logged</div><div class="sv gold">${th.toFixed(1)}h</div></div>
    <div class="sc pur"><div class="slbl">Avg Rate</div><div class="sv pur">${fMY(Math.round(ar*1000)/1000)}/h</div></div>
  </div>
  <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px">
    <div class="stitle" style="margin:0">Projects</div>
    <button class="btn btn-p btn-sm" onclick="openModal('modal-proj')">+ New Project</button>
  </div>
  <div class="g2 mb16">${D.projects.map(p=>{const pct=Math.min(Math.round(p.earned/p.target*100),100);const run=activeTimers[p.id];return`<div class="card" style="border-left:3px solid var(--${p.color})" id="pc-${p.id}">
    <div style="display:flex;justify-content:space-between;margin-bottom:10px"><div><div class="sg" style="font-size:14px;font-weight:700">${esc(p.name)}</div><div style="font-size:11px;color:var(--txt2)">${esc(p.client)}</div></div><span style="font-size:10px;font-weight:700;padding:2px 8px;border-radius:99px;background:var(--${p.color==='teal'?'acc':p.color}-bg);color:var(--${p.color==='teal'?'acc':p.color})">${p.status}</span></div>
    <div class="g3 mb12">
      <div style="text-align:center"><div class="sg" style="font-size:16px;font-weight:700;color:var(--${p.color})">${fMY(p.earned)}</div><div style="font-size:9.5px;color:var(--txt2);text-transform:uppercase;letter-spacing:.3px">Earned</div></div>
      <div style="text-align:center"><div class="sg" style="font-size:16px;font-weight:700">${p.hours.toFixed(1)}h</div><div style="font-size:9.5px;color:var(--txt2);text-transform:uppercase;letter-spacing:.3px">Hours</div></div>
      <div style="text-align:center"><div class="sg" style="font-size:16px;font-weight:700">${fMY(p.rate)}</div><div style="font-size:9.5px;color:var(--txt2);text-transform:uppercase;letter-spacing:.3px">Rate</div></div>
    </div>
    <div style="margin-bottom:10px"><div style="display:flex;justify-content:space-between;font-size:10px;color:var(--txt2);margin-bottom:4px"><span>Progress</span><span>${fMY(p.earned)} / ${fMY(p.target)}</span></div><div class="bar-t"><div class="bar-f ok" style="width:${pct}%;background:var(--${p.color})"></div></div></div>
    <div style="display:flex;gap:6px">
      <button class="timer-btn${run?' running':''}" onclick="toggleTimer(${p.id})" style="flex:1">${run?`⏸ <span id="ti-${p.id}">0:00</span>`:'▶ Start Timer'}</button>
      <button class="timer-btn" onclick="logH(${p.id})">+ Log</button>
    </div>
  </div>`}).join('')}
  </div>
  <div class="card"><div class="ct mb8">Earnings Breakdown</div><div class="cwrap-lg"><canvas id="c-earn"></canvas></div></div>`;
  setTimeout(()=>{const c=document.getElementById('c-earn');if(!c)return;charts.earn=mkChart(c,{type:'doughnut',data:{labels:D.projects.map(p=>p.name),datasets:[{data:D.projects.map(p=>p.earned),backgroundColor:D.projects.map(p=>colorMap[p.color]),borderWidth:0}]},options:{responsive:true,maintainAspectRatio:false,cutout:'65%',plugins:{legend:{position:'bottom',labels:{color:'#7A8BAA',font:{size:10},boxWidth:10,boxHeight:10,padding:8}},tooltip:{callbacks:{label:c=>fMY(c.raw)}}}}})},50);
}
function toggleTimer(id){
  if(activeTimers[id]){
    const el=Math.floor((Date.now()-activeTimers[id].start)/3600000*100)/100;
    const p=D.projects.find(x=>x.id===id);if(p){p.hours=parseFloat((p.hours+el).toFixed(2));p.earned=Math.round(p.hours*p.rate*1000)/1000}
    clearInterval(activeTimers[id].iv);delete activeTimers[id];save();rHustles();
  }else{
    const start=Date.now();const iv=setInterval(()=>{const e=document.getElementById('ti-'+id);if(e){const s=Math.floor((Date.now()-start)/1000);e.textContent=`${Math.floor(s/60)}:${String(s%60).padStart(2,'0')}`}},1000);
    activeTimers[id]={start,iv};const btn=document.querySelector(`#pc-${id} .timer-btn`);
    if(btn){btn.classList.add('running');btn.innerHTML=`⏸ <span id="ti-${id}">0:00</span>`}
  }
}
function logH(id){const h=parseFloat(prompt('Hours to log (e.g. 1.5):'));if(isNaN(h)||h<=0)return;const p=D.projects.find(x=>x.id===id);if(p){p.hours=parseFloat((p.hours+h).toFixed(2));p.earned=Math.round(p.hours*p.rate*1000)/1000;save();rHustles()}}

// ══════════════════════════════════════════════
// FOCUS MODE
// ══════════════════════════════════════════════
function rFocusPage(){
  document.getElementById('view-focus').innerHTML=`
  <div class="card" style="text-align:center;padding:32px;margin-bottom:16px">
    <div style="font-size:48px;margin-bottom:12px">⏱</div>
    <div class="sg" style="font-size:20px;font-weight:700;margin-bottom:6px">Focus Mode</div>
    <div style="color:var(--txt2);font-size:13px;margin-bottom:20px">Deep work sessions with Pomodoro timer. Zero distractions, maximum output.</div>
    <button class="btn btn-p" style="font-size:15px;padding:12px 28px" onclick="openFocus()">🚀 Launch Focus Session</button>
  </div>
  <div class="g3">
    <div class="sc teal"><div class="slbl">Sessions Today</div><div class="sv teal">${D.gamification.focusSessions||0}</div></div>
    <div class="sc gold"><div class="slbl">Total Sessions</div><div class="sv gold">${D.gamification.focusSessions||0}</div></div>
    <div class="sc pur"><div class="slbl">XP from Focus</div><div class="sv pur">${(D.gamification.focusSessions||0)*50}</div></div>
  </div>`;
}
function openFocus(){
  const overlay=document.getElementById('focus-overlay');overlay.classList.add('open');
  const sel=document.getElementById('focus-task-sel');if(sel){sel.innerHTML='<option value="">No specific task</option>'+D.tasks.filter(t=>!t.done).map(t=>`<option value="${t.id}">${esc(t.title)}</option>`).join('')}
  resetFocus(false);
}
function closeFocus(){document.getElementById('focus-overlay').classList.remove('open');if(focusInterval){clearInterval(focusInterval);focusInterval=null;focusRunning=false}}
function setFocusMode(work,brk,el){
  focusWorkMins=work;focusBreakMins=brk;focusIsBreak=false;
  document.querySelectorAll('.fmode').forEach(b=>b.classList.remove('on'));el.classList.add('on');
  resetFocus(false);
}
function resetFocus(keep=true){
  if(focusInterval){clearInterval(focusInterval);focusInterval=null}
  focusRunning=false;focusIsBreak=false;focusSecondsLeft=focusWorkMins*60;focusTotalSeconds=focusWorkMins*60;
  updateFocusDisplay();
  const btn=document.getElementById('focus-play-btn');if(btn)btn.innerHTML=`<svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor"><polygon points="5 3 19 12 5 21 5 3"/></svg>`;
  const done=document.getElementById('focus-completed');if(done)done.style.display='none';
}
function toggleFocus(){
  if(focusRunning){clearInterval(focusInterval);focusInterval=null;focusRunning=false;const btn=document.getElementById('focus-play-btn');if(btn)btn.innerHTML=`<svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor"><polygon points="5 3 19 12 5 21 5 3"/></svg>`}
  else{focusRunning=true;focusInterval=setInterval(tickFocus,1000);const btn=document.getElementById('focus-play-btn');if(btn)btn.innerHTML=`<svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/></svg>`}
}
function tickFocus(){
  focusSecondsLeft--;updateFocusDisplay();
  if(focusSecondsLeft<=0){
    clearInterval(focusInterval);focusInterval=null;focusRunning=false;
    if(!focusIsBreak){
      focusSessions++;D.gamification.focusSessions=(D.gamification.focusSessions||0)+1;
      addXP(50,'Focus session complete!');checkAchievements();save();
      const done=document.getElementById('focus-completed');if(done)done.style.display='block';
      notify('🎯 Focus session done! Time for a break.');
      setTimeout(()=>{focusIsBreak=true;focusSecondsLeft=focusBreakMins*60;focusTotalSeconds=focusBreakMins*60;updateFocusDisplay()},1500);
    }else{focusIsBreak=false;focusSecondsLeft=focusWorkMins*60;focusTotalSeconds=focusWorkMins*60;updateFocusDisplay();notify('💪 Break over! Ready to focus?')}
    const btn=document.getElementById('focus-play-btn');if(btn)btn.innerHTML=`<svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor"><polygon points="5 3 19 12 5 21 5 3"/></svg>`;
  }
}
function updateFocusDisplay(){
  const m=Math.floor(focusSecondsLeft/60);const s=focusSecondsLeft%60;
  const el=document.getElementById('focus-digits');if(el)el.textContent=`${m}:${String(s).padStart(2,'0')}`;
  const ph=document.getElementById('focus-phase');if(ph)ph.textContent=focusIsBreak?'BREAK TIME ☕':'FOCUS SESSION';
  const se=document.getElementById('focus-sess');if(se)se.textContent=`Session ${focusSessions+1}`;
  const ring=document.getElementById('focus-ring');if(ring){const prog=focusSecondsLeft/focusTotalSeconds;ring.style.strokeDashoffset=565*(1-prog)}
}
function skipFocusPhase(){focusSecondsLeft=0;tickFocus()}
function updateFocusTask(){const sel=document.getElementById('focus-task-sel');const lbl=document.getElementById('focus-task-label');if(!sel||!lbl)return;const id=parseInt(sel.value);const t=D.tasks.find(x=>x.id===id);lbl.textContent=t?`Focusing on: "${t.title}"`:'Select a task to focus on'}

// ══════════════════════════════════════════════
// VISION BOARD
// ══════════════════════════════════════════════
function rVision(){
  document.getElementById('view-vision').innerHTML=`
  <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:18px">
    <div><div class="sg" style="font-size:18px;font-weight:700">Your Vision Board</div><div style="font-size:12px;color:var(--txt2);margin-top:3px">Your dreams, goals, and future self</div></div>
    <button class="btn btn-p btn-sm" onclick="openModal('modal-vision')">+ Add Vision</button>
  </div>
  <div class="vision-grid">
    ${D.visions.map(v=>`
    <div class="vision-card" style="background:${/^linear-gradient\([#0-9a-zA-Z,\s.%()]+\)$/.test(v.bg)?v.bg:'var(--card)'}" onclick="editVision(${v.id})">
      <div class="vision-emoji">${safeEmoji(v.emoji)}</div>
      <div class="vision-content">
        <div class="vision-title">${esc(v.title)}</div>
        <div class="vision-sub">${esc(v.desc)}</div>
        ${v.deadline?`<div class="vision-sub" style="margin-top:3px">🎯 ${fD(v.deadline)}</div>`:''}
        ${v.progress?`<div class="vision-prog"><div class="vision-prog-fill" style="width:${v.progress}%"></div></div><div style="font-size:10px;color:rgba(255,255,255,.5);margin-top:4px">${v.progress}% there</div>`:''}
      </div>
    </div>`).join('')}
    <div class="vision-add" onclick="openModal('modal-vision')">
      <div class="vision-add-icon">✦</div>
      <div class="vision-add-label">Add new vision</div>
    </div>
  </div>
  <div class="card mt20" style="text-align:center;padding:24px;background:linear-gradient(135deg,rgba(16,212,168,.04),rgba(139,124,246,.04));border-color:rgba(16,212,168,.15)">
    <div style="font-size:14px;color:var(--txt2);font-style:italic;line-height:1.7" id="vision-quote">Loading your daily inspiration...</div>
  </div>`;
  loadQuote();
}
async function loadQuote(){
  const quotes=["The future belongs to those who believe in the beauty of their dreams. — Eleanor Roosevelt","You are never too old to set another goal or to dream a new dream. — C.S. Lewis","Success is not final, failure is not fatal: It is the courage to continue that counts. — Churchill","The only way to do great work is to love what you do. — Steve Jobs","Dream big, start small, act now. — Robin Sharma","Your future self is watching you right now through your memories. — Aubrey de Grey"];
  const q=quotes[Math.floor(Math.random()*quotes.length)];
  const el=document.getElementById('vision-quote');if(el)el.textContent='"'+q+'"';
}
function editVision(id){const v=D.visions.find(x=>x.id===id);if(!v)return;if(confirm(`Mark "${v.title}" progress?\nCurrent: ${v.progress||0}%`)){const pct=parseInt(prompt('New progress %:',v.progress||0));if(!isNaN(pct)){v.progress=Math.min(100,Math.max(0,pct));if(pct>=100)showAchToast('Vision Achieved!',v.title,'🎉');save();rVision()}}}

// ══════════════════════════════════════════════
// NOTES
// ══════════════════════════════════════════════
function rNotes(){
  document.getElementById('view-notes').innerHTML=`
  <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:16px">
    <div class="stitle" style="margin:0">Notes <span class="dim">${D.notes.length} notes</span></div>
    <button class="btn btn-p btn-sm" onclick="newNote()">+ New Note</button>
  </div>
  ${D.notes.length===0?`<div class="empty">No notes yet. Create your first one!</div>`:
  `<div class="notes-grid">${D.notes.map(n=>`
  <div class="note-card" onclick="openNote(${n.id})">
    <div class="nc-stripe" style="background:${NC_COLORS[n.color]||'var(--acc)'}"></div>
    <div class="nc-title">${esc(n.title||'Untitled')}</div>
    <div class="nc-body">${esc(n.body)}</div>
    <div class="nc-footer"><span>${new Date(n.updated).toLocaleDateString('en',{month:'short',day:'numeric'})}</span><span>${n.body.split(/\s+/).filter(Boolean).length}w</span></div>
  </div>`).join('')}</div>`}`;
}
function newNote(){const note={id:Date.now(),title:'',body:'',color:'teal',created:Date.now(),updated:Date.now()};D.notes.unshift(note);save();openNote(note.id)}
function openNote(id){
  const n=D.notes.find(x=>x.id===id);if(!n)return;
  editNoteId=id;noteCol=n.color||'teal';
  document.getElementById('ne-title').value=n.title;document.getElementById('ne-body').value=n.body;
  document.getElementById('ne-wc').textContent=wc(n.body)+' words';
  document.querySelectorAll('.nec').forEach(el=>el.classList.toggle('sel',el.dataset.c===noteCol));
  document.getElementById('note-editor').classList.add('open');
}
function closeNoteEd(){document.getElementById('note-editor').classList.remove('open');editNoteId=null;rNotes()}
function saveNote(){if(!editNoteId)return;const n=D.notes.find(x=>x.id===editNoteId);if(!n)return;n.title=document.getElementById('ne-title').value;n.body=document.getElementById('ne-body').value;n.color=noteCol;n.updated=Date.now();save();document.getElementById('ne-sv').textContent='Saved ✓';setTimeout(()=>{const e=document.getElementById('ne-sv');if(e)e.textContent='All saved'},2000)}
function delNote(){if(!editNoteId||!confirm('Delete this note?'))return;D.notes=D.notes.filter(n=>n.id!==editNoteId);save();closeNoteEd()}
function setNoteCol(el){noteCol=el.dataset.c;document.querySelectorAll('.nec').forEach(x=>x.classList.remove('sel'));el.classList.add('sel')}
function wc(t){return t.split(/\s+/).filter(Boolean).length}
let noteSvT=null;
document.getElementById('ne-body').addEventListener('input',function(){document.getElementById('ne-wc').textContent=wc(this.value)+' words';document.getElementById('ne-sv').textContent='Unsaved';clearTimeout(noteSvT);noteSvT=setTimeout(saveNote,1500)});
document.getElementById('ne-title').addEventListener('input',()=>{clearTimeout(noteSvT);noteSvT=setTimeout(saveNote,1500)});
async function aiNote(action){
  const body=document.getElementById('ne-body').value;const title=document.getElementById('ne-title').value;
  if(!body.trim()&&!title.trim()){alert('Add some content first');return}
  document.getElementById('ne-sv').textContent='AI working...';
  try{const res=await callAI(action==='expand'?`Expand these notes into detailed, well-structured content. Keep same tone:\n\nTitle: ${title}\n${body}`:`Summarize in 3-5 bullet points:\n${body}`);document.getElementById('ne-body').value=res;saveNote()}catch(e){document.getElementById('ne-sv').textContent=e instanceof NoKeyError?'Add a Claude key in Settings':'AI error'}
}

// ══════════════════════════════════════════════
// RECORDINGS
// ══════════════════════════════════════════════
function rRecordings(){
  document.getElementById('view-recordings').innerHTML=`
  <div class="rec-center">
    <div class="rec-timer" id="rec-t">0:00</div>
    <div class="rec-btn" id="rec-btn" onclick="toggleRec()">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="28" height="28"><path d="M12 1a3 3 0 00-3 3v8a3 3 0 006 0V4a3 3 0 00-3-3z"/><path d="M19 10v2a7 7 0 01-14 0v-2M12 19v4M8 23h8"/></svg>
    </div>
    <div id="rec-status" style="font-size:13px;color:var(--txt2)">Tap to start recording</div>
    <div class="rec-live" id="rec-live" style="display:none">Listening...</div>
  </div>
  <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px">
    <div class="stitle" style="margin:0">Recordings <span class="dim">${D.recordings.length}</span></div>
  </div>
  ${D.recordings.length===0?`<div class="empty">No recordings yet. Tap the mic!</div>`:
  D.recordings.map(r=>`<div class="rec-item">
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">
      <div><div style="font-weight:600;font-size:13.5px">${esc(r.title)}</div><div style="font-size:11px;color:var(--txt2);margin-top:2px">${new Date(r.date).toLocaleDateString('en',{month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'})} · ${r.duration} · ${r.words||0} words</div></div>
      <div style="display:flex;gap:5px">
        <button class="btn btn-g btn-sm" onclick="recToNote(${r.id})">→ Note</button>
        <button class="btn btn-danger btn-sm" onclick="delRec(${r.id})">×</button>
      </div>
    </div>
    ${r.transcript?`<div style="font-size:12.5px;color:var(--txt2);line-height:1.7">${esc(r.transcript.slice(0,200))}${r.transcript.length>200?'...':''}</div>`:'<div style="font-size:12px;color:var(--txt3);font-style:italic">No transcript available</div>'}
  </div>`).join('')}`;
}
async function toggleRec(){
  if(mediaRec&&mediaRec.state==='recording'){stopRec();return}
  try{
    recStream=await navigator.mediaDevices.getUserMedia({audio:true});
    mediaRec=new MediaRecorder(recStream);recChunks=[];liveTranscript='';recSecs=0;
    mediaRec.ondataavailable=e=>{if(e.data.size>0)recChunks.push(e.data)};
    mediaRec.onstop=saveRec;mediaRec.start(100);
    document.getElementById('rec-btn').classList.add('rec');
    document.getElementById('rec-status').textContent='Recording... tap to stop';
    document.getElementById('rec-live').style.display='block';
    recTimer=setInterval(()=>{recSecs++;const m=Math.floor(recSecs/60);const e=document.getElementById('rec-t');if(e)e.textContent=`${m}:${String(recSecs%60).padStart(2,'0')}`;},1000);
    try{const SR=window.SpeechRecognition||window.webkitSpeechRecognition;if(SR){recognition=new SR();recognition.continuous=true;recognition.interimResults=true;recognition.onresult=e=>{let interim='';for(let i=e.resultIndex;i<e.results.length;i++){if(e.results[i].isFinal)liveTranscript+=e.results[i][0].transcript+' ';else interim+=e.results[i][0].transcript}const el=document.getElementById('rec-live');if(el)el.textContent=liveTranscript+interim||'Listening...'};recognition.onerror=()=>{};recognition.start()}}catch(e){}
  }catch(e){alert('Microphone access denied. Please allow microphone access.')}
}
function stopRec(){
  if(mediaRec&&mediaRec.state==='recording')mediaRec.stop();
  if(recStream)recStream.getTracks().forEach(t=>t.stop());
  if(recTimer)clearInterval(recTimer);
  if(recognition)try{recognition.stop()}catch(e){}
  document.getElementById('rec-btn').classList.remove('rec');
  document.getElementById('rec-status').textContent='Saving...';
}
function saveRec(){
  const dur=`${Math.floor(recSecs/60)}:${String(recSecs%60).padStart(2,'0')}`;
  D.recordings.unshift({id:Date.now(),title:'Recording '+new Date().toLocaleDateString('en',{month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'}),duration:dur,transcript:liveTranscript.trim(),date:Date.now(),words:liveTranscript.split(/\s+/).filter(Boolean).length});
  save();rRecordings();document.getElementById('rec-status').textContent='Saved! Tap to record again';document.getElementById('rec-t').textContent='0:00';
  document.getElementById('rec-live').style.display='none';
}
function delRec(id){if(!confirm('Delete?'))return;D.recordings=D.recordings.filter(r=>r.id!==id);save();rRecordings()}
function recToNote(id){const r=D.recordings.find(x=>x.id===id);if(!r)return;D.notes.unshift({id:Date.now(),title:r.title,body:r.transcript||'',color:'pur',created:Date.now(),updated:Date.now()});save();nav('notes')}

// ══════════════════════════════════════════════
// SOCIAL
// ══════════════════════════════════════════════
function rSocial(){
  const userXP=D.gamification.xp||0;const userLv=getLevel(userXP);
  const friends=[
    {name:'Sarah K.',initials:'SK',xp:userXP+Math.floor(Math.random()*500),color:'#8B7CF6'},
    {name:'Raj M.',initials:'RM',xp:userXP-Math.floor(Math.random()*300),color:'#F5C84A'},
    {name:'Lin Z.',initials:'LZ',xp:userXP+Math.floor(Math.random()*1200),color:'#FF7B6E'},
    {name:'Amir H.',initials:'AH',xp:userXP-Math.floor(Math.random()*800),color:'#4E9EF5'},
    {name:esc(SESSION.name)+' (You)',initials:esc(document.getElementById('sb-av').textContent),xp:userXP,color:'#10D4A8',isMe:true},
  ].sort((a,b)=>b.xp-a.xp);
  document.getElementById('view-social').innerHTML=`
  <div class="g2 mb20" style="align-items:start">
    <div>
      <div class="stitle">🏆 Weekly Leaderboard</div>
      <div class="card">
        ${friends.map((f,i)=>{const rank=['gold','silver','bronze'][i]||'';return`<div class="leaderboard-item${f.isMe?' isMe':''}">
          <div class="lb-rank ${rank}">${i+1}</div>
          <div class="lb-av" style="background:${f.color}22;color:${f.color}">${f.initials}</div>
          <div class="lb-info"><div class="lb-name${f.isMe?' text-teal':''}">${f.name}</div><div style="font-size:11px;color:var(--txt2)">Level ${getLevel(f.xp)} · ${getRank(f.xp)}</div></div>
          <div class="lb-xp">${f.xp.toLocaleString()} XP</div>
        </div>`}).join('')}
      </div>
    </div>
    <div>
      <div class="stitle">🎯 Share Your Progress</div>
      <div class="card mb16" style="text-align:center;padding:24px">
        <div style="font-size:36px;margin-bottom:12px">${esc(document.getElementById('sb-av').textContent)}</div>
        <div class="sg" style="font-size:20px;font-weight:700">${esc(SESSION.name)}</div>
        <div style="font-size:13px;color:var(--txt2);margin-top:4px">${getRank(userXP)} · Level ${userLv}</div>
        <div style="margin:16px 0;background:var(--surf);border-radius:10px;padding:14px">
          <div class="g3">
            <div><div class="sg" style="font-size:18px;font-weight:700;color:var(--acc)">${D.gamification.streak||0}</div><div style="font-size:10px;color:var(--txt2)">Day Streak</div></div>
            <div><div class="sg" style="font-size:18px;font-weight:700;color:var(--gold)">${D.gamification.tasksCompleted||0}</div><div style="font-size:10px;color:var(--txt2)">Tasks Done</div></div>
            <div><div class="sg" style="font-size:18px;font-weight:700;color:var(--pur)">${D.gamification.habitsCompleted||0}</div><div style="font-size:10px;color:var(--txt2)">Habits Done</div></div>
          </div>
        </div>
        <button class="btn btn-p" style="width:100%" onclick="shareProgress()">📤 Share Progress Card</button>
      </div>
      <div class="stitle">🏅 Your Achievements</div>
      <div class="card">
        ${(D.gamification.achievements||[]).length===0?`<div class="empty" style="padding:16px">Complete tasks and habits to earn achievements!</div>`:(D.gamification.achievements||[]).map(id=>{const data={first_task:['✅','First Step','Complete your first task'],task_10:['💪','Getting Things Done','Complete 10 tasks'],habit_7:['🔥','Week Warrior','7-day habit streak'],habit_30:['⚡','Iron Will','30-day habit streak'],focus_5:['🎯','In The Zone','5 focus sessions'],xp_1000:['⭐','Rising Star','Earn 1,000 XP'],xp_5000:['🚀','Astro Elite','Earn 5,000 XP']}[id]||['🏆',id,''];return`<div style="display:flex;align-items:center;gap:12px;padding:10px 0;border-bottom:1px solid var(--bord)"><div style="font-size:24px">${data[0]}</div><div><div style="font-size:13px;font-weight:600">${data[1]}</div><div style="font-size:11px;color:var(--txt2)">${data[2]}</div></div></div>`}).join('')}
      </div>
    </div>
  </div>`;
}
function shareProgress(){
  const text=`I'm Level ${getLevel(D.gamification.xp||0)} on Astro with a ${D.gamification.streak||0}-day streak! 🚀 ${D.gamification.xp||0} XP earned. Building better habits daily with Astro ✦`;
  shareText('My Astro Progress',text);
}

// ══════════════════════════════════════════════
// AI CHAT
// ══════════════════════════════════════════════
function rAIChat(){
  document.getElementById('view-aichat').innerHTML=`
  <div style="max-width:660px;margin:0 auto">
    <div class="card mb16" style="text-align:center;padding:28px;background:linear-gradient(135deg,rgba(16,212,168,.05),rgba(139,124,246,.04));border-color:rgba(16,212,168,.15)">
      <div style="font-size:32px;margin-bottom:10px">✦</div>
      <div class="sg" style="font-size:18px;font-weight:700;margin-bottom:6px">Astro AI</div>
      <div style="color:var(--txt2);font-size:13px;line-height:1.7">Your personal AI that knows your tasks, habits, finances, and goals. Ask anything.</div>
      <button class="btn btn-p mt12" onclick="toggleChat()" style="font-size:14px;padding:10px 24px">Open Chat →</button>
    </div>
    <div class="g2">
      ${[['Plan my day','What should I focus on today based on my tasks and energy?'],['Burnout check','Am I showing signs of burnout? Check my tasks, habits, and mood.'],['Financial insight','How am I doing financially? Give me specific advice.'],['Habit coaching','Which habit should I build next based on my goals?'],['Side hustle strategy','Which project should I invest more time in?'],['Motivation','Give me personalised motivation based on my progress.']].map(([l,q])=>`<div class="card" style="cursor:pointer;transition:.15s" onclick="chatAndOpen(${JSON.stringify(q).replace(/"/g,'&quot;')})" onmouseover="this.style.borderColor='var(--acc)'" onmouseout="this.style.borderColor='var(--bord)'"><div style="font-family:'Space Grotesk',sans-serif;font-size:13px;font-weight:600;margin-bottom:4px">${l}</div><div style="font-size:11.5px;color:var(--txt2);line-height:1.5">${q}</div></div>`).join('')}
    </div>
  </div>`;
}
function toggleChat(){document.getElementById('chat-panel').classList.toggle('open');if(document.getElementById('chat-panel').classList.contains('open')&&document.getElementById('chat-msgs').children.length===0)appendMsg('ai','Hi! I\'m Astro AI ✦ I can see all your tasks, habits, finances, and goals. What would you like to explore?')}
function chatAndOpen(msg){toggleChat();setTimeout(()=>sendToChat(msg),150)}
function useSug(btn){sendToChat(btn.textContent);document.getElementById('cp-sugs').style.display='none'}
function sendToChat(msg){document.getElementById('chat-in').value=msg;sendChat()}
async function sendChat(){
  const inp=document.getElementById('chat-in');const msg=inp.value.trim();if(!msg)return;
  inp.value='';autoR(inp);
  chatHist.push({role:'user',content:msg});
  appendMsg('user',esc(msg));
  const tid='t'+Date.now();appendMsg('ai','<span class="typing"><span></span><span></span><span></span></span>',tid,true);
  try{
    const ctx=buildCtx();
    const system=`You are Astro AI, a smart personal productivity and financial coach inside the Astro app. Today is ${TDS}; amounts are in Kuwaiti dinars (KWD, 3 decimals). The user lives in Kuwait. The user's current data:\n${ctx}\n\nBe helpful, specific, and encouraging. Reference their actual data. Keep responses concise (2-4 sentences unless asked for more). If they ask you to plan their day, create a specific schedule based on their tasks. Plain text; **bold** is fine.`;
    const reply=await askClaude(system,chatHist.slice(-20));
    const el=document.getElementById(tid);if(el){el.querySelector('.cbub').innerHTML=esc(reply).replace(/\n/g,'<br>').replace(/\*\*(.*?)\*\*/g,'<strong>$1</strong>');el.querySelector('.cbub').classList.remove('typing')}
    chatHist.push({role:'assistant',content:reply});D.chatHistory=chatHist.slice(-40);save();
  }catch(e){chatHist.pop();const el=document.getElementById(tid);if(el){const b=el.querySelector('.cbub');b.classList.remove('typing');b.textContent=aiErrorMessage(e)}}
  scrollChat();
}
function appendMsg(role,html,id,isTyping=false){
  const msgs=document.getElementById('chat-msgs');if(!msgs)return;
  const div=document.createElement('div');div.className=`cmsg ${role}`;if(id)div.id=id;
  div.innerHTML=`<div class="cav">${role==='ai'?'✦':'Me'}</div><div class="cbub${isTyping?' typing':''}">${html}</div>`;
  msgs.appendChild(div);scrollChat();
}
function scrollChat(){const m=document.getElementById('chat-msgs');if(m)m.scrollTop=m.scrollHeight}
function buildCtx(){
  return`Tasks: ${getPending().length} pending, ${getTodayT().length} due today, ${D.tasks.filter(t=>t.priority==='high'&&!t.done).length} high priority, ${D.tasks.filter(t=>!t.done&&isOD(t.due)).length} overdue
Habits: ${todayHabitsDone()}/${D.habits.length} done today, best streak: ${Math.max(0,...D.habits.map(h=>h.streak||0))}, individual streaks: ${D.habits.map(h=>`${h.name}(${h.streak||0})`).join(', ')}
Finance: ${fMY(getInc())} income, ${fMY(getExp())} expenses, ${getSR()}% savings rate this month
Side Hustles: ${D.projects.length} projects, ${fMY(getTE())} total earned
Mood today: ${todayMood?getMoodLabel(todayMood):'not logged'}
XP: ${D.gamification.xp||0} (Level ${getLevel(D.gamification.xp||0)}, ${getRank(D.gamification.xp||0)}), ${D.gamification.streak||0} day streak
Overdue tasks: ${D.tasks.filter(t=>!t.done&&isOD(t.due)).map(t=>t.title).slice(0,3).join(', ')||'none'}
Today's tasks: ${getTodayT().slice(0,3).map(t=>t.title).join(', ')||'none'}`;
}
function autoR(el){el.style.height='auto';el.style.height=Math.min(el.scrollHeight,90)+'px'}

// ══════════════════════════════════════════════
// NOTIFICATIONS
// ══════════════════════════════════════════════
const canNotify=()=>typeof Notification!=='undefined';
function notify(title,body){try{if(canNotify()&&Notification.permission==='granted')new Notification(title,body?{body}:undefined)}catch(e){}}
function reqNotif(){if(!canNotify()){alert('In-app reminders are on. System notifications are not available here.');return}Notification.requestPermission().then(p=>alert(p==='granted'?'Notifications enabled!':'Permission denied'))}
function schedNotifs(){
  const newN=[];
  D.tasks.filter(t=>!t.done&&t.due).forEach(t=>{
    const due=new Date(t.due+'T23:59:59');const diff=(due-new Date())/3600000;
    const key='t-od-'+t.id;
    if(diff<0&&diff>-24){if(!D.notifications.find(n=>n.key===key)){newN.push({id:Date.now()+Math.random(),key,type:'overdue',title:'Overdue Task',body:t.title,icon:'⚠️',read:false,time:Date.now()});notify('⚠️ Overdue: '+t.title,'Due '+fD(t.due))}}
    else if(diff>0&&diff<24){const k2='t-td-'+t.id;if(!D.notifications.find(n=>n.key===k2))newN.push({id:Date.now()+Math.random(),key:k2,type:'today',title:'Due Today',body:t.title,icon:'📌',read:false,time:Date.now()})}
  });
  D.habits.filter(h=>!h.log||!h.log[TDS]).forEach(h=>{const k='h-'+h.id+'-'+TDS;if(!D.notifications.find(n=>n.key===k))newN.push({id:Date.now()+Math.random(),key:k,type:'habit',title:'Habit Reminder',body:'Don\'t break your streak: '+h.name,icon:'🔥',read:false,time:Date.now()})});
  if(newN.length>0){D.notifications=[...newN,...D.notifications].slice(0,50);save();updateBadges();renderNP()}
}
function toggleNP(){const p=document.getElementById('np');p.classList.toggle('open');if(p.classList.contains('open')){renderNP();D.notifications.forEach(n=>n.read=true);save();updateBadges()}}
function clearNotifs(){D.notifications=[];save();updateBadges();renderNP()}
function renderNP(){const l=document.getElementById('nlist');if(!l)return;if(D.notifications.length===0){l.innerHTML=`<div class="np-empty">No notifications</div>`;return}l.innerHTML=D.notifications.slice(0,20).map(n=>`<div class="ni-item${!n.read?' unr':''}"><div class="ni-ico" style="background:${n.type==='overdue'?'rgba(255,107,107,.12)':n.type==='habit'?'var(--gold-bg)':'var(--acc-bg)'}">${n.icon}</div><div><div class="ni-title">${esc(n.title)}</div><div class="ni-sub">${esc(n.body)}</div><div class="ni-time">${new Date(n.time).toLocaleTimeString('en',{hour:'2-digit',minute:'2-digit'})}</div></div></div>`).join('')}
document.addEventListener('click',e=>{const p=document.getElementById('np'),nb=document.getElementById('nb-notif');if(p&&p.classList.contains('open')&&!p.contains(e.target)&&nb&&!nb.contains(e.target))p.classList.remove('open')});

// ══════════════════════════════════════════════
// MODALS & FORMS
// ══════════════════════════════════════════════
function openModal(id){document.getElementById(id).classList.add('open')}
function closeModal(id){document.getElementById(id).classList.remove('open')}
document.querySelectorAll('.modal-ov').forEach(m=>m.addEventListener('click',e=>{if(e.target===m)m.classList.remove('open')}));
function submitTask(){const ti=document.getElementById('nt-ti').value.trim();if(!ti)return;D.tasks.unshift({id:Date.now(),title:ti,priority:document.getElementById('nt-pr').value,tag:document.getElementById('nt-tg').value,due:document.getElementById('nt-du').value||TDS,done:false,stage:document.getElementById('nt-st').value});save();closeModal('modal-task');renderView(CView);updateBadges();schedNotifs();document.getElementById('nt-ti').value=''}
function submitTx(){const d=document.getElementById('ntx-d').value.trim();const a=parseFloat(document.getElementById('ntx-a').value);if(!d||isNaN(a)||a<=0)return;const t=document.getElementById('ntx-t').value;D.transactions.unshift({id:Date.now(),desc:d,amount:t==='expense'?-a:a,category:document.getElementById('ntx-c').value,date:TDS,type:t});save();closeModal('modal-tx');renderView(CView);document.getElementById('ntx-d').value='';document.getElementById('ntx-a').value=''}
function submitProj(){const n=document.getElementById('np-n').value.trim();if(!n)return;D.projects.push({id:Date.now(),name:n,client:document.getElementById('np-c').value.trim()||'Personal',rate:parseFloat(document.getElementById('np-r').value)||10,hours:0,status:'active',earned:0,target:parseFloat(document.getElementById('np-tg').value)||500,color:COLS[D.projects.length%COLS.length]});save();closeModal('modal-proj');rHustles();document.getElementById('np-n').value='';document.getElementById('np-c').value=''}
function submitVision(){const t=document.getElementById('nv-t').value.trim();if(!t)return;D.visions.push({id:Date.now(),title:t,desc:document.getElementById('nv-d').value,emoji:document.getElementById('nv-e').value||'⭐',bg:document.getElementById('nv-c').value,deadline:document.getElementById('nv-dt').value,progress:0});save();closeModal('modal-vision');rVision();document.getElementById('nv-t').value=''}

// ══════════════════════════════════════════════
// SETTINGS / THEME
// ══════════════════════════════════════════════
function applySettings(){const a=(D.settings&&D.settings.accent)||'teal';if(a==='teal')document.body.removeAttribute('data-accent');else document.body.setAttribute('data-accent',a);document.querySelectorAll('.theme-dot').forEach(d=>d.classList.toggle('sel',d.dataset.accent===a))}
function setAccent(el){
  const accent=el.dataset.accent;document.body.setAttribute('data-accent',accent);
  document.querySelectorAll('.theme-dot').forEach(d=>d.classList.toggle('sel',d.dataset.accent===accent));
  D.settings=D.settings||{};D.settings.accent=accent;save();
}
function exportData(){exportFile('astro-backup-'+TDS+'.json',JSON.stringify(D,null,2)).catch(e=>alert('Export failed: '+e.message))}

// ══════════════════════════════════════════════
// AI API
// ══════════════════════════════════════════════
async function callAI(prompt){return askClaude('You are Astro AI, a concise productivity assistant inside the Astro app.',[{role:'user',content:prompt}])}

// ══════════════════════════════════════════════
// STREAK
// ══════════════════════════════════════════════
function updateStreak(){
  const g=D.gamification;const last=g.lastActive;const yesterday=sD(1);
  if(last===yesterday){g.streak=(g.streak||0)+1}else if(last!==TDS){g.streak=1}
  g.lastActive=TDS;save();
}

// ══════════════════════════════════════════════
// INIT
// ══════════════════════════════════════════════
function initApp(){
  const now=new Date();document.getElementById('nt-du').value=TDS;
  updateStreak();updateXPBar();updateBadges();schedNotifs();
  applySettings();setSyncStatus(SESSION.local?'local':'syncing');
  if(D.chatHistory)chatHist=D.chatHistory;
  nav('dashboard');
  setInterval(schedNotifs,5*60*1000);
  setInterval(checkAchievements,30*1000);

}
// ══════════════════════════════════════════════
// SETTINGS: AI KEY
// ══════════════════════════════════════════════
function openSettings(){
  const i=document.getElementById('set-aikey');if(i)i.value=getAIKey()?'••••••••'+getAIKey().slice(-4):'';
  const acct=document.getElementById('set-account');
  if(acct)acct.textContent=SESSION?.local?'Offline mode: data stays on this device only.':`Signed in as ${SESSION?.email||''}. Synced with Firebase.`;
  openModal('modal-settings');
}
function saveAIKey(){
  const i=document.getElementById('set-aikey');const v=(i.value||'').trim();
  if(v.startsWith('••••'))return closeModal('modal-settings');
  setAIKey(v);aiSugs=[];
  document.getElementById('set-aimsg').textContent=v?'Saved on this device.':'Key removed.';
}

// ══════════════════════════════════════════════
// BOOT
// ══════════════════════════════════════════════
// Inline onclick="..." attributes need these on window (this file is an ES module).
Object.assign(window,{aiNote,approveSug,autoR,chatAndOpen,checkHabit,clearNotifs,closeFocus,closeModal,closeNoteEd,delNote,delRec,delTask,demoLogin,dismissSug,doLogin,doReg,editVision,exportData,logH,logMood,logout,moveTask,nav,newNote,openFocus,openModal,openNote,qaTask,quickCheckHabit,recToNote,reqNotif,resetFocus,saveNote,sendChat,setAccent,setFocusMode,setNoteCol,setTF,setTV,shareProgress,skipFocusPhase,submitHabit,submitProj,submitTask,submitTx,submitVision,switchAuth,toggleChat,toggleFocus,toggleNP,toggleRec,toggleTask,toggleTimer,updateFocusTask,useSug,forgotPw,openSettings,saveAIKey});

function showAuth(){document.getElementById('boot').style.display='none';document.getElementById('auth').style.display='flex'}
['l-u','l-p'].forEach(id=>document.getElementById(id).addEventListener('keydown',e=>{if(e.key==='Enter')doLogin()}));
document.getElementById('r-p').addEventListener('keydown',e=>{if(e.key==='Enter')doReg()});
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden'&&SESSION&&!SESSION.local)cloud.flush().catch(()=>{})});

let started=false;
let mode=null;try{mode=localStorage.getItem(MODE_KEY)}catch{}
if(mode==='local'){started=true;document.getElementById('boot').style.display='none';demoLogin()}
else{
  // If Firebase can't answer (no network on first run), show the sign-in screen anyway.
  const fallback=setTimeout(()=>{if(!started)showAuth()},6000);
  cloud.watchAuth(user=>{
    if(user&&!started){
      started=true;clearTimeout(fallback);document.getElementById('boot').style.display='none';
      startApp({uid:user.uid,name:user.displayName||pendingName||(user.email||'').split('@')[0],email:user.email,local:false});
    }else if(!user&&!started){clearTimeout(fallback);showAuth()}
  });
}
