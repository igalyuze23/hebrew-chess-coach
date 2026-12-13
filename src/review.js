/* ================= Classification & Explanations ================= */
const CLS = {
  brilliant:{he:'מבריק', sym:'!!', color:'var(--c-brilliant)', hex:'#1baca6'},
  great:{he:'מהלך גדול', sym:'!', color:'var(--c-great)', hex:'#5c8bb0'},
  best:{he:'הטוב ביותר', sym:'★', color:'var(--c-best)', hex:'#81b64c'},
  excellent:{he:'מצוין', sym:'✓', color:'var(--c-excellent)', hex:'#96bc4b'},
  good:{he:'טוב', sym:'✓', color:'var(--c-good)', hex:'#8aa57a'},
  book:{he:'ספר (תיאוריה)', sym:'≡', color:'var(--c-book)', hex:'#a88865'},
  inaccuracy:{he:'אי-דיוק', sym:'?!', color:'var(--c-inaccuracy)', hex:'#f0c037'},
  mistake:{he:'טעות', sym:'?', color:'var(--c-mistake)', hex:'#e58f2a'},
  miss:{he:'החמצה', sym:'✗', color:'var(--c-miss)', hex:'#ee6b55'},
  blunder:{he:'טעות גסה', sym:'??', color:'var(--c-blunder)', hex:'#ca3431'},
};
const CLS_ORDER=['brilliant','great','best','excellent','good','book','inaccuracy','mistake','miss','blunder'];
const ci = k => `<span class="ci" style="background:${CLS[k].hex}">${CLS[k].sym}</span>`;
const MULTI_PV = 3;
const WEAK_CLS = {inaccuracy:1, mistake:1, blunder:1, miss:1};
function isWeakCls(k){ return !!WEAK_CLS[k]; }
const MPV_ARROW = [
  {color:'#81b64c', w:22, op:.95},
  {color:'#4aa3ff', w:14, op:.75},
  {color:'#e6a23c', w:11, op:.68},
];
function mpvArrows(an){
  const lines=(an && an.lines || []).filter(l => l && l.pv && l.pv[0] && l.pv[0].length>=4).slice(0, 3);
  const arrows=[];
  for(let i=lines.length-1;i>=0;i--){
    const u=lines[i].pv[0], st=MPV_ARROW[i]||MPV_ARROW[2];
    arrows.push({from:u.slice(0,2), to:u.slice(2,4), color:st.color, w:st.w, op:st.op});
  }
  return arrows;
}
/* One green arrow for a move that wasn't best (existing teaching arrow). Otherwise the top 3 of the position on the board, best drawn last. */
function positionArrows(anNow, anBefore, mv, res){
  if(mv && res && !res.isBest && res.cls!=='book' && anBefore && anBefore.lines && anBefore.lines[0] && anBefore.lines[0].pv && anBefore.lines[0].pv[0]){
    const bu=anBefore.lines[0].pv[0];
    return [{from:bu.slice(0,2), to:bu.slice(2,4), color:'#81b64c', w:20, op:.9}];
  }
  if(!anNow || anNow.terminal) return [];
  return mpvArrows(anNow);
}
function mpvHtml(fen, an, opts){
  opts=opts||{};
  if(an && an.terminal) return '';
  const lines = an && an.lines ? an.lines.filter(l => l && l.pv && l.pv.length).slice(0, 3) : [];
  const title = opts.title || (lines.length>=3 ? 'שלושת המהלכים המובילים' : 'המהלכים המובילים');
  if(!lines.length){
    if(!opts.pending) return '';
    return `<div class="mpv"><div class="mpv-h"><span>${title}</span></div><div class="small muted" style="padding:2px 10px 8px">המנוע מחשב…</div></div>`;
  }
  const who = fen.split(' ')[1]==='w' ? 'הלבן לשחק' : 'השחור לשחק';
  const items = lines.map((l,i)=>{
    const sc=stmEvalText(l);
    const cls = l.mate!=null ? (l.mate>0?'pos':'neg') : (l.cp>0?'pos':l.cp<0?'neg':'');
    const more = l.pv.length>8 ? ' …' : '';
    return `<li class="r${i+1}"><span class="rk">${i+1}</span><bdi class="sc ${cls}">${esc(sc)}</bdi><span class="pv">${esc(pvPlain(fen, l.pv, 8)+more)}</span></li>`;
  }).join('');
  return `<div class="mpv"><div class="mpv-h"><span>${esc(title)}</span><span class="muted small">${who}</span></div><ol>${items}</ol></div>`;
}

function povText(l, sign){ if(l.terminal==='mate') return sign>0?'מט':'מט'; if(l.mate!=null) return (l.mate*sign>0?'M':'-M')+Math.abs(l.mate); const v=l.cp*sign/100; return (v>0?'+':'')+v.toFixed(1); }
function gv(t,m,f){ return t==='q'?f:m; }
function sacrificeInfo(mv){
  // is the moved piece left en prise so that the opponent can win material by taking it?
  if(mv.piece==='p' || mv.piece==='k') return null;
  const b=parseFen(mv.fenAfter); const p=b[mv.to]; if(!p) return null;
  const opp=other(mv.color);
  const c=new Chess(mv.fenAfter); const caps=c.moves({verbose:true}).filter(m=>m.to===mv.to);
  if(!caps.length) return null;
  const minCap=Math.min(...caps.map(m=>m.piece==='k'?100:VAL[m.piece]));
  const def=attackersOf(b,mv.to,mv.color).length;
  const gained = mv.captured ? VAL[mv.captured] : 0;
  const risk = def ? Math.max(0, VAL[p.type]-minCap) : VAL[p.type];
  if(risk - gained >= 1 && VAL[p.type]>=3) return {piece:p.type, net:risk-gained};
  return null;
}

function classify(mv, anB, anA, ply, bookLen, prevCls, prevMv){
  const mover=mv.color;
  const lB=anB.lines[0], lA=anA.lines[0];
  const wpB = wpLine(lB);                     // mover POV (mover is stm before)
  const wpA = lA.terminal==='mate' ? 100 : lA.terminal==='draw' ? 50 : 100 - wpLine(lA); // stm after = opponent
  let loss = Math.max(0, wpB - wpA);
  const bestUci = lB.pv && lB.pv[0];
  const isBest = mv.uci===bestUci || (lA.terminal==='mate');
  if(isBest) loss=0;
  let cls;
  if(ply < bookLen && loss < 6) cls='book';
  else if(isBest){
    cls='best';
    const second = anB.lines[1];
    const legal = new Chess(mv.fenBefore).moves().length;
    const sac = sacrificeInfo(mv);
    if(sac && wpA >= 50 && (wpB < 98 || (lB.mate!=null && lB.mate>0))) cls='brilliant';
    else if(second && legal>1 && wpB < 97 && (wpB - wpLine(second)) >= 15 && !(mv.captured && prevMv && prevMv.captured && prevMv.to===mv.to)) cls='great';
  }
  else if(loss < 2) cls='excellent';
  else if(loss < 5) cls='good';
  else if(loss < 10) cls='inaccuracy';
  else {
    const hadWin = wpB >= 75 || (lB.mate!=null && lB.mate>0);
    const oppErred = prevCls==='mistake' || prevCls==='blunder' || prevCls==='miss';
    if(hadWin && wpA >= 40 && (oppErred || wpB>=85)) cls='miss';
    else cls = loss < 20 ? 'mistake' : 'blunder';
  }
  return {cls, loss, wpB, wpA, isBest, acc: moveAccuracy(loss)};
}
function prevCaptureOn(mv){ // simple recapture detection: previous position had a piece of ours captured on this square
  return false;
}

function phaseOf(fen, ply){ const b=parseFen(fen); if(ply<20 && nonPawnMaterial(b)>=26) return 'opening'; if(nonPawnMaterial(b)<=14) return 'endgame'; return 'middlegame'; }

