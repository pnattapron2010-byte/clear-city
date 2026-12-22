import { useCallback, useEffect, useState } from 'react'
import { createClient } from '@supabase/supabase-js'
import { motion } from 'framer-motion'

const db = createClient(import.meta.env.VITE_SUPABASE_URL, import.meta.env.VITE_SUPABASE_ANON_KEY)
const TOKENS = ['🦉','🐘','🐯','🐢','🐬','🦊']
const TILES = [['🏫','โรงเรียน'],['🏥','โรงพยาบาล'],['🏦','ธนาคาร'],['🏛️','ราชการ'],['🌳','สวน'],['🔍','ตรวจสอบ'],['🃏','สถานการณ์'],['🤝','ภารกิจ'],['⚠️','ทุจริต'],['⭐','โบนัส']]
const BUILD: Record<string,string> = { school:'🏫 โรงเรียนโปร่งใส', hospital:'🏥 โรงพยาบาลเป็นธรรม', audit:'🔍 ศูนย์ตรวจสอบ', park:'🌳 สวนสาธารณะ', citizen:'⭐ ศูนย์พลเมืองดี' }
const cell = (i:number) => i<=10 ? [11,11-i] : i<=20 ? [21-i,1] : i<=30 ? [1,i-19] : [i-29,11]
const btn = 'rounded-lg bg-teal-800 px-4 py-3 font-semibold text-white disabled:opacity-40'
const input = 'w-full rounded-lg border border-slate-400 bg-white p-3'

