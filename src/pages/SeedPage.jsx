import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useTheme } from "../context/ThemeContext";
import { seedCBSCup2027, CBS_2027_CUP_ID, CBS_2027_INVITE_CODE } from "../seed/cbsCup2027";
import { GOLD } from "../utils/scoring";
import { fixCBSCup2026 } from "../seed/fixCbsCup2026";

export default function SeedPage({ user }) {
  const { BG, CARD, CARD2, BORDER, TEXT, MUTED } = useTheme();
  const nav = useNavigate();
  const [status, setStatus] = useState(null);
  const [log, setLog] = useState([]);
  const [done, setDone] = useState(false);

  const handleSeed = async () => {
    setStatus("running");
    setLog([]);
    // Patch console.log to capture output
    const orig = console.log;
    const lines = [];
    console.log = (...args) => { orig(...args); lines.push(args.join(" ")); setLog([...lines]); };
    try {
      const result = await seedCBSCup2027(user.uid);
      setLog([...lines, `✓ Done! Cup ID: ${result.cupId}  Invite: ${result.inviteCode}`]);
      setStatus("done");
      setDone(true);
      console.log = orig;
    } catch (e) {
      setLog([...lines, `✗ Error: ${e.message}`]);
      setStatus("error");
      console.log = orig;
    }
  };

  return (
    <div style={{minHeight: "var(--page-h)", boxSizing: "border-box",background:BG,color:TEXT,display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center",padding:24}}>
      <div style={{width:"100%",maxWidth:440}}>
        <div style={{fontSize:20,fontWeight:900,color:"var(--gold-text)",fontFamily:"var(--mono)",letterSpacing:1,marginBottom:4}}>CBS CUP 2027 SEED</div>
        <div style={{fontSize:12,color:MUTED,marginBottom:24}}>Creates CBS Ryder Cup 2027 (Sea Pines) from src/seed/cbsCup2027.json. Re-run after the draft to load the new rosters and groups; it refuses once scores exist.</div>

        <div style={{background:CARD,border:`1px solid ${BORDER}`,borderRadius:14,padding:20,marginBottom:16}}>
          <div style={{fontSize:12,color:MUTED,marginBottom:12}}>This will:</div>
          <ul style={{fontSize:12,color:TEXT,paddingLeft:18,lineHeight:2}}>
            <li>Create <code style={{color:"var(--gold-text)"}}>cups/{CBS_2027_CUP_ID}/</code> with 4 teams and all 48 players</li>
            <li>Write Friday, Saturday (36 holes) and Sunday with every tee time and matchup</li>
            <li>Set invite code <code style={{color:"var(--gold-text)"}}>{CBS_2027_INVITE_CODE}</code></li>
            <li>Add the cup to your account</li>
            <li>If the cup already exists: update team colors, players and matches (courses are kept)</li>
          </ul>
        </div>

        {log.length>0&&(
          <div style={{background:"var(--bg-b)",border:`1px solid ${BORDER}`,borderRadius:10,padding:14,marginBottom:16,fontFamily:"var(--mono)",fontSize:12,color:"var(--live)",maxHeight:200,overflowY:"auto"}}>
            {log.map((l,i)=><div key={i}>{l}</div>)}
          </div>
        )}

        {!done?(
          <button onClick={handleSeed} disabled={status==="running"}
            style={{width:"100%",padding:"14px",background:status==="running"?CARD2:`linear-gradient(135deg,${GOLD},${GOLD}88)`,border:"none",borderRadius:12,color:status==="running"?MUTED:"#000",fontWeight:900,fontSize:14,cursor:status==="running"?"wait":"pointer",letterSpacing:1,fontFamily:"var(--mono)"}}>
            {status==="running"?"SEEDING…":"RUN SEED"}
          </button>
        ):(
          <button onClick={()=>nav(`/cup/${CBS_2027_CUP_ID}`)}
            style={{width:"100%",padding:"14px",background:`linear-gradient(135deg,${GOLD},${GOLD}88)`,border:"none",borderRadius:12,color:"#000",fontWeight:900,fontSize:14,cursor:"pointer",letterSpacing:1,fontFamily:"var(--mono)"}}>
            OPEN CBS CUP 2027 →
          </button>
        )}
        <button onClick={async()=>{try{await fixCBSCup2026();setLog(l=>[...l,"✓ CBS 2026 names fixed — Saturday pairings and Hunter v Ryan."]);}catch(e){setLog(l=>[...l,`✗ ${e.message}`]);}}}
          style={{width:"100%",marginTop:10,padding:"10px",background:"none",border:`1px solid ${GOLD}66`,borderRadius:10,color:"var(--gold-text)",fontSize:12,cursor:"pointer",fontFamily:"var(--mono)"}}>FIX CBS 2026 PAIRINGS</button>
        <button onClick={()=>nav("/")} style={{width:"100%",marginTop:10,padding:"10px",background:"none",border:`1px solid ${BORDER}`,borderRadius:10,color:MUTED,fontSize:12,cursor:"pointer"}}>← Back to home</button>
      </div>
    </div>
  );
}