/* Hebrew explanation (rule-based on top of engine output). Returns {html, tags} */
function explainMove(mv, anB, anA, res, opening){
  const out=[]; const tags=new Set();
  const mover=mv.color, opp=other(mover);
  const lB=anB.lines[0], lA=anA.lines[0];
  const bB=parseFen(mv.fenBefore), bA=parseFen(mv.fenAfter);
  const bestUci=lB.pv && lB.pv[0];
  const best = bestUci ? uciToMove(mv.fenBefore, bestUci) : null;
  const bad = ['inaccuracy','mistake','blunder','miss'].includes(res.cls);
  const c = new Chess(mv.fenAfter);

  // --- what the move itself does ---
  const self=[];
  if(c.in_checkmate()) self.push('זה <b>מט</b>! סוף המשחק.');
  else {
    if(mv.captured) self.push(`המהלך לוקח את ${HED[mv.captured]} ב-${sqh(mv.to)}.`);
    const ft=forkTargets(bA, mv.to);
    if(ft.length) { self.push(`<b>מזלג!</b> ${HED[mv.piece]} ב-${sqh(mv.to)} ${gv(mv.piece,'תוקף','תוקפת')} בבת אחת את ${ft.map(s=>HED[bA[s].type]+' ב-'+sqh(s)).join(' ואת ')}.`); tags.add('didFork'); }
    const pinsNew = pinsBy(bA, mover).filter(p=>p.pinner===mv.to);
    if(pinsNew.length){ const p=pinsNew[0]; self.push(`נוצרת <b>הצמדה</b> על ${HED[bA[p.pinned].type]} ב-${sqh(p.pinned)}, מול ${HED[bA[p.behind].type]} ב-${sqh(p.behind)}${p.absolute?' (הצמדה מוחלטת: אסור לו לזוז)':''}.`); }
    if(c.in_check() && !self.length) self.push('המהלך נותן <b>שח</b>.');
    if(mv.flags.includes('k')||mv.flags.includes('q')) self.push('הצרחה – המלך עובר למקום בטוח והצריח נכנס למשחק.');
  }

  if(res.cls==='book') out.push(`מהלך תיאורטי${opening?` מתוך <b>${opening.he}</b>`:''}. ככה משחקים שחקנים חזקים בפתיחה הזו.`);
  else if(res.cls==='brilliant'){ const s=sacrificeInfo(mv); out.push(`<b>הקרבה מבריקה!</b> ${s?`${HED[s.piece]} ב-${sqh(mv.to)} ${gv(s.piece,'נשאר','נשארת')} להכאה`:'החומר מוקרב'}, אבל המנוע מאשר שזה המהלך החזק ביותר בעמדה.`); }
  else if(res.cls==='great') out.push('<b>המהלך היחיד</b> ששומר על העמדה. כל מהלך אחר היה גרוע בהרבה. כל הכבוד על המציאה!');
  else if(res.cls==='best') out.push('זה המהלך הטוב ביותר לפי המנוע.');
  else if(res.cls==='excellent') out.push(`מהלך מצוין, כמעט טוב כמו המהלך של המנוע (${best?san(best.san):''}).`);
  else if(res.cls==='good') out.push(`מהלך סביר, אבל ${best?san(best.san):'מהלך אחר'} היה מדויק יותר.`);
  self.forEach(s=>out.push(s));

  if(bad && best){
    // mates
    if(lB.mate!=null && lB.mate>0 && !(lA.mate!=null && lA.mate<0)){
      out.push(`היה <b>מט ב-${lB.mate}</b>: ${pvText(mv.fenBefore, lB.pv, Math.min(lB.mate*2-1, 9))}`); tags.add('missedMate');
    }
    if(lA.mate!=null && lA.mate>0 && !(lB.mate!=null && lB.mate<0)){
      out.push(`⚠️ אחרי המהלך הזה ליריב יש <b>מט ב-${lA.mate}</b>: ${pvText(mv.fenAfter, lA.pv, Math.min(lA.mate*2-1, 9))}`); tags.add('allowedMate');
    }
    out.push(`המהלך הטוב יותר היה ${san(best.san)}. המשך אפשרי: ${pvText(mv.fenBefore, lB.pv, 6)}`);

    // what the best move would have achieved
    if(best.captured){
      const hangOpp = hangingPieces(bB, opp).map(h=>h.sq);
      if(hangOpp.includes(best.to)){ out.push(`פוספסה <b>לקיחה חינמית</b>: ${HED[best.captured]} ב-${sqh(best.to)} ${gv(best.captured,'לא היה מוגן מספיק','לא הייתה מוגנת מספיק')}.`); tags.add('missedCapture'); }
    }
    { const cc=new Chess(mv.fenBefore); mvFromUci(cc,bestUci); const bb=parseFen(cc.fen()); const ft=forkTargets(bb,best.to); if(ft.length){ out.push(`${san(best.san)} היה יוצר <b>מזלג</b> על ${ft.map(s=>HED[bb[s].type]+' ב-'+sqh(s)).join(' ועל ')}.`); tags.add('missedFork'); } }

    // what the move allowed: opponent best reply
    const nBefore = out.length;
    const replyUci = lA.pv && lA.pv[0];
    if(replyUci){
      const cc=new Chess(mv.fenAfter); const reply=mvFromUci(cc, replyUci);
      if(reply){
        const bR=parseFen(cc.fen());
        const hangAfter = hangingPieces(bA, mover); const hangBefore = hangingPieces(bB, mover);
        const hangSqs = hangAfter.map(h=>h.sq);
        if(reply.captured && hangSqs.includes(reply.to)){
          const wasThreat = hangBefore.some(h=>h.sq===reply.to) && mv.from!==reply.to;
          if(reply.to===mv.to) { out.push(`${HED[mv.piece]} ${gv(mv.piece,'שעבר','שעברה')} ל-${sqh(mv.to)} <b>${gv(mv.piece,'לא מוגן מספיק','לא מוגנת מספיק')}</b>, והיריב יכול לאכול ${gv(mv.piece,'אותו','אותה')}: ${san(reply.san)}.`); tags.add('hanging'); }
          else if(wasThreat){ out.push(`המהלך <b>מתעלם מהאיום</b> על ${HED[reply.captured]} ב-${sqh(reply.to)}. היריב פשוט לוקח: ${san(reply.san)}.`); tags.add('ignoredThreat'); }
          else { out.push(`המהלך משאיר את ${HED[reply.captured]} ב-${sqh(reply.to)} <b>${gv(reply.captured,'תלוי','תלויה')}</b> (בלי הגנה מספקת): ${san(reply.san)}.`); tags.add('hanging'); }
        } else if(reply.captured){ out.push(`התגובה החזקה של היריב: ${san(reply.san)}, שלוקח את ${HED[reply.captured]}.`); }
        const ft=forkTargets(bR, reply.to);
        if(ft.length){ out.push(`היריב עונה ${san(reply.san)} ועושה <b>מזלג</b> על ${ft.map(s=>HED[bR[s].type]+' ב-'+sqh(s)).join(' ועל ')}.`); tags.add('allowedFork'); }
        const pins = pinsBy(bR, opp).filter(p=>p.pinner===reply.to);
        if(pins.length){ const p=pins[0]; out.push(`היריב עונה ${san(reply.san)} ויוצר <b>הצמדה</b> על ${HED[bR[p.pinned].type]} ב-${sqh(p.pinned)}, מול ${HED[bR[p.behind].type]}.`); tags.add('allowedPin'); }
        if(!reply.captured && !ft.length && !pins.length && !(lA.mate>0)) { out.push(`${reply.san.includes('+')?'היריב עונה <b>בשח</b> ומרוויח זמן: ':'התגובה הטובה ביותר של היריב: '}${pvText(mv.fenAfter, lA.pv, 4)}`); }
      }
    }
    // material comparison
    const sign = mover==='w'?1:-1;
    const matBest = sign*materialAfterLine(mv.fenBefore, lB.pv);
    const matPlayed = sign*materialAfterLine(mv.fenAfter, lA.pv);
    const diff = matBest - matPlayed;
    if(diff >= 2 && !(lA.mate>0)){
      const eq = diff>=8?'בערך מלכה':diff>=5?'בערך צריח':diff>=3?'בערך כלי קל':diff+' רגלים';
      out.push(`בהשוואה למהלך הטוב ביותר, המהלך הזה עולה <b>${diff} נקודות חומר</b> (${eq}).`); tags.add('lostMaterial');
    }
    const tactical = [...tags].some(t=>t!=='didFork');
    if(res.cls==='miss') out.push('היריב נתן הזדמנות, והיא לא נוצלה. כדאי תמיד לשאול אחרי טעות של היריב: "מה הוא השאיר לא מוגן? יש שח, לקיחה או איום חזק?"');
    if(!tactical) out.push(`אין כאן טקטיקה מיידית, אבל העמדה נחלשת: לפי המנוע, ההערכה מנקודת המבט של ${mover==='w'?'הלבן':'השחור'} ירדה מ־${san(povText(lB,1))} ל־${san(povText(lA,-1))}. ${san(best.san)} שומר על עמדה טובה יותר.`);
  }
  return {html: out, tags:[...tags]};
}