export default function App() {
  const [uid,setUid] = useState('')
  const [room,setRoom] = useState(localStorage.getItem('room') ?? '')
  const [s,setS] = useState<any>(null)
  const [err,setErr] = useState('')
  const [online,setOnline] = useState(false)
  const [busy,setBusy] = useState(false)
  const [name,setName] = useState(''), [code,setCode] = useState(''), [msg,setMsg] = useState('')
  const [chat,setChat] = useState(true)
  const [now,setNow] = useState(Date.now())

  useEffect(() => { (async () => {
    let { data:{ session } } = await db.auth.getSession()
    if (!session) { const r = await db.auth.signInAnonymously(); if (r.error) return setErr(r.error.message); session = r.data.session }
    setUid(session!.user.id)
  })(); const t = setInterval(() => setNow(Date.now()),1000); return () => clearInterval(t) }, [])

  const load = useCallback(async () => {
    const q = (t:string) => db.from(t).select('*').eq(t==='game_rooms'?'id':'room_id',room)
    const res = await Promise.all([q('game_rooms'),q('room_players').order('seat'),q('games'),q('player_scores'),q('city_buildings'),q('chat_messages').order('id',{ascending:false}).limit(50),q('game_events').order('id',{ascending:false}).limit(5)])
    const bad = res.find(r => r.error); if (bad) return setErr('โหลดข้อมูลไม่ได้: '+bad.error!.message)
    const [r,p,g,sc,b,c,e] = res.map(x => x.data as any[])
    setS({ room:r[0], players:p, game:g[0], scores:sc, built:b, chats:[...c].reverse(), events:e })
  }, [room])

  useEffect(() => {
    if (!uid || !room) return
    localStorage.setItem('room',room)
    const ch = db.channel('r'+room)
    for (const table of ['game_rooms','room_players','games','player_scores','city_buildings','chat_messages','game_events'])
      ch.on('postgres_changes',{ event:'*', schema:'public', table, filter:`${table==='game_rooms'?'id':'room_id'}=eq.${room}` },load)
    ch.subscribe(st => { setOnline(st==='SUBSCRIBED'); if (st==='SUBSCRIBED') load() })
    const poll = setInterval(load,10000)
    return () => { clearInterval(poll); db.removeChannel(ch) }
  }, [uid,room,load])

  const rpc = async (fn:string,args:object) => {
    setBusy(true); setErr('')
    const { data,error } = await db.rpc(fn,args)
    setBusy(false)
    if (error) setErr(error.message); else if (room) load()
    return error ? null : data
  }

  const g = s?.game
  const left = g ? Math.max(0,Math.ceil((Date.parse(g.deadline)-now)/1000)) : 0
  useEffect(() => { if (g && g.phase!=='over' && now > Date.parse(g.deadline)+2000 && Math.floor(now/1000)%3===0) db.rpc('skip_turn',{p_room:room}).then(load) }, [now])

  const leave = () => { localStorage.removeItem('room'); setRoom(''); setS(null) }
  const me = s?.players.find((p:any) => p.user_id===uid)
  const turn = s?.players.find((p:any) => p.seat===g?.turn_seat)
  const mine = turn?.user_id===uid
  const score = (id:string) => s.scores.find((x:any) => x.user_id===id) ?? {}
  const total = (id:string) => (score(id).integrity??0)+(score(id).transparency??0)

  const header = <header className="flex flex-wrap items-baseline justify-between gap-2">
    <h1 className="text-3xl font-bold text-teal-900">CLEAR CITY <span className="text-base font-normal">เมืองนี้ไม่มีโกง</span></h1>
    {room && <span>{online?'🟢 เชื่อมต่อแล้ว':'🔴 กำลังเชื่อมต่อใหม่'} <button className="underline" onClick={leave}>ออก</button></span>}
  </header>
  const wrap = (children:any) => <main className="mx-auto max-w-3xl space-y-4 p-4">{header}{err && <p role="alert" className="rounded-lg bg-red-100 p-3 text-red-800">{err}</p>}{children}</main>

  if (!room) return wrap(<>
    <p>ทอยเต๋า ตัดสินใจอย่างซื่อสัตย์ และสร้างเมืองไปด้วยกัน 2–6 คน</p>
    <input className={input} placeholder="ชื่อของคุณ" maxLength={20} value={name} onChange={e=>setName(e.target.value)}/>
    <div className="grid grid-cols-2 gap-2">{[['compete','สร้างห้องแข่งขัน'],['coop','สร้างห้องร่วมมือ']].map(([m,l]) =>
      <button key={m} className={btn} disabled={busy||!uid||!name.trim()} onClick={async()=>{const id=await rpc('create_room',{p_name:name,p_mode:m}); if(id)setRoom(id)}}>{l}</button>)}</div>
    <input className={input} placeholder="รหัสห้อง 6 หลัก" inputMode="numeric" maxLength={6} value={code} onChange={e=>setCode(e.target.value.replace(/\D/g,''))}/>
    <button className={btn} disabled={busy||!uid||!name.trim()||code.length!==6} onClick={async()=>{const id=await rpc('join_room',{p_code:code,p_name:name}); if(id)setRoom(id)}}>เข้าร่วมห้อง</button>
  </>)
  if (!s?.room || !me) return wrap(<p>กำลังโหลดห้อง…</p>)

  const chatBox = <section>
    <button className="underline" onClick={()=>setChat(!chat)}>{chat?'ปิดแชต':'เปิดแชต'}</button>
    {chat && <><div className="max-h-40 overflow-y-auto">{s.chats.map((c:any)=><p key={c.id}><b>{c.name}:</b> {c.body}</p>)}</div>
      <form className="flex gap-2" onSubmit={async e=>{e.preventDefault(); if(await rpc('send_chat',{p_room:room,p_body:msg})!==null) setMsg('')}}>
        <input className={input} aria-label="ข้อความ" maxLength={200} value={msg} onChange={e=>setMsg(e.target.value)}/><button className={btn} disabled={busy||!msg.trim()}>ส่ง</button></form></>}
  </section>

  if (s.room.status==='lobby') return wrap(<>
    <p className="text-center text-5xl font-bold tracking-widest">{s.room.code}</p>
    <ul>{s.players.map((p:any)=><li key={p.user_id}>{p.token} {p.name} {p.user_id===s.room.host?'(เจ้าของห้อง)':p.ready?'✅ พร้อม':'⏳ ยังไม่พร้อม'}</li>)}</ul>
    <div className="flex gap-2">{TOKENS.map(t=><button key={t} aria-label={'เลือก '+t} className={`rounded-lg border-2 p-2 text-2xl ${me.token===t?'border-teal-800':'border-transparent'}`} disabled={busy||s.players.some((p:any)=>p.token===t&&p!==me)} onClick={()=>rpc('set_ready',{p_room:room,p_token:t,p_ready:me.ready})}>{t}</button>)}</div>
    {s.room.host===uid
      ? <button className={btn} disabled={busy||s.players.length<2||s.players.some((p:any)=>p.user_id!==uid&&!p.ready)} onClick={()=>rpc('start_game',{p_room:room})}>เริ่มเกม</button>
      : <button className={btn} disabled={busy} onClick={()=>rpc('set_ready',{p_room:room,p_token:me.token,p_ready:!me.ready})}>{me.ready?'ยกเลิกพร้อม':'พร้อมเล่น'}</button>}
    {chatBox}
  </>)
  if (!g) return wrap(<p>กำลังเริ่มเกม…</p>)

  const table = <table className="w-full text-center"><thead><tr>{['ผู้เล่น','ซื่อสัตย์','โปร่งใส','ความรู้','Trust'].map(h=><th key={h}>{h}</th>)}</tr></thead>
    <tbody>{[...s.players].sort((a:any,b:any)=>total(b.user_id)-total(a.user_id)).map((p:any)=><tr key={p.user_id}><td>{p.token} {p.name}</td>{['integrity','transparency','knowledge','trust'].map(k=><td key={k}>{score(p.user_id)[k]}</td>)}</tr>)}</tbody></table>
  const cityTrust = s.scores.reduce((a:number,x:any)=>a+x.trust,0)

  if (g.phase==='over') {
    const best = Math.max(...s.players.map((p:any)=>total(p.user_id)))
    return wrap(<><h2 className="text-2xl font-bold">{s.room.mode==='coop' ? (cityTrust>=150?'เมืองชนะแล้ว! 🎉':'เมืองยังไม่ถึงเป้าหมาย') : 'ผู้ชนะ: '+s.players.filter((p:any)=>total(p.user_id)===best).map((p:any)=>p.name).join(', ')}</h2>{g.result&&<p>{g.result}</p>}{table}<button className={btn} onClick={leave}>กลับหน้าแรก</button></>)
  }

  return wrap(<>
    <p className="text-lg">รอบ {g.round}/20 ตาของ <b>{turn?.token} {turn?.name}</b> เหลือ {left} วินาที{s.room.mode==='coop'&&` | Trust เมือง ${cityTrust}/150`}</p>
    <div className="grid aspect-square w-full grid-cols-11 grid-rows-11 gap-px">
      {Array.from({length:40},(_,i)=>{const [row,col]=cell(i); const t=i?TILES[(i-1)%10]:['🚩','START']
        return <div key={i} title={t[1]} style={{gridRow:row,gridColumn:col}} className="relative flex items-center justify-center rounded-sm bg-white text-sm sm:text-2xl">
          <span className="opacity-50">{t[0]}</span>
          <span className="absolute inset-0 flex flex-wrap items-center justify-center">{s.players.filter((p:any)=>p.position===i).map((p:any)=><motion.span layoutId={p.user_id} key={p.user_id}>{p.token}</motion.span>)}</span></div>})}
      <div style={{gridRow:'2 / 11',gridColumn:'2 / 11'}} className="flex flex-col items-center justify-center gap-2 bg-teal-100 p-2 text-center">
        <div className="text-4xl">{Object.keys(BUILD).map(k=><span key={k} title={BUILD[k]}>{s.built.some((b:any)=>b.kind===k)?BUILD[k].split(' ')[0]:'🏗️'}</span>)}</div>
        {g.dice&&<p>🎲 {g.dice}</p>}
        <button className={btn} disabled={busy||!mine||g.phase!=='roll'||!left} onClick={()=>rpc('roll_dice',{p_room:room})}>ทอยลูกเต๋า</button>
      </div>
    </div>
    {g.card && <motion.section initial={{y:16,opacity:0}} animate={{y:0,opacity:1}} className="space-y-2 rounded-xl border-4 border-teal-800 bg-white p-4">
      <p className="text-5xl">{g.card.icon}</p><h2 className="text-xl font-bold">{g.card.title} (ระดับ {g.card.level}, {g.card.points} คะแนน)</h2><p>{g.card.detail}</p>
      {g.card.choices.map((c:string,i:number)=><button key={i} className={btn+' block w-full'} disabled={busy||!mine||!left} onClick={()=>rpc('answer_card',{p_room:room,p_choice:i})}>{c}</button>)}
    </motion.section>}
    {g.result && <p className="rounded-lg bg-amber-100 p-3">{g.result}</p>}
    {table}
    <div className="flex flex-wrap gap-2">{Object.entries(BUILD).filter(([k])=>!s.built.some((b:any)=>b.kind===k)).map(([k,l])=><button key={k} className={btn} disabled={busy||!mine||g.phase!=='roll'||score(uid).knowledge<20} onClick={()=>rpc('build',{p_room:room,p_kind:k})}>สร้าง{l} (20 ความรู้)</button>)}</div>
    <ul className="text-sm">{s.events.map((e:any)=><li key={e.id}>{e.message}</li>)}</ul>
    {chatBox}
  </>)
}
