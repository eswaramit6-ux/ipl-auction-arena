import React,{useEffect,useMemo,useState}from'react';
import{supabase,configured}from'./supabase';
import{Trophy,Users,Gavel,Wallet,Copy,Plus,LogIn,Play,Pause,ArrowUp,RefreshCw,ShieldCheck}from'lucide-react';

const TEAMS=['CSK','MI','RCB','KKR','SRH','RR','PBKS','DC','GT','LSG'];
const COLORS={CSK:'#f6c445',MI:'#3b82f6',RCB:'#ef4444',KKR:'#a78bfa',SRH:'#fb923c',RR:'#f472b6',PBKS:'#dc2626',DC:'#60a5fa',GT:'#34d399',LSG:'#22d3ee'};
const NAMES=['punith','gowtham','rajesh','tharun','sri vardhan','manideep','chandra','yuvan','manas','praveen','ch vinay','pradeep','sai karthik','vishnu','jayendra','nithin','uma mahesh','dinesh','sudwin','harsha','deekshith','vardhan','krishna vamsi','varun','ashok','vishal','sameer','sravan','chiru','d vinay','vamsi','amit','naveen','karthik','sandeep','raju','bharath','kalyan','ali'];
const money=n=>'₹'+Number(n||0).toFixed(2)+' Cr';
const initials=s=>s?.split(' ').map(x=>x[0]).join('').slice(0,2).toUpperCase()||'??';
function App(){
 const [page,setPage]=useState('home'),[room,setRoom]=useState(null),[participant,setParticipant]=useState(null),[lots,setLots]=useState([]),[members,setMembers]=useState([]),[teams,setTeams]=useState([]),[name,setName]=useState(''),[roomCode,setRoomCode]=useState(new URLSearchParams(location.search).get('room')||''),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
 const [host,setHost]=useState(false),[bidInput,setBidInput]=useState(''),[timer,setTimer]=useState(20);
 const currentLot=lots.find(x=>x.status==='LIVE')||lots.find(x=>x.status==='UPCOMING');
 const myTeam=teams.find(t=>t.code===participant?.team_code);
 const isHost=host&&participant?.role==='HOST';
 const refresh=async(code=room?.code)=>{
  if(!supabase||!code)return;
  const [{data:r},{data:p},{data:l},{data:t}]=await Promise.all([
   supabase.from('rooms').select('*').eq('code',code).single(),
   supabase.from('participants').select('*').eq('room_code',code).order('created_at'),
   supabase.from('lots').select('*').eq('room_code',code).order('lot_number'),
   supabase.from('team_state').select('*').eq('room_code',code).order('team_code')]);
  if(r)setRoom(r);setMembers(p||[]);setLots(l||[]);setTeams(t||[]);
 };
 useEffect(()=>{if(!room?.code||!supabase)return;refresh(room.code);const ch=supabase.channel('room-'+room.code).on('postgres_changes',{event:'*',schema:'public',table:'rooms',filter:'code=eq.'+room.code},()=>refresh()).on('postgres_changes',{event:'*',schema:'public',table:'participants',filter:'room_code=eq.'+room.code},()=>refresh()).on('postgres_changes',{event:'*',schema:'public',table:'lots',filter:'room_code=eq.'+room.code},()=>refresh()).on('postgres_changes',{event:'*',schema:'public',table:'team_state',filter:'room_code=eq.'+room.code},()=>refresh()).subscribe();return()=>supabase.removeChannel(ch)},[room?.code]);
 useEffect(()=>{if(!currentLot||currentLot.status!=='LIVE'||!room?.ends_at)return;const tick=()=>{const s=Math.max(0,Math.ceil((new Date(room.ends_at).getTime()-Date.now())/1000));setTimer(s)};tick();const id=setInterval(tick,500);return()=>clearInterval(id)},[room?.ends_at,currentLot?.id,currentLot?.status]);
 const run=async fn=>{setBusy(true);setError('');setNotice('');try{await fn()}catch(e){setError(e.message||'Something went wrong')}finally{setBusy(false)}};
 const createRoom=()=>run(async()=>{
  if(!name.trim())throw Error('Enter your display name first.');
  const code=Math.random().toString(36).slice(2,8).toUpperCase();
  const {data:r,error:e}=await supabase.from('rooms').insert({code,host_name:name.trim(),status:'LOBBY',purse:120,base_bid:0.20,bid_increment:0.20}).select().single();if(e)throw e;
  const {data:p,error:pe}=await supabase.from('participants').insert({room_code:code,display_name:name.trim(),role:'HOST'}).select().single();if(pe)throw pe;
  const {error:te}=await supabase.from('team_state').insert(TEAMS.map(team_code=>({room_code:code,team_code,purse:120,players:0})));if(te)throw te;
  const {error:le}=await supabase.from('lots').insert(NAMES.map((player_name,i)=>({room_code:code,lot_number:i+1,player_name,status:'UPCOMING',base_price:0.20,current_bid:0,category:'Uncapped'})));if(le)throw le;
  setRoom(r);setParticipant(p);setHost(true);setPage('room');history.replaceState({},'', '?room='+code);
 });
 const joinRoom=()=>run(async()=>{
  if(!name.trim()||!roomCode.trim())throw Error('Enter your name and room code.');
  const {data:r,error:e}=await supabase.from('rooms').select('*').eq('code',roomCode.trim().toUpperCase()).single();if(e)throw Error('Room not found. Check the invite code.');
  const {data:p,error:pe}=await supabase.from('participants').insert({room_code:r.code,display_name:name.trim(),role:'PLAYER'}).select().single();if(pe)throw pe;
  setRoom(r);setParticipant(p);setHost(false);setPage('room');history.replaceState({},'', '?room='+r.code);
 });
 const chooseTeam=code=>run(async()=>{
  const {data,error:e}=await supabase.rpc('choose_team',{p_participant_id:participant.id,p_team_code:code});if(e)throw e;setParticipant(data);setNotice('You joined '+code);await refresh();
 });
 const startAuction=()=>run(async()=>{const {error:e}=await supabase.rpc('start_auction',{p_room_code:room.code,p_host_id:participant.id});if(e)throw e;await refresh()});
 const placeBid=()=>run(async()=>{
  const amount=Number(bidInput);if(!amount)throw Error('Enter a bid amount.');
  const {error:e}=await supabase.rpc('place_bid',{p_lot_id:currentLot.id,p_participant_id:participant.id,p_amount:amount});if(e)throw e;setBidInput('');await refresh();
 });
 const closeLot=sold=>run(async()=>{const {error:e}=await supabase.rpc('close_lot',{p_lot_id:currentLot.id,p_host_id:participant.id,p_sold:sold});if(e)throw e;await refresh()});
 const nextLot=()=>run(async()=>{const {error:e}=await supabase.rpc('next_lot',{p_room_code:room.code,p_host_id:participant.id});if(e)throw e;await refresh()});
 const copyLink=()=>{navigator.clipboard.writeText(location.href);setNotice('Invite link copied!')};
 if(!configured)return <main className="setup"><div className="brand"><Trophy/> IPL AUCTION ARENA</div><div className="panel"><h1>One last setup step</h1><p>Connect your free Supabase project so everyone can join the same live auction.</p><ol><li>Create a project at <a href="https://supabase.com" target="_blank">supabase.com</a>.</li><li>Open SQL Editor and run <code>supabase/schema.sql</code> from this project.</li><li>Copy Project URL and anon/public key into Vercel environment variables:</li></ol><pre>VITE_SUPABASE_URL=...{ '\n' }VITE_SUPABASE_ANON_KEY=...</pre><p>Then redeploy on Vercel. Full instructions are in README.md.</p></div></main>;
 if(page==='home')return <main className="hero"><nav><div className="brand"><Trophy/> IPL AUCTION ARENA</div><span className="season">2026 • PRIVATE LEAGUE</span></nav><section className="heroGrid"><div><div className="eyebrow">YOUR LEAGUE. YOUR AUCTION.</div><h1>Build your<br/><em>dream squad.</em></h1><p className="lead">Host a live IPL-style auction with your friends. Every bid, purse and squad updates for everyone in real time.</p><div className="features"><span><Users/> Multiplayer rooms</span><span><Gavel/> Live bidding</span><span><Wallet/> ₹120 Cr purse</span></div></div><div className="panel launch"><h2>Enter the auction</h2><label>Your display name</label><input value={name} onChange={e=>setName(e.target.value)} placeholder="e.g. Amit"/><button className="primary" disabled={busy} onClick={createRoom}><Plus/> Create new room</button><div className="or">OR JOIN YOUR FRIENDS</div><label>Room code</label><input value={roomCode} onChange={e=>setRoomCode(e.target.value.toUpperCase())} placeholder="6-character code" maxLength={6}/><button className="secondary" disabled={busy} onClick={joinRoom}><LogIn/> Join room</button>{error&&<p className="error">{error}</p>}</div></section><footer>Built for friendly competition • 10 franchises • 39 custom players</footer></main>;
 return <main className="room"><header><div className="brand"><Trophy/> IPL AUCTION ARENA</div><div className="roomTools"><span className="roomcode">ROOM {room?.code}</span><button className="smallbtn" onClick={copyLink}><Copy/> Copy invite link</button></div></header>
 <div className="roomTitle"><div><div className="eyebrow">{room?.status==='LIVE'?'AUCTION IN PROGRESS':'WAITING ROOM'}</div><h1>{room?.status==='LIVE'?'The auction floor':'Welcome to the auction'}</h1><p>{members.length} participants · Share the link to invite your friends</p></div><div className="status"><i/> {room?.status||'LOBBY'}</div></div>
 {error&&<div className="alert">{error}</div>}{notice&&<div className="notice">{notice}</div>}
 {room?.status==='LOBBY'&&<section className="lobby panel"><div><h2>Choose your franchise</h2><p>Each participant can manage one team. Teams are first-come, first-served.</p><div className="teamGrid">{TEAMS.map(t=><button key={t} className={'teamPick '+(participant?.team_code===t?'selected':'')} style={{'--team':COLORS[t]}} disabled={members.some(m=>m.team_code===t&&m.id!==participant?.id)} onClick={()=>chooseTeam(t)}>{t}<small>{members.some(m=>m.team_code===t&&m.id!==participant?.id)?'TAKEN':'AVAILABLE'}</small></button>)}</div></div><aside><h3>In the room <span>{members.length}</span></h3>{members.map(m=><div className="member" key={m.id}><b>{initials(m.display_name)}</b><span>{m.display_name}{m.role==='HOST'?' (Host)':''}</span><strong>{m.team_code||'Choosing team'}</strong></div>)}{isHost&&<button className="primary" disabled={busy||members.length<2} onClick={startAuction}><Play/> Start auction</button>}{isHost&&members.length<2&&<small>At least 2 participants required to start.</small>}</aside></section>}
 {room?.status!=='LOBBY'&&<><section className="auctionGrid"><div className="panel playerPanel"><div className="lotTop"><span>LOT {currentLot?.lot_number||'—'} / {lots.length}</span><span className="livePill">{currentLot?.status==='LIVE'?'● LIVE AUCTION':currentLot?.status||'COMPLETED'}</span></div><div className="playerAvatar">{initials(currentLot?.player_name||'IPL')}</div><h2>{currentLot?.player_name||'Auction complete'}</h2><p>Player auction · {currentLot?.category||'Squad selection'}</p><div className="bidPrice"><small>CURRENT BID</small><strong>{money(currentLot?.current_bid||currentLot?.base_price||0)}</strong><span>{currentLot?.highest_bidder_name?'Leading: '+currentLot.highest_bidder_name:'Opening price'}</span></div>{currentLot?.status==='LIVE'&&<div className="timer"><div className="timerRing">{timer}</div><span>SECONDS LEFT</span></div>}{currentLot?.status==='LIVE'&&<div className="bidControls"><input type="number" min="0.2" step="0.2" value={bidInput} onChange={e=>setBidInput(e.target.value)} placeholder="Bid in Cr"/><button className="primary" disabled={busy||!participant?.team_code} onClick={placeBid}><ArrowUp/> Place bid</button></div>}{isHost&&currentLot?.status==='LIVE'&&<div className="hostActions"><button className="secondary" onClick={()=>closeLot(true)}>Sell to highest bidder</button><button className="ghost" onClick={()=>closeLot(false)}>Unsold</button></div>}{isHost&&room?.status==='LIVE'&&<button className="primary next" disabled={busy} onClick={nextLot}><Play/> Next player</button>}</div>
 <div className="panel board"><div className="sectionHead"><h2>Live bid board</h2><span>{members.length} managers</span></div>{members.map(m=><div className="bidder" key={m.id}><div className="avatar">{initials(m.display_name)}</div><div><b>{m.display_name}</b><small>{m.team_code||'No team'}</small></div><strong>{m.id===currentLot?.highest_bidder_id?'LEADING':''}</strong></div>)}<div className="divider"/><h3>Player list</h3><div className="lotList">{lots.map(l=><div key={l.id} className={'lotRow '+(l.id===currentLot?.id?'active':'')}><span>{String(l.lot_number).padStart(2,'0')}</span><b>{l.player_name}</b><small>{l.status==='SOLD'?'SOLD':l.status==='UNSOLD'?'UNSOLD':l.status}</small></div>)}</div></div></section>
 <section className="panel standings"><div className="sectionHead"><h2>Franchise standings</h2><span>Remaining purse · player count</span></div><div className="standingsGrid">{teams.map(t=><div className="standing" key={t.team_code} style={{'--team':COLORS[t.team_code]}}><b>{t.team_code}</b><strong>{money(t.purse)}</strong><small>{t.players} players</small></div>)}</div></section></>}
 <footer>Room {room?.code} · Share the invite link with everyone playing</footer></main>;
}
export default App;