/* ================= "Fix the move": why the engine's move is better ================= */
function evalPawnsPov(l, sign){ // l = line for side-to-move; sign converts to mover POV (+1 / -1)
  if(!l) return null; if(l.terminal==='mate') return sign>0 ? -100 : 100; if(l.terminal==='draw') return 0;
  if(l.mate!=null) return (l.mate*sign>0) ? 100 : -100; return l.cp*sign/100;
}
function explainFix(mv, anB, anA, res){
  const mover=mv.color, opp=other(mover); const moverHe = mover==='w'?'הלבן':'השחור';
  const lB=anB.lines[0], lA=anA.lines[0];
  const bestUci=lB.pv && lB.pv[0]; if(!bestUci) return null;
  const c=new Chess(mv.fenBefore); const best=mvFromUci(c, bestUci); if(!best) return null;
  const fenAfterBest=c.fen();
  const bB=parseFen(mv.fenBefore), bF=parseFen(fenAfterBest), bA=parseFen(mv.fenAfter);
  const pts=[]; const P=HED[best.piece];
  const verb=(m,f)=>gv(best.piece,m,f);
  // 1. mate
  if(c.in_checkmate()) pts.push(`${san(best.san)} הוא <b>מט מיידי</b>!`);
  else if(lB.mate!=null && lB.mate>0) pts.push(`${san(best.san)} פותח <b>מט ב-${lB.mate}</b>: ${pvText(mv.fenBefore, lB.pv, Math.min(lB.mate*2-1, 9))}`);
  // 2. capture
  if(best.captured){
    const hangOpp=hangingPieces(bB, opp).map(h=>h.sq);
    const capSq = best.flags.includes('e') ? best.to[0]+(mover==='w'?'5':'4') : best.to;
    if(hangOpp.includes(capSq) || attackersOf(bF, best.to, opp).length===0) pts.push(`${P} ${verb('לוקח','לוקחת')} את ${HED[best.captured]} ב-${sqh(best.to)} <b>בחינם</b>: ${gv(best.captured,'הוא לא היה מוגן מספיק','היא לא הייתה מוגנת מספיק')} (+${VAL[best.captured]} חומר).`);
    else if(VAL[best.captured] > VAL[best.piece]) pts.push(`${P} ${verb('לוקח','לוקחת')} את ${HED[best.captured]} ב-${sqh(best.to)}. גם אם היריב יחזיר לקיחה, זה <b>חילוף משתלם</b> (${VAL[best.captured]} תמורת ${VAL[best.piece]}).`);
    else pts.push(`${P} ${verb('לוקח','לוקחת')} את ${HED[best.captured]} ב-${sqh(best.to)}.`);
  }
  if(best.promotion) pts.push(`הרגלי <b>מוכתר</b> ל${HE[best.promotion]}.`);
  if(best.flags.includes('k')||best.flags.includes('q')) pts.push('הצרחה: המלך עובר למקום בטוח והצריח נכנס למשחק.');
  // 3. check / fork / pin / threats
  const ft=forkTargets(bF, best.to);
  if(ft.length) pts.push(`<b>מזלג!</b> ${P} ב-${sqh(best.to)} ${verb('תוקף','תוקפת')} בבת אחת את ${ft.map(s=>HED[bF[s].type]+' ב-'+sqh(s)).join(' ואת ')}.`);
  const pins=pinsBy(bF, mover).filter(p=>p.pinner===best.to);
  if(pins.length){ const p=pins[0]; pts.push(`נוצרת <b>הצמדה</b> על ${HED[bF[p.pinned].type]} ב-${sqh(p.pinned)}, מול ${HED[bF[p.behind].type]} ב-${sqh(p.behind)}${p.absolute?' (הצמדה מוחלטת)':''}.`); }
  if(c.in_check() && !c.in_checkmate() && !ft.length) pts.push(`המהלך נותן <b>שח</b>, והיריב חייב להגיב עליו.`);
  if(!ft.length && !c.in_checkmate()){
    const hangBeforeOpp=new Set(hangingPieces(bB, opp).map(h=>h.sq));
    const threats=hangingPieces(bF, opp).filter(h=>!hangBeforeOpp.has(h.sq) || h.attackers.includes(best.to)).filter(h=>h.sq!==best.to);
    const direct=threats.filter(h=>h.attackers.includes(best.to));
    const disc=threats.filter(h=>!h.attackers.includes(best.to));
    if(direct.length){ const t=direct.sort((a,b)=>VAL[b.piece.type]-VAL[a.piece.type])[0]; pts.push(`${P} ${verb('מאיים','מאיימת')} על ${HED[t.piece.type]} ב-${sqh(t.sq)}, ${t.defended?(gv(t.piece.type,'ששווה יותר מהתוקף','ששווה יותר מהתוקפת')):(gv(t.piece.type,'שלא מוגן','שלא מוגנת'))}.`); }
    if(!direct.length && !best.captured){ const press=attacksFrom(bF,best.to).filter(q=>bF[q] && bF[q].color===opp && bF[q].type!=='k' && !attacksFrom(bB,best.from).includes(q)); if(press.length){ const q=press.sort((a,b)=>VAL[bF[b].type]-VAL[bF[a].type])[0]; pts.push(`${P} ${verb('מוסיף','מוסיפה')} <b>לחץ</b> על ${HED[bF[q].type]} ב-${sqh(q)}.`); } }
    if(disc.length){ const t=disc.sort((a,b)=>VAL[b.piece.type]-VAL[a.piece.type])[0]; pts.push(`המהלך <b>פותח קו</b>, ועכשיו ${HED[t.piece.type]} של היריב ב-${sqh(t.sq)} ${gv(t.piece.type,'מותקף','מותקפת')} (${HED[bF[t.attackers[0]].type]} מ-${sqh(t.attackers[0])}).`); }
  }
  // 4. defence: pieces of ours that were en prise and are safe after the best move
  const hangMine=hangingPieces(bB, mover); const hangMineAfter=new Set(hangingPieces(bF, mover).map(h=>h.sq));
  for(const h of hangMine){
    if(h.sq===best.from){ if(!hangMineAfter.has(best.to)) pts.push(`${P} ב-${sqh(best.from)} ${gv(best.piece,'היה מותקף','הייתה מותקפת')}, והמהלך <b>${gv(best.piece,'מוציא אותו','מוציא אותה')} מהסכנה</b>.`); }
    else if(!hangMineAfter.has(h.sq) && bF[h.sq] && bF[h.sq].color===mover && !best.captured) pts.push(`המהלך <b>מגן</b> על ${HED[h.piece.type]} ב-${sqh(h.sq)}, ${gv(h.piece.type,'שהיה תלוי','שהייתה תלויה')}.`);
  }
  // 5. what the game move allowed that the fix prevents
  const reply=lA.pv && lA.pv[0] ? uciToMove(mv.fenAfter, lA.pv[0]) : null;
  if(lA.mate!=null && lA.mate>0) pts.push(`אחרי ${san(mv.san)} במשחק ליריב היה <b>מט ב-${lA.mate}</b>. ${san(best.san)} מונע את זה.`);
  else if(reply && reply.captured && mv.uci!==bestUci && hangingPieces(bA, mover).some(h=>h.sq===reply.to) && VAL[reply.captured] - (reply.to===mv.to && mv.captured ? VAL[mv.captured] : 0) >= 1){
    const cc=new Chess(fenAfterBest); const r=mvFromUci(cc, lA.pv[0]);
    const okNow = !r || !r.captured || r.to!==reply.to || !hangingPieces(parseFen(fenAfterBest), mover).some(h=>h.sq===reply.to);
    if(okNow) pts.push(`אחרי ${san(mv.san)} במשחק היריב יכול היה לשחק ${san(reply.san)} ולקחת את ${HED[reply.captured]}. עם ${san(best.san)} זה כבר לא עובד.`);
  }
  if(reply && mv.captured && reply.captured && reply.to===mv.to && VAL[reply.captured]===VAL[mv.captured]) pts.push(`${san(mv.san)} במשחק רק <b>מחליף</b> את ${HED[mv.piece]} ב${HE[mv.captured]} (אחרי ${san(reply.san)}), וזה לא משפר את העמדה.`);
  // 6. quiet positional ideas
  if(!pts.length || pts.every(x=>x.includes('<b>מחליף</b>'))){
    const backRank = mover==='w'?'1':'8';
    if('nb'.includes(best.piece) && best.from[1]===backRank) pts.push(`<b>פיתוח</b>: ${P} יוצא לעמדה פעילה ב-${sqh(best.to)}.`);
    else if(best.piece==='p' && 'de'.includes(best.to[0])) pts.push(`הרגלי תופס <b>מרכז</b> ונותן מקום לכלים.`);
    else { const act=attacksFrom(bF,best.to).length, was=attacksFrom(bB,best.from).length;
      if(best.piece!=='p' && act>was) pts.push(`${P} ${verb('עובר','עוברת')} לעמדה פעילה יותר ב-${sqh(best.to)} (שולט ב-${act} משבצות במקום ${was}).`);
      else pts.push(`זה מהלך שקט, אבל המנוע רואה שהוא שומר על העמדה הכי טובה ל${moverHe.slice(1)}.`); }
  }
  // eval / win% / material comparison
  const sign = anB.stm===mover ? 1 : -1;
  const eBest = evalPawnsPov(lB, sign), ePlayed = evalPawnsPov(lA, anA.stm===mover?1:-1);
  const fmt = v => v>=100?'מט לטובתך':v<=-100?'מט לטובת היריב':(v>0?'+':'')+v.toFixed(1);
  let evl = `<b>הערכת המנוע</b> (מנקודת המבט של ${moverHe}): ${san(fmt(eBest))} אחרי ${san(best.san)}, לעומת ${san(fmt(ePlayed))} אחרי ${san(mv.san)} במשחק`;
  if(Math.abs(eBest)<100 && Math.abs(ePlayed)<100) evl += ` – הפרש של <b>${(eBest-ePlayed).toFixed(1)}</b> רגלים.`; else evl+='.';
  const wpBest=Math.round(res.wpB), wpPlayed=Math.round(res.wpA);
  evl += ` סיכויי הניצחון: <b>${wpBest}%</b> במקום ${wpPlayed}%.`;
  const s2 = mover==='w'?1:-1; const matDiff = s2*materialAfterLine(mv.fenBefore, lB.pv) - s2*materialAfterLine(mv.fenAfter, lA.pv);
  const extra = matDiff>=2 && !(lB.mate>0) ? ` לפי ההמשך של המנוע, התיקון שווה בערך <b>${matDiff} נקודות חומר</b> יותר.` : '';
  const html = [
    ...pts,
    evl + extra,
    `<span class="pvline"><b>ההמשך של המנוע:</b> ${pvText(mv.fenBefore, lB.pv, 8)}</span>`,
  ];
  return {html, best, fenAfterBest};
}

/* ================= Variations (sidelines) in review ================= */
// R.v = { base, retCur, title, fix, fens[], moves[], an[], res[], exp[], cur }
function startVariation(base, opts={}){
  stopAuto();
  const g=R.game; const fen=g.fens[base];
  R.v = { base, retCur: opts.retCur!=null ? opts.retCur : R.cur, title: opts.title||'וריאציה', fix: opts.fix||null, fens:[fen], moves:[], an:[R.an[base]||null], res:[], exp:[], cur:0, id: Math.random() };
  $('#varBar').classList.remove('hidden');
  document.body.classList.add('in-var');
}
function exitVariation(render=true){
  if(!R.v) return; const ret=R.v.retCur; R.v=null; $('#varBar').classList.add('hidden'); document.body.classList.remove('in-var');
  board.clearSel();
  R.cur=Math.max(0, Math.min(R.game.fens.length-1, ret));
  if(render){ renderReview(); if(NAR.on) say('חזרה לניתוח המשחק.'); }
}
function fixMove(k){
  if(PVPreview.active) return;
  const g=R.game; const mv=g.moves[k]; const res=R.res[k]; if(!mv || !res) return;
  const f=explainFix(mv, R.an[k], R.an[k+1], res); if(!f){ toast('אין מהלך טוב יותר להצגה'); return; }
  const pv=(R.an[k] && R.an[k].lines[0] && R.an[k].lines[0].pv || []).slice();
  startVariation(k, {retCur:R.cur, title:`תיקון של ${san(moveNo(k)+mv.san)}`, fix:{k, html:f.html, played:mv, pv, fen:g.fens[k]}});
  varPush(f.best);
  renderReview();
  if(innerWidth<900) window.scrollTo({top:0, behavior:'smooth'});
  if(NAR.on) say(`התיקון: ${spSan(f.best.san)}. ${speakHtml(f.html[0]||'')}`);
}
function varPush(m){
  const v=R.v; const fenBefore=v.fens[v.cur]; const c=new Chess(fenBefore);
  const mm = typeof m==='string' ? mvFromUci(c, m) : c.move({from:m.from, to:m.to, promotion:m.promotion||'q'});
  if(!mm) return null;
  // truncate anything after the current position (new branch)
  v.fens.length=v.cur+1; v.moves.length=v.cur; v.an.length=v.cur+1; v.res.length=v.cur; v.exp.length=v.cur;
  v.moves.push({san:mm.san, uci:mm.from+mm.to+(mm.promotion||''), from:mm.from, to:mm.to, color:mm.color, piece:mm.piece, captured:mm.captured, promotion:mm.promotion, flags:mm.flags, fenBefore, fenAfter:c.fen()});
  v.fens.push(c.fen()); v.an.push(null); v.cur++;
  varAnalyze(v.cur-1); varAnalyze(v.cur);
  return mm;
}
async function varAnalyze(j){
  const v=R.v; if(!v || v.an[j]) return; const fen=v.fens[j]; if(!fen) return;
  if(v.pending && v.pending[fen]) return; v.pending=v.pending||{}; v.pending[fen]=true;
  let an=terminalInfo(fen); if(!an) an=await coach.search(fen, {depth:12, multipv:MULTI_PV});
  if(v.pending) delete v.pending[fen];
  if(R.v!==v || v.fens[j]!==fen || !an) return;
  v.an[j]=an; varCompute(j-1); varCompute(j);
  if(currentTab==='review') renderReview();
}
function varCompute(k){
  const v=R.v; if(!v || k<0 || k>=v.moves.length || !v.an[k] || !v.an[k+1]) return;
  if(k===0 && v.fix) return; // the fix itself has its own explanation
  const prev = k>0 ? v.res[k-1] : null;
  const res=classify(v.moves[k], v.an[k], v.an[k+1], 999, 0, prev?prev.cls:null, k>0?v.moves[k-1]:null);
  v.res[k]=res; v.exp[k]=explainMove(v.moves[k], v.an[k], v.an[k+1], res, null);
}
function varGoto(i){ const v=R.v; if(!v) return; v.cur=Math.max(0, Math.min(v.fens.length-1, i)); board.clearSel(); renderReview(); }
function varMoveNo(v, k){ // SAN number for variation move k
  const fen=v.fens[k]; const parts=fen.split(' '); const no=+parts[5]||1; return parts[1]==='w' ? no+'. ' : no+'... ';
}
async function varEngineMove(){
  const v=R.v; if(!v) return; const j=v.cur; const fen=v.fens[j];
  if(new Chess(fen).game_over()){ toast('המשחק בעמדה הזו נגמר'); return; }
  let an=v.an[j]; if(!an){ toast('המנוע חושב…', 1500); an=await coach.search(fen, {depth:12, multipv:1}); if(R.v!==v || v.fens[j]!==fen || !an) return; v.an[j]=an; }
  const u=an.lines[0] && an.lines[0].pv && an.lines[0].pv[0]; if(!u) return;
  v.cur=j; const m=varPush(u); if(m && NAR.on) say('המנוע משחק: '+spSan(m.san));
  renderReview();
}
function reviewUserMove(from, to){
  if(PVPreview.active || !R.game) return;
  if(!R.v) startVariation(R.cur, {retCur:R.cur, title:`וריאציה חופשית מ-${R.cur?san(moveNo(R.cur-1)+R.game.moves[R.cur-1].san):'עמדת הפתיחה'}`});
  const m=varPush({from, to, promotion:'q'}); if(!m) return;
  if(NAR.on) say(spSan(m.san));
  renderReview();
}
function reviewFen(){ if(!R.game) return null; return R.v ? R.v.fens[R.v.cur] : R.game.fens[R.cur]; }
function navTo(where){
  if(PVPreview.active){
    if(where==='next') stepLinePreview(1);
    else if(where==='prev') stepLinePreview(-1);
    else if(where==='first') stepLinePreview(-999);
    else stepLinePreview(999);
    return;
  }
  if(R.v){ const v=R.v; varGoto(where==='first'?0: where==='last'?1e9 : where==='prev'? v.cur-1 : v.cur+1); return; }
  goto(where==='first'?0: where==='last'?1e9 : where==='prev'? R.cur-1 : R.cur+1);
}
function renderVariation(){
  const g=R.game, v=R.v; const i=v.cur; const fen=v.fens[i];
  const mv=i>0?v.moves[i-1]:null; const isFix = v.fix && i===1; const res = i>0 && !isFix ? v.res[i-1] : null;
  const arrows=[];
  if(i===0 && v.fix){ const b=v.moves[0]; if(b) arrows.push({from:b.from, to:b.to, color:'#81b64c'}); const p=v.fix.played; arrows.push({from:p.from, to:p.to, color:'#ca3431', w:12, op:.55}); }
  else arrows.push(...positionArrows(v.an[i], i>0?v.an[i-1]:null, mv, res));
  const c=new Chess(fen); let chk=null; if(c.in_check()){ const b=parseFen(fen); chk=Object.keys(b).find(s=>b[s].type==='k'&&b[s].color===c.turn()); }
  const badge = isFix ? {sq:mv.to, sym:'★', color:CLS.best.hex} : (res ? {sq:mv.to, sym:CLS[res.cls].sym, color:CLS[res.cls].hex} : null);
  board.set({fen, flip:R.flip, hl: mv?[mv.from,mv.to]:[], arrows, check:chk, badge});
  const an=v.an[i]; if(an) setEvalBar(wpWhite(an), shortEval(an.lines[0], an.stm), R.flip);
  else if(isFix && v.an[0]) setEvalBar(wpWhite(v.an[0]), shortEval(v.an[0].lines[0], v.an[0].stm), R.flip);
  $('#topPlayer').innerHTML=playerLabel(R.flip?'w':'b'); $('#botPlayer').innerHTML=playerLabel(R.flip?'b':'w');
  renderMaterial(g.startFen, g.moves.slice(0, v.base).concat(v.moves.slice(0, i)), fen, R.flip?'w':'b');
  // explanation
  let body='';
  if(isFix){
    const p=v.fix.played;
    body = `<div class="head fixhead">${ci('best')}<span>התיקון: ${san(varMoveNo(v,0)+mv.san)} במקום ${san(p.san)}</span></div><div class="small muted">למה ${san(mv.san)} טוב יותר:</div><ul>${v.fix.html.map(x=>`<li>${x}</li>`).join('')}</ul>`;
  } else if(i===0){
    body = v.fix ? `<div class="head">🔧 העמדה לפני ${san(moveNo(v.fix.k)+v.fix.played.san)}</div><div class="muted">החץ האדום הוא המהלך שנשחק במשחק, והירוק הוא התיקון. לחץ ▶ כדי לראות אותו.</div>`
                 : `<div class="head">🔀 וריאציה חופשית</div><div class="muted">הזז כלי על הלוח כדי לבדוק רעיון משלך.</div>`;
  } else if(!res){
    body = `<div class="head">${san(varMoveNo(v,i-1)+mv.san)}</div><div class="muted">המאמן בודק את המהלך…</div>`;
  } else {
    const e=v.exp[i-1]; const anB=v.an[i-1], anA=v.an[i];
    body = `<div class="head">${ci(res.cls)}<span>${san(varMoveNo(v,i-1)+mv.san)} – ${CLS[res.cls].he}</span></div><ul>${e.html.map(x=>`<li>${x}</li>`).join('')}</ul>
      <div class="evalline">הערכה: ${san(evalText(anB.lines[0], anB.stm))} ← לפני · אחרי → ${san(evalText(anA.lines[0], anA.stm))}</div>`;
  }
  if(c.in_checkmate()) body += `<div class="varnote"><b>מט!</b> הווריאציה הסתיימה.</div>`;
  else if(c.game_over()) body += `<div class="varnote">תיקו – הווריאציה הסתיימה.</div>`;
  body += mpvHtml(fen, v.an[i], {pending:!v.an[i]});
  if(v.fix && v.fix.pv && v.fix.pv.length) body += `<div class="fixrow"><button class="btn" id="lineBtn">הראה המשך מומלץ</button></div>`;
  // variation move list
  let ml=''; v.moves.forEach((m,k)=>{ const fen0=v.fens[k]; const w=fen0.split(' ')[1]==='w';
    if(w || k===0) ml+=`<span class="vno">${varMoveNo(v,k).trim()}</span>`;
    const r=v.res[k]; const isF = v.fix && k===0;
    ml+=`<span class="vm${isF?' fix':''}${k+1===i?' cur':''}" data-k="${k+1}">${isF?ci('best'):(r?ci(r.cls):'')}${m.san}</span> `; });
  const head = `<div class="opening">🔀 ${v.title} · <a href="#" id="varBackLink">חזרה לניתוח המשחק</a></div>`;
  $('#explainBox').innerHTML = body + `<div class="varmoves" id="varMoves">${ml || '<span class="muted">…</span>'}</div>
    <div class="varnote">אפשר להמשיך לשחק מכאן בשני הצדדים (גרור או לחץ על כלי), ללחוץ "🤖 תשובת המנוע", או לעבור בין המהלכים בחצים.${v.fix&&v.fix.pv&&v.fix.pv.length?' "הראה המשך מומלץ" מדפדף בקו המנוע, ו"חזור למשחק" מחזיר לוריאציה הזו.':''}</div>
`;
  $('#openingName').innerHTML = head;
  $$('#varMoves .vm').forEach(el=>el.onclick=()=>varGoto(+el.dataset.k));
  const lineBtn=$('#lineBtn'); if(lineBtn) lineBtn.onclick=()=>previewFixLine();
  $('#varBackLink').onclick=e=>{ e.preventDefault(); exitVariation(); };
  $$('.mv').forEach(el=>el.classList.toggle('cur', +el.dataset.ply===v.base+(v.fix?1:0)));
  renderGraphCursor();
}

/* ================= Read-only PV preview ================= */
// Does not touch R.cur, R.v, or the live game. Exit redraws whatever was on the board.
const PVPreview = {active:false};
const PREVIEW_LOCK = ['navFirst','navPrev','navNext','navLast','navFlip','hintBtn','undoBtn','whyBtn','playFlip','autoBtn','varEngineBtn','varBackBtn'];
function setPreviewLocks(on){ PREVIEW_LOCK.forEach(id=>{ const b=$('#'+id); if(b) b.disabled=!!on; }); }
function enterLinePreview(opts){
  const line=buildLine(opts.fen, opts.pv);
  if(!line.moves.length){ toast('אין המשך להצגה'); return; }
  if(typeof stopAuto==='function') stopAuto();
  board.clearSel();
  Object.assign(PVPreview, {
    active:true, idx:Math.min(1, line.fens.length-1), fens:line.fens, moves:line.moves,
    movesBefore:opts.movesBefore||[], startFen:opts.startFen||null, topColor:opts.topColor,
    flip:!!opts.flip, title:opts.title||'המשך מומלץ', scoreText:opts.scoreText||'', wp:opts.wp,
    tab:currentTab,
  });
  document.body.classList.add('in-preview');
  $('#pvBar').classList.remove('hidden');
  setPreviewLocks(true);
  renderLinePreview();
  if(innerWidth<900) window.scrollTo({top:0, behavior:'smooth'});
  if(typeof NAR!=='undefined' && NAR.on && typeof say==='function') say('המשך מומלץ. אפשר לדפדף עם הבא והקודם.');
}
function exitLinePreview(render=true){
  if(!PVPreview.active) return;
  PVPreview.active=false;
  document.body.classList.remove('in-preview');
  $('#pvBar').classList.add('hidden');
  setPreviewLocks(false);
  board.clearSel();
  if(!render) return;
  if(currentTab==='review') renderReview(); else if(typeof renderPlay==='function') renderPlay();
}
function stepLinePreview(d){
  if(!PVPreview.active) return;
  const max=PVPreview.fens.length-1;
  PVPreview.idx=Math.max(0, Math.min(max, PVPreview.idx+d));
  renderLinePreview();
}
function renderLinePreview(){
  const S=PVPreview; if(!S.active) return;
  const i=S.idx, fen=S.fens[i], mv=i>0?S.moves[i-1]:null;
  const c=new Chess(fen); let chk=null;
  if(c.in_check()){ const b=parseFen(fen); chk=Object.keys(b).find(s=>b[s].type==='k'&&b[s].color===c.turn()); }
  const arrows=[];
  if(i<S.moves.length){ const nx=S.moves[i]; arrows.push({from:nx.from, to:nx.to, color:'#81b64c', w:18, op:.8}); }
  board.set({fen, flip:S.flip, hl:mv?[mv.from,mv.to]:[], arrows, check:chk, badge:mv?{sq:mv.to, sym:'★', color:CLS.best.hex}:null, sel:null, dots:[], hint:null});
  if(S.wp!=null) setEvalBar(S.wp, S.scoreText||'', S.flip);
  if(S.tab==='review' && R.game){
    $('#topPlayer').innerHTML=playerLabel(S.flip?'w':'b');
    $('#botPlayer').innerHTML=playerLabel(S.flip?'b':'w');
  } else if(S.tab==='play' && typeof LEVELS!=='undefined'){
    const lvl=LEVELS[P.level];
    const me=`<span class="sw" style="background:${P.userColor==='w'?'#fff':'#222'}"></span><b>אתה</b>`;
    const bot=`<span class="sw" style="background:${P.userColor==='w'?'#222':'#fff'}"></span><b>המאמן</b> <span class="muted">(רמה ${P.level+1}, <bdi dir="ltr">${lvl.elo}</bdi>)</span>${P.thinking?' <span class="muted small">חושב…</span>':''}`;
    const userBottom=(P.userColor==='w')!==P.flip;
    $('#topPlayer').innerHTML=userBottom?bot:me; $('#botPlayer').innerHTML=userBottom?me:bot;
  }
  renderMaterial(S.startFen, S.movesBefore.concat(S.moves.slice(0, i)), fen, S.topColor);
  const n=S.fens.length-1;
  $('#pvTitle').textContent=S.title;
  $('#pvScore').textContent=S.scoreText||'';
  $('#pvPrevBtn').disabled=i<=0;
  $('#pvNextBtn').disabled=i>=n;
  $('#pvCount').innerHTML=i===0?'עמדת המוצא':`<bdi class="san">${esc(mv.san)}</bdi> · ${i}/${n}`;
  if(currentTab==='review'){
    const bits=S.moves.map((m,k)=>`<span class="vm${k+1===i?' cur':''}" data-k="${k+1}">${esc(m.san)}</span>`).join(' ');
    $('#openingName').innerHTML='המשך מומלץ · תצוגה בלבד';
    $('#explainBox').innerHTML=`<div class="head">המשך מומלץ</div>
      <div class="muted">הלוח מציג את קו המנוע בלבד, והמהלכים הרגילים מושבתים. ${S.scoreText?`הערכת הקו: <bdi class="san">${esc(S.scoreText)}</bdi>. `:''}"חזור למשחק" מחזיר את הלוח בדיוק למצב הקודם.</div>
      <div class="varmoves" id="pvMoves">${bits}</div>
      <div class="varnote">הקודם והבא מדפדפים בהמשך. אפשר גם עם החצים במקלדת.</div>`;
    $$('#pvMoves .vm').forEach(el=>el.onclick=()=>{ S.idx=+el.dataset.k; renderLinePreview(); });
  }
}
function previewBestLine(k){
  const g=R.game, an=R.an[k]; if(!g||!an||!an.lines||!an.lines[0]) return;
  const pv=an.lines[0].pv; if(!pv||!pv.length){ toast('אין המשך להצגה'); return; }
  enterLinePreview({
    fen:g.fens[k], pv, movesBefore:g.moves.slice(0,k), startFen:g.startFen,
    topColor:R.flip?'w':'b', flip:R.flip, title:'המשך מומלץ',
    scoreText:shortEval(an.lines[0], an.stm), wp:wpWhite(an),
  });
}
function previewFixLine(){
  const v=R.v; if(!v||!v.fix||!v.fix.pv||!v.fix.pv.length) return;
  const g=R.game, an=R.an[v.fix.k];
  enterLinePreview({
    fen:v.fix.fen||g.fens[v.fix.k], pv:v.fix.pv, movesBefore:g.moves.slice(0, v.fix.k), startFen:g.startFen,
    topColor:R.flip?'w':'b', flip:R.flip, title:'המשך מומלץ',
    scoreText:an?shortEval(an.lines[0], an.stm):'', wp:an?wpWhite(an):null,
  });
}

/* ================= Review state & UI ================= */
const R = { v:null, openingHtml:'', game:null, an:[], res:[], exp:[], cur:0, flip:false, token:0, analyzing:false, userColor:null, opening:null, bookLen:0, ratings:null };
let coach=null, board=null;

function userColorFor(headers){
  const names=[LS.get('chesscom_user','Nibl82'), LS.get('lichess_user','Igalyuze23')].map(s=>s.toLowerCase());
  if(names.includes((headers.White||'').toLowerCase())) return 'w';
  if(names.includes((headers.Black||'').toLowerCase())) return 'b';
  return null;
}

async function startReview(pgn){
  let g; try{ g=gameFromPgn(pgn); }catch(e){ $('#importMsg').innerHTML='<span style="color:#ff8a87">'+esc(e.message)+'</span>'; return; }
  if(PVPreview.active) exitLinePreview(false);
  if(coach) coach.cancel(); stopAuto();
  const token=++R.token;
  Object.assign(R, {game:g, an:new Array(g.fens.length).fill(null), res:[], exp:[], cur:0, analyzing:true, ratings:null});
  R.v=null; $('#varBar').classList.add('hidden'); document.body.classList.remove('in-var'); delete document.body.dataset.analysis;
  R.userColor = userColorFor(g.headers);
  R.flip = R.userColor==='b';
  const op = detectOpening(g.moves.map(m=>m.san));
  R.opening = op; R.bookLen = op ? op.moves.length : 0;
  ['#explainCard','#graphCard','#progressCard'].forEach(s=>$(s).classList.remove('hidden')); document.body.classList.add('has-game');
  $('#summaryCard').classList.add('hidden');
  R.openingHtml = op ? `📖 ${op.he} <span class="muted">(${op.en})</span>` : (g.headers.Opening ? '📖 '+esc(g.headers.Opening) : '');
  $('#openingName').innerHTML = R.openingHtml;
  renderMoves(); renderReview();
  const depth=Math.min(30, Math.max(1, +$('#depthSel').value || 14)); const N=g.fens.length; const t0=performance.now();
  for(let i=0;i<N;i++){
    if(token!==R.token) return;
    const fen=g.fens[i];
    let an = terminalInfo(fen);
    if(!an){ an = await coach.search(fen, {depth, multipv:MULTI_PV}); }
    if(token!==R.token || !an) return;
    R.an[i]=an;
    if(i>0) computeMove(i-1);
    const pct=Math.round((i+1)/N*100); $('#progressBar').style.width=pct+'%';
    const el=(performance.now()-t0)/1000, eta=Math.round(el/(i+1)*(N-i-1));
    $('#progressText').textContent=`מנתח… ${i+1}/${N} עמדות · נותרו כ-${eta} שניות`;
    if(i % 2===1 || i===N-1){ renderMoves(); renderGraph(); if(R.cur===i || R.cur===i+1 || R.cur===0) renderReview(); }
  }
  R.analyzing=false; $('#progressCard').classList.add('hidden');
  renderMoves(); renderGraph(); renderSummary(); renderReview();
  document.body.dataset.analysis='done';
  announceGameRating();
}
function computeMove(k){
  const mv=R.game.moves[k];
  const prev = k>0 && R.res[k-1] ? R.res[k-1].cls : null;
  const res = classify(mv, R.an[k], R.an[k+1], k, R.bookLen, prev, k>0?R.game.moves[k-1]:null);
  res.phase = phaseOf(mv.fenBefore, k);
  R.res[k]=res; R.exp[k]=explainMove(mv, R.an[k], R.an[k+1], res, R.opening);
}
function goto(i, fromAuto){ if(!R.game || PVPreview.active) return; if(R.v) exitVariation(false); if(!fromAuto) stopAuto(); const prev=R.cur; R.cur=Math.max(0, Math.min(R.game.fens.length-1, i)); renderReview(); if(!fromAuto && R.cur!==prev) narrateReview(R.cur); }

function playerLabel(color){
  const h=R.game?R.game.headers:{}; const name = color==='w'?(h.White||'לבן'):(h.Black||'שחור'); const elo = color==='w'?h.WhiteElo:h.BlackElo;
  const you = R.userColor===color ? ' <span class="tag">אתה</span>':'';
  const gr = R.ratings && R.ratings[color] && R.ratings[color].rating!=null ? R.ratings[color].rating : null;
  const chip = gr!=null ? ` <span class="grchip" title="דירוג המשחק לפי דיוק המהלכים">~<bdi dir="ltr">${gr}</bdi></span>` : '';
  return `<span class="sw" style="background:${color==='w'?'#fff':'#222'}"></span><b style="direction:ltr">${esc(name)}</b>${elo?` <span class="muted">(${esc(elo)})</span>`:''}${chip}${you}`;
}
function renderReview(){
  if(currentTab!=='review') return;
  if(PVPreview.active) return renderLinePreview();
  const g=R.game; if(!g){ board.set({fen:new Chess().fen(), hl:[], arrows:[], badge:null, flip:R.flip}); setEvalBar(50,'0.0',R.flip); renderMaterial(null, [], new Chess().fen(), R.flip?'w':'b'); return; }
  if(R.v) return renderVariation();
  $('#openingName').innerHTML = R.openingHtml;
  const i=R.cur; const fen=g.fens[i];
  const mv=i>0?g.moves[i-1]:null; const res=i>0?R.res[i-1]:null;
  const arrows=positionArrows(R.an[i], i>0?R.an[i-1]:null, mv, res);
  const c=new Chess(fen); let chk=null; if(c.in_check()){ const b=parseFen(fen); chk=Object.keys(b).find(s=>b[s].type==='k'&&b[s].color===c.turn()); }
  board.set({fen, flip:R.flip, hl: mv?[mv.from,mv.to]:[], arrows, check:chk, badge: res?{sq:mv.to, sym:CLS[res.cls].sym, color:CLS[res.cls].hex}:null});
  const an=R.an[i]; if(an) setEvalBar(wpWhite(an), shortEval(an.lines[0], an.stm), R.flip); 
  $('#topPlayer').innerHTML=playerLabel(R.flip?'w':'b'); $('#botPlayer').innerHTML=playerLabel(R.flip?'b':'w');
  renderMaterial(g.startFen, g.moves.slice(0,i), fen, R.flip?'w':'b');
  // explanation
  const box=$('#explainBox');
  const mpv = mpvHtml(fen, an, {pending:R.analyzing && !an});
  if(!mv){ box.innerHTML = `<div class="head">♟️ עמדת הפתיחה</div><div class="muted">השתמש בחצים ← → או לחץ על מהלך כדי לעבור על המשחק. ${R.analyzing?'הניתוח רץ ברקע…':'הסיכום המלא נמצא למטה.'}</div>`+mpv; }
  else if(!res){ box.innerHTML = `<div class="head">${san(moveNo(i-1)+mv.san)}</div><div class="muted">מנתח את המהלך הזה…</div>`+mpv; }
  else {
    const e=R.exp[i-1]; const anB=R.an[i-1], anA=R.an[i];
    const bu=anB.lines[0].pv && anB.lines[0].pv[0];
    const actions = (isWeakCls(res.cls) && bu && bu!==mv.uci)
      ? `<div class="fixrow"><button class="btn primary" id="fixBtn" title="הצג את המהלך הטוב יותר על הלוח, עם הסבר, והמשך לשחק ממנו">🔧 תקן את המהלך</button><button class="btn" id="lineBtn" title="דיפדוף בהמשך שהמנוע ממליץ, בלי לשנות את המשחק">הראה המשך מומלץ</button></div>` : '';
    box.innerHTML = `<div class="head">${ci(res.cls)}<span>${san(moveNo(i-1)+mv.san)} – ${CLS[res.cls].he}</span></div>
      <ul>${e.html.map(x=>`<li>${x}</li>`).join('')}</ul>
      <div class="evalline">הערכה: ${san(evalText(anB.lines[0], anB.stm))} ← לפני · אחרי → ${san(evalText(anA.lines[0], anA.stm))} · דיוק המהלך: ${Math.round(res.acc)}%</div>`+mpv+actions;
    if($('#fixBtn')) $('#fixBtn').onclick=()=>fixMove(i-1);
    if($('#lineBtn')) $('#lineBtn').onclick=()=>previewBestLine(i-1);
  }
  $$('.mv').forEach(el=>el.classList.toggle('cur', +el.dataset.ply===i));
  const cur=$('.mv.cur'); if(cur){ const box2=$('#movesBox'); const r1=cur.getBoundingClientRect(), r2=box2.getBoundingClientRect(); if(r1.top<r2.top||r1.bottom>r2.bottom) box2.scrollTop += r1.top-r2.top-box2.clientHeight/2; }
  renderGraphCursor();
}
function moveNo(k){ return Math.floor(k/2)+1 + (k%2===0?'. ':'... '); }
function renderMoves(){
  const g=R.game; if(!g) return; let h='<table>';
  for(let k=0;k<g.moves.length;k+=2){
    const cell=j=>{ if(j>=g.moves.length) return '<td></td>'; const r=R.res[j]; return `<td><span class="mv" data-ply="${j+1}">${r?ci(r.cls):''}${g.moves[j].san}</span></td>`; };
    h+=`<tr><td class="no">${k/2+1}.</td>${cell(k)}${cell(k+1)}</tr>`;
  }
  $('#movesBox').innerHTML=h+'</table>';
  $$('#movesBox .mv').forEach(el=>el.onclick=()=>{ if(PVPreview.active){ toast('לחץ על "חזור למשחק" כדי לנווט במשחק'); return; } goto(+el.dataset.ply); });
  $$('.mv').forEach(el=>el.classList.toggle('cur', +el.dataset.ply===R.cur));
}
function renderGraph(){
  const g=R.game; if(!g) return; const N=g.fens.length; const W=1000,H=100;
  const pts=[]; for(let i=0;i<N;i++){ if(!R.an[i]) break; pts.push([N>1? i/(N-1)*W : 0, H - wpWhite(R.an[i])/100*H]); }
  let s=`<rect x="0" y="0" width="${W}" height="${H}" fill="#3a3834"/><line x1="0" y1="50" x2="${W}" y2="50" stroke="#ffffff30" stroke-width="1" vector-effect="non-scaling-stroke"/>`;
  if(pts.length){ s+=`<path d="M0,${H} L${pts.map(p=>p.join(',')).join(' L')} L${pts[pts.length-1][0]},${H} Z" fill="#f2f2f2"/>`; }
  R.res.forEach((r,k)=>{ if(!r || !['blunder','mistake','miss','brilliant','great'].includes(r.cls)) return; const x=(k+1)/(N-1)*W; const y=H-wpWhite(R.an[k+1])/100*H; s+=`<circle cx="${x}" cy="${y}" r="4.5" fill="${CLS[r.cls].hex}" stroke="#000" stroke-width="1" vector-effect="non-scaling-stroke"/>`; });
  s+=`<line id="gcur" x1="0" y1="0" x2="0" y2="${H}" stroke="#81b64c" stroke-width="2" vector-effect="non-scaling-stroke"/>`;
  $('#graph').innerHTML=s; renderGraphCursor();
}
function renderGraphCursor(){ const l=$('#gcur'); if(!l||!R.game) return; const N=R.game.fens.length; const x=N>1?R.cur/(N-1)*1000:0; l.setAttribute('x1',x); l.setAttribute('x2',x); }

const PRACTICE = {
  hanging:['בדיקת "כלים תלויים" לפני כל מהלך','לפני שאתה לוחץ: איזה כלי שלי לא מוגן? מה היריב יכול לאכול אחרי המהלך?'],
  ignoredThreat:['לשים לב לאיומים של היריב','אחרי כל מהלך של היריב, שאל: "מה הוא מאיים לעשות עכשיו?"'],
  allowedFork:['טקטיקה: מזלגות','פתור פאזלים בנושא Fork (מזלג), במיוחד מזלגות של פרש.'],
  missedFork:['טקטיקה: מזלגות','פתור פאזלים בנושא Fork (מזלג), במיוחד מזלגות של פרש.'],
  allowedPin:['טקטיקה: הצמדות','פאזלים בנושא Pin, ושים לב לכלים שעומדים על אותו קו עם המלך או המלכה.'],
  missedCapture:['לחפש לקיחות חינמיות','בכל מהלך עבור על "שחים, לקיחות, איומים" (Checks, Captures, Threats).'],
  missedMate:['תרגילי מט','פתור פאזלים של מט ב-1 עד מט ב-3 כל יום.'],
  allowedMate:['בטיחות המלך','שים לב לשורה האחורית ולכלים שתוקפים את המלך שלך.'],
  lostMaterial:['חישוב חילופים','ספור תוקפים ומגינים לפני חילוף, ותבדוק מה נשאר בסוף.'],
};
/* Estimated performance Elo for this game only ("דירוג המשחק").
 *
 * Input is the accuracy the summary already uses. Each move scores 0–100 from
 * the drop in win probability (moveAccuracy, the Lichess / CAPS-style curve).
 * A side's accuracy is the mean of the arithmetic mean and a capped harmonic
 * mean, so one blunder pulls the number down.
 *
 * That accuracy maps to an Elo on 100–3000, rounded to the nearest 10:
 *   • From 68% up, the line fitted by GM hissha to Chess.com rapid games
 *     (https://www.chess.com/blog/hissha/accuracy-and-ratings-on-chess-com):
 *       Elo = (accuracy − 64) × 100
 *     68% → 400, 75.5% → 1150, 79% → 1500, 84% → 2000, 94% and above → 3000.
 *   • Below 68% that line falls under 400 and then goes negative, so 0–68%
 *     eases from 100 up to 400:
 *       Elo = 100 + 300 × (accuracy / 68) ^ 1.7
 * Fewer than 10 analyzed moves for a side still gets a number, marked as less
 * reliable. This is not stored as a player rating.
 */
const GAME_RATING_MIN_MOVES = 10;
function eloFromAccuracy(acc){
  const a = Math.max(0, Math.min(100, +acc || 0));
  let elo = a >= 68 ? (a - 64) * 100 : 100 + 300 * Math.pow(a / 68, 1.7);
  elo = Math.max(100, Math.min(3000, elo));
  return Math.round(elo / 10) * 10;
}
function heCount(n, one, many){ return n+' '+(n===1?one:many); }
function sideReviewStats(color){
  const g=R.game;
  const all=g.moves.map((m,k)=>k).filter(k=>g.moves[k].color===color);
  const idx=all.filter(k=>R.res[k]);
  const counts={}; CLS_ORDER.forEach(k=>counts[k]=0); idx.forEach(k=>counts[R.res[k].cls]++);
  if(!idx.length) return {acc:null, rating:null, counts, idx, n:0, short:true, partial:all.length>0};
  const accs=idx.map(k=>R.res[k].acc);
  const mean=accs.reduce((a,b)=>a+b,0)/accs.length;
  const harm=accs.length/accs.reduce((a,b)=>a+1/Math.max(5,b),0);
  const acc=(mean+harm)/2;
  return {acc, rating:eloFromAccuracy(acc), counts, idx, n:idx.length, short:idx.length<GAME_RATING_MIN_MOVES, partial:idx.length<all.length};
}
function ratingHeading(color){
  if(R.userColor===color) return 'דירוג המשחק שלך';
  if(R.userColor && R.userColor!==color) return 'דירוג היריב';
  return color==='w' ? 'דירוג המשחק של הלבן' : 'דירוג המשחק של השחור';
}
function ratingSub(color){
  const h=R.game?R.game.headers:{};
  const name=color==='w'?(h.White||'לבן'):(h.Black||'שחור');
  const side=color==='w'?'לבן':'שחור';
  return R.userColor ? side+' · '+esc(name) : esc(name);
}
function gameRatingSpeech(){
  const r=R.ratings; if(!r) return '';
  const order=R.userColor==='b'?['b','w']:['w','b'];
  const bits=[];
  for(const c of order){
    const s=r[c]; if(!s || s.rating==null) continue;
    const acc=s.acc==null?'':` דיוק ${Math.round(s.acc)} אחוז.`;
    bits.push(`${ratingHeading(c)}: ${s.rating}.${acc}`);
  }
  if(!bits.length) return '';
  let t=bits.join(' ');
  if(order.some(c=>r[c] && (r[c].short || r[c].partial))) t+=' האומדן פחות אמין כי נותחו מעט מהלכים.';
  return t;
}
function announceGameRating(){
  if(typeof NAR==='undefined' || !NAR.on || typeof say!=='function') return;
  const t=gameRatingSpeech(); if(t) say(t, {interrupt:false});
}
function renderSummary(){
  const g=R.game; if(!g) return; const box=$('#summaryBox');
  const stats={w:sideReviewStats('w'), b:sideReviewStats('b')};
  R.ratings=stats;
  const order=R.userColor==='b'?['b','w']:['w','b'];
  let s=`<h3 style="margin-top:0">דירוג המשחק</h3><div class="acc">${order.map(c=>{
    const st=stats[c];
    const elo=st.rating==null?'—':'~'+st.rating;
    const accTxt=st.acc==null?'—':st.acc.toFixed(1)+'%';
    const errs=[
      heCount(st.counts.inaccuracy,'אי-דיוק','אי-דיוקים'),
      heCount(st.counts.mistake,'טעות','טעויות'),
      heCount(st.counts.blunder,'טעות גסה','טעויות גסות'),
      heCount(st.counts.miss,'החמצה','החמצות'),
    ].map(t=>`<span>${t}</span>`).join('');
    let flag='';
    if(st.n===0) flag='<div class="small flag">אין מהלכים שנותחו</div>';
    else if(st.partial && st.short) flag='<div class="small flag">פחות אמין — מעט מהלכים, והניתוח לא הסתיים</div>';
    else if(st.partial) flag='<div class="small flag">פחות אמין — הניתוח לא הסתיים</div>';
    else if(st.short) flag='<div class="small flag">פחות אמין — מעט מהלכים</div>';
    return `<div class="accbox ${c==='w'?'white':'black'}${R.userColor===c?' you':''}" data-side="${c}" data-rating="${st.rating==null?'':st.rating}" data-acc="${st.acc==null?'':st.acc.toFixed(1)}" data-moves="${st.n}" data-short="${st.short?1:0}" data-partial="${st.partial?1:0}"><div class="grhead">${ratingHeading(c)}</div><div class="who">${ratingSub(c)}</div><div class="n elo"><bdi dir="ltr">${elo}</bdi></div><div class="who">דיוק ${accTxt}</div><div class="small muted errline">${errs}</div>${flag}</div>`;
  }).join('')}</div>`;
  s+=`<div class="muted small grnote">אומדן של הרמה שבה כל צד שיחק במשחק הזה, לפי דיוק המהלכים. זה לא דירוג שנשמר בין משחקים.</div>`;
  s+=`<table class="counts"><tr><td></td><td class="num">⚪</td><td class="num">⚫</td></tr>${CLS_ORDER.map(k=>`<tr><td>${ci(k)} ${CLS[k].he}</td><td class="num">${stats.w.counts[k]}</td><td class="num">${stats.b.counts[k]}</td></tr>`).join('')}</table>`;
  const focus = R.userColor || null;
  const pool = g.moves.map((m,k)=>k).filter(k=>R.res[k] && (!focus || g.moves[k].color===focus));
  const key = pool.filter(k=>['blunder','mistake','miss'].includes(R.res[k].cls)).sort((a,b)=>R.res[b].loss-R.res[a].loss).slice(0,4);
  const good = pool.filter(k=>['brilliant','great'].includes(R.res[k].cls)).slice(0,3);
  s+=`<h3 style="margin-top:16px">🔑 רגעי מפתח${focus?' שלך':''}</h3>`;
  if(!key.length) s+='<div class="muted">לא היו טעויות משמעותיות. משחק נקי מאוד! 👏</div>';
  key.forEach(k=>{ const r=R.res[k], m=g.moves[k]; const first=R.exp[k].html.find(x=>x.includes('המהלך הטוב יותר'))||'';
    s+=`<div class="moment" data-ply="${k+1}">${ci(r.cls)} ${san(moveNo(k)+m.san)} – ${CLS[r.cls].he} <span class="muted small">(${r.phase==='opening'?'פתיחה':r.phase==='endgame'?'סיום':'אמצע המשחק'}, ירידה של ${Math.round(r.loss)}% בסיכויי הניצחון)</span><div class="small">${first}</div></div>`; });
  good.forEach(k=>{ const r=R.res[k], m=g.moves[k]; s+=`<div class="moment" data-ply="${k+1}">${ci(r.cls)} ${san(moveNo(k)+m.san)} – ${CLS[r.cls].he} 👏</div>`; });
  // practice
  const tagCount={}; pool.forEach(k=>{ if(['inaccuracy','mistake','blunder','miss'].includes(R.res[k].cls)) R.exp[k].tags.forEach(t=>tagCount[t]=(tagCount[t]||0)+1); });
  const phaseCount={opening:0,middlegame:0,endgame:0}; pool.forEach(k=>{ if(['mistake','blunder','miss'].includes(R.res[k].cls)) phaseCount[R.res[k].phase]++; });
  const tips=[]; const seen=new Set();
  Object.entries(tagCount).sort((a,b)=>b[1]-a[1]).forEach(([t])=>{ const p=PRACTICE[t]; if(p && !seen.has(p[0])){ seen.add(p[0]); tips.push(p); } });
  if(phaseCount.opening>=1) tips.push(['הפתיחה',`רוב הנזק התחיל מוקדם. ${R.opening?`כדאי ללמוד את הרעיונות של <b>${R.opening.he}</b>.`:'כדאי ללמוד 1–2 פתיחות קבועות לעומק.'}`]);
  if(phaseCount.endgame>=1) tips.push(['סיומים','תרגל סיומים בסיסיים: מלך ורגלי, צריחים, והפעלת המלך בסוף המשחק.']);
  if(!tips.length) tips.push(['להמשיך כך','שחק משחקים ארוכים יותר (10+ דקות) ונתח כל הפסד.']);
  s+=`<h3 style="margin-top:16px">🏋️ מה לתרגל</h3><ul>${tips.slice(0,4).map(t=>`<li><b>${t[0]}:</b> ${t[1]}</li>`).join('')}</ul>`;
  const st = focus ? stats[focus] : null;
  if(st && st.acc!=null){ const bad=st.counts.blunder+st.counts.mistake+st.counts.miss; s+=`<div class="muted small" style="margin-top:8px">בשורה התחתונה: דירוג משחק של כ-${st.rating}, דיוק של ${st.acc.toFixed(1)}%, ${st.counts.blunder} טעויות גסות, ${st.counts.mistake} טעויות ו-${st.counts.miss} החמצות. ${bad===0?'משחק מצוין!':'כל טעות גסה שנחסכת שווה הרבה נקודות דירוג.'}</div>`; }
  box.innerHTML=s; $('#summaryCard').classList.remove('hidden');
  $$('#summaryBox .moment').forEach(el=>el.onclick=()=>{ if(PVPreview.active){ toast('לחץ על "חזור למשחק" כדי לנווט במשחק'); return; } goto(+el.dataset.ply); window.scrollTo({top:0,behavior:'smooth'}); });
}

/* ================= Import ================= */
let src='chesscom';
function setSrc(s){
  src=s; $$('#srcSeg button').forEach(b=>b.classList.toggle('on', b.dataset.src===s));
  $('#srcUser').classList.toggle('hidden', s==='pgn'); $('#srcPgn').classList.toggle('hidden', s!=='pgn');
  if(s==='chesscom') $('#userInput').value=LS.get('chesscom_user','Nibl82');
  if(s==='lichess') $('#userInput').value=LS.get('lichess_user','Igalyuze23');
  $('#gamesList').classList.add('hidden'); $('#importMsg').textContent='';
}
function resultFor(g, user){
  const u=user.toLowerCase(); const w=(g.white||'').toLowerCase()===u; const b=(g.black||'').toLowerCase()===u;
  if(g.result==='1/2-1/2') return ['draw','תיקו']; if(!w&&!b) return ['draw', g.result];
  const won = (g.result==='1-0'&&w)||(g.result==='0-1'&&b); return won?['win','ניצחון']:['loss','הפסד'];
}
const TC_HE={bullet:'בולט',blitz:'בליץ',rapid:'רפיד',classical:'קלאסי',daily:'יומי',correspondence:'התכתבות',ultraBullet:'אולטרה-בולט'};
async function fetchGames(){
  const user=$('#userInput').value.trim(); if(!user){ $('#importMsg').textContent='הכנס שם משתמש'; return; }
  LS.set(src==='chesscom'?'chesscom_user':'lichess_user', user);
  $('#importMsg').textContent='מביא משחקים…'; $('#gamesList').classList.add('hidden');
  let games=[];
  try{
    if(src==='chesscom'){
      const r=await fetch(`https://api.chess.com/pub/player/${encodeURIComponent(user.toLowerCase())}/games/archives`);
      if(r.status===404||r.status===410) throw new Error('המשתמש לא נמצא ב-Chess.com'); if(!r.ok) throw new Error('שגיאה מ-Chess.com ('+r.status+')');
      const arch=(await r.json()).archives||[]; if(!arch.length) throw new Error('אין משחקים למשתמש הזה');
      for(let i=arch.length-1;i>=0 && games.length<25 && i>=arch.length-4;i--){
        const rr=await fetch(arch[i]); if(!rr.ok) continue; const js=await rr.json();
        (js.games||[]).filter(x=>x.rules==='chess' && x.pgn).forEach(x=>{ const hd=cleanPgn(x.pgn).headers;
          games.push({white:x.white.username, black:x.black.username, we:x.white.rating, be:x.black.rating, result:hd.Result||'*', end:x.end_time*1000, tc:TC_HE[x.time_class]||x.time_class, pgn:x.pgn, url:x.url}); });
      }
      games.sort((a,b)=>b.end-a.end);
    } else {
      const r=await fetch(`https://lichess.org/api/games/user/${encodeURIComponent(user)}?max=25&pgnInJson=true&opening=true&clocks=false&evals=false`, {headers:{Accept:'application/x-ndjson'}});
      if(r.status===404){ const u=await fetch(`https://lichess.org/api/user/${encodeURIComponent(user)}`).catch(()=>null); if(u && u.ok){ const uj=await u.json(); if(uj.disabled) throw new Error('החשבון סגור ב-Lichess'); throw new Error('Lichess לא החזיר משחקים כרגע (ייתכן חסימה זמנית). נסה שוב בעוד דקה, או הדבק PGN.'); } throw new Error('המשתמש לא נמצא ב-Lichess'); } if(!r.ok) throw new Error('שגיאה מ-Lichess ('+r.status+')');
      const txt=await r.text();
      txt.split('\n').filter(Boolean).forEach(line=>{ const x=JSON.parse(line); if(x.variant!=='standard' && x.variant!=='fromPosition') return; if(!x.moves) return;
        const res = x.winner==='white'?'1-0':x.winner==='black'?'0-1':(x.status==='started'?'*':'1/2-1/2');
        games.push({white:x.players.white.user?x.players.white.user.name:(x.players.white.aiLevel?'Stockfish '+x.players.white.aiLevel:'אנונימי'), black:x.players.black.user?x.players.black.user.name:(x.players.black.aiLevel?'Stockfish '+x.players.black.aiLevel:'אנונימי'), we:x.players.white.rating, be:x.players.black.rating, result:res, end:x.lastMoveAt||x.createdAt, tc:TC_HE[x.speed]||x.speed, pgn:x.pgn, url:'https://lichess.org/'+x.id, opening:x.opening&&x.opening.name}); });
    }
  }catch(e){ $('#importMsg').innerHTML='<span style="color:#ff8a87">'+esc(e.message||'שגיאת רשת')+'</span>'; return; }
  games=games.filter(g=>g.pgn && /\d\.\s*\S/.test(cleanPgn(g.pgn).movetext));
  if(!games.length){ $('#importMsg').textContent='לא נמצאו משחקים רגילים להצגה.'; return; }
  window.__games=games;
  $('#importMsg').textContent=`נמצאו ${games.length} משחקים אחרונים. בחר משחק לניתוח:`;
  const list=$('#gamesList'); list.innerHTML=games.slice(0,25).map((g,i)=>{ const [rc,rt]=resultFor(g,user); const d=new Date(g.end);
    return `<div class="game" data-i="${i}"><div><div class="who"><bdi>${esc(g.white)}</bdi> <span class="muted small">${g.we||''}</span> – <bdi>${esc(g.black)}</bdi> <span class="muted small">${g.be||''}</span></div><div class="meta">${esc(g.tc||'')} · ${d.toLocaleDateString('he-IL')} ${d.toLocaleTimeString('he-IL',{hour:'2-digit',minute:'2-digit'})}${g.opening?' · <bdi>'+esc(g.opening)+'</bdi>':''}</div></div><span class="res ${rc}">${rt}</span></div>`; }).join('');
  list.classList.remove('hidden');
  $$('#gamesList .game').forEach(el=>el.onclick=()=>{ $$('#gamesList .game').forEach(x=>x.style.background=''); el.style.background='#81b64c22'; startReview(games[+el.dataset.i].pgn); if(innerWidth<900) window.scrollTo({top:0,behavior:'smooth'}); });
}
const SAMPLE_PGN = `[Event "Paris Opera"]
[Site "Paris"]
[Date "1858.??.??"]
[White "Paul Morphy"]
[Black "Duke Karl / Count Isouard"]
[Result "1-0"]

1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6 7. Qb3 Qe7 8. Nc3 c6 9. Bg5 b5 10. Nxb5 cxb5 11. Bxb5+ Nbd7 12. O-O-O Rd8 13. Rxd7 Rxd7 14. Rd1 Qe6 15. Bxd7+ Nxd7 16. Qb8+ Nxb8 17. Rd8# 1-0`;
