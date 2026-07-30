(() => {
  "use strict";

  const BLACK = "b";
  const WHITE = "w";
  const EMPTY = null;
  const SIZE = 9;
  const TYPES = ["K", "R", "B", "G", "S", "N", "L", "P"];
  const HAND_TYPES = ["R", "B", "G", "S", "N", "L", "P"];
  const VALUES = { K: 50000, R: 900, B: 800, G: 520, S: 470, N: 330, L: 300, P: 100, "+R": 1120, "+B": 1030, "+S": 530, "+N": 520, "+L": 510, "+P": 500 };
  const LABELS = {
    K: ["王", "K"], R: ["飛", "R"], B: ["角", "B"], G: ["金", "G"], S: ["銀", "S"], N: ["桂", "N"], L: ["香", "L"], P: ["歩", "P"],
    "+R": ["龍", "+R"], "+B": ["馬", "+B"], "+S": ["全", "+S"], "+N": ["圭", "+N"], "+L": ["杏", "+L"], "+P": ["と", "+P"]
  };
  const NAMES = { K:"King", R:"Rook", B:"Bishop", G:"Gold", S:"Silver", N:"Knight", L:"Lance", P:"Pawn" };
  const PROMOTABLE = new Set(["R", "B", "S", "N", "L", "P"]);

  const els = {
    board: document.getElementById("board"), topHand: document.getElementById("topHand"), bottomHand: document.getElementById("bottomHand"),
    topPlayerName: document.getElementById("topPlayerName"), bottomPlayerName: document.getElementById("bottomPlayerName"), topPlayerSide: document.getElementById("topPlayerSide"), bottomPlayerSide: document.getElementById("bottomPlayerSide"),
    turnText: document.getElementById("turnText"), turnPill: document.getElementById("turnPill"), statusTitle: document.getElementById("statusTitle"), statusText: document.getElementById("statusText"), thinking: document.getElementById("thinking"),
    modeSelect: document.getElementById("modeSelect"), difficultySelect: document.getElementById("difficultySelect"), difficultyLabel: document.getElementById("difficultyLabel"), pieceStyleSelect: document.getElementById("pieceStyleSelect"),
    newGameButton: document.getElementById("newGameButton"), undoButton: document.getElementById("undoButton"), rotateButton: document.getElementById("rotateButton"), soundButton: document.getElementById("soundButton"),
    moveHistory: document.getElementById("moveHistory"), moveCount: document.getElementById("moveCount"), promotionModal: document.getElementById("promotionModal"), promoteButton: document.getElementById("promoteButton"), declinePromotionButton: document.getElementById("declinePromotionButton"),
    resultModal: document.getElementById("resultModal"), resultTitle: document.getElementById("resultTitle"), resultText: document.getElementById("resultText"), playAgainButton: document.getElementById("playAgainButton"), closeResultButton: document.getElementById("closeResultButton")
  };

  let state;
  let pendingPromotion = null;
  let aiTimer = null;
  let audioCtx = null;

  function storageGet(key, fallback = null) {
    try { const value = window.localStorage.getItem(key); return value === null ? fallback : value; } catch (_) { return fallback; }
  }
  function storageSet(key, value) {
    try { window.localStorage.setItem(key, value); } catch (_) {}
  }

  function piece(type, color, promoted = false) { return { type, color, promoted }; }
  function clonePiece(p) { return p ? { ...p } : null; }
  function opponent(color) { return color === BLACK ? WHITE : BLACK; }
  function inBounds(r, c) { return r >= 0 && r < SIZE && c >= 0 && c < SIZE; }
  function keyOf(r, c) { return `${r},${c}`; }
  function forward(color) { return color === BLACK ? -1 : 1; }
  function zone(color, row) { return color === BLACK ? row <= 2 : row >= 6; }
  function displayType(p) { return p.promoted ? `+${p.type}` : p.type; }
  function demotedType(p) { return p.type; }

  function initialBoard() {
    const b = Array.from({ length: SIZE }, () => Array(SIZE).fill(EMPTY));
    const back = ["L", "N", "S", "G", "K", "G", "S", "N", "L"];
    for (let c = 0; c < SIZE; c += 1) {
      b[0][c] = piece(back[c], WHITE);
      b[2][c] = piece("P", WHITE);
      b[6][c] = piece("P", BLACK);
      b[8][c] = piece(back[c], BLACK);
    }
    b[1][1] = piece("R", WHITE); b[1][7] = piece("B", WHITE);
    b[7][1] = piece("B", BLACK); b[7][7] = piece("R", BLACK);
    return b;
  }

  function makeState() {
    return {
      board: initialBoard(), turn: BLACK, hands: { b: blankHand(), w: blankHand() }, selected: null, selectedHand: null,
      legalTargets: [], history: [], moveLog: [], mode: els.modeSelect.value, difficulty: els.difficultySelect.value,
      humanColor: BLACK, aiColor: WHITE, gameOver: false, rotated: false, sound: storageGet("shogi-sound") !== "off",
      pieceStyle: storageGet("shogi-piece-style") || "both", lastMove: null
    };
  }
  function blankHand() { return { R:0, B:0, G:0, S:0, N:0, L:0, P:0 }; }
  function clonePosition(pos) {
    return {
      board: pos.board.map(row => row.map(clonePiece)), turn: pos.turn,
      hands: { b:{...pos.hands.b}, w:{...pos.hands.w} }, gameOver: !!pos.gameOver, lastMove: pos.lastMove ? { ...pos.lastMove } : null
    };
  }
  function snapshot() { return { position: clonePosition(state), moveLog: [...state.moveLog] }; }
  function restore(snap) {
    state.board = snap.position.board; state.turn = snap.position.turn; state.hands = snap.position.hands; state.gameOver = snap.position.gameOver; state.lastMove = snap.position.lastMove;
    state.moveLog = [...snap.moveLog]; state.selected = null; state.selectedHand = null; state.legalTargets = [];
  }

  function resetGame() {
    clearTimeout(aiTimer);
    const savedSound = state?.sound ?? storageGet("shogi-sound") !== "off";
    const savedStyle = els.pieceStyleSelect.value || storageGet("shogi-piece-style") || "both";
    state = makeState(); state.sound = savedSound; state.pieceStyle = savedStyle; state.mode = els.modeSelect.value; state.difficulty = els.difficultySelect.value;
    els.promotionModal.hidden = true; els.resultModal.hidden = true; document.body.classList.remove("rotated");
    els.pieceStyleSelect.value = state.pieceStyle; updateModeLabels(); render();
  }

  function updateModeLabels() {
    const local = state.mode === "local";
    els.difficultyLabel.hidden = local;
    els.topPlayerName.textContent = local ? "Player 2" : "Computer";
    els.bottomPlayerName.textContent = local ? "Player 1" : "You";
  }

  function render() {
    renderBoard(); renderHands(); renderHistory(); renderStatus();
    els.undoButton.disabled = state.history.length === 0 || state.gameOver && state.history.length === 0;
    els.soundButton.setAttribute("aria-pressed", String(state.sound));
    els.soundButton.textContent = state.sound ? "♪" : "×";
  }

  function renderBoard() {
    els.board.innerHTML = "";
    els.board.dataset.pieceStyle = state.pieceStyle;
    const checkKing = isInCheck(state, state.turn) ? findKing(state.board, state.turn) : null;
    const targetMap = new Map(state.legalTargets.map(m => [keyOf(m.to.r, m.to.c), m]));
    for (let r = 0; r < SIZE; r += 1) {
      for (let c = 0; c < SIZE; c += 1) {
        const sq = document.createElement("button");
        sq.type = "button"; sq.className = "square"; sq.dataset.row = r; sq.dataset.col = c; sq.setAttribute("role", "gridcell");
        const p = state.board[r][c];
        if (state.selected?.r === r && state.selected?.c === c) sq.classList.add("selected");
        if (state.lastMove && ((state.lastMove.from?.r === r && state.lastMove.from?.c === c) || (state.lastMove.to.r === r && state.lastMove.to.c === c))) sq.classList.add("last-move");
        if (checkKing?.r === r && checkKing?.c === c) sq.classList.add("in-check");
        const move = targetMap.get(keyOf(r,c));
        if (move) sq.classList.add("legal", p ? "capture" : "quiet");
        if (p) sq.appendChild(pieceElement(p));
        sq.setAttribute("aria-label", p ? `${p.color === BLACK ? "Black" : "White"} ${p.promoted ? "promoted " : ""}${NAMES[p.type]} on ${9-c}${String.fromCharCode(97+r)}` : `Empty square ${9-c}${String.fromCharCode(97+r)}`);
        sq.addEventListener("click", onSquareClick);
        els.board.appendChild(sq);
      }
    }
  }

  function pieceElement(p) {
    const div = document.createElement("span"); div.className = `piece ${p.color === BLACK ? "black" : "white"}${p.promoted ? " promoted" : ""}`;
    const [kanji, english] = LABELS[displayType(p)];
    div.innerHTML = `<span class="kanji">${kanji}</span><span class="english">${english}</span>`;
    return div;
  }

  function renderHands() {
    renderHand(WHITE, els.topHand, true); renderHand(BLACK, els.bottomHand, false);
  }
  function renderHand(color, container, top) {
    container.innerHTML = "";
    for (const type of HAND_TYPES) {
      const count = state.hands[color][type];
      if (!count) continue;
      const btn = document.createElement("button"); btn.type = "button";
      btn.className = `hand-piece${top ? " opponent-piece" : ""}${state.selectedHand?.color === color && state.selectedHand?.type === type ? " selected" : ""}`;
      btn.innerHTML = `${LABELS[type][0]}<small>${LABELS[type][1]}</small>${count > 1 ? `<span class="count">${count}</span>` : ""}`;
      btn.setAttribute("aria-label", `${count} captured ${NAMES[type]}${count > 1 ? "s" : ""}`);
      const canUse = !state.gameOver && color === state.turn && (state.mode === "local" || color === state.humanColor) && !isAiTurn();
      btn.disabled = !canUse;
      if (canUse) btn.addEventListener("click", () => selectHand(type, color));
      container.appendChild(btn);
    }
    if (!container.children.length) {
      const empty = document.createElement("span"); empty.textContent = "No pieces in hand"; empty.style.fontSize = ".7rem"; empty.style.color = "var(--muted)"; container.appendChild(empty);
    }
  }

  function renderHistory() {
    els.moveHistory.innerHTML = "";
    els.moveCount.textContent = `${state.moveLog.length} move${state.moveLog.length === 1 ? "" : "s"}`;
    if (!state.moveLog.length) { const li = document.createElement("li"); li.className = "empty-history"; li.textContent = "No moves yet."; els.moveHistory.appendChild(li); return; }
    state.moveLog.forEach(text => { const li = document.createElement("li"); li.textContent = text; els.moveHistory.appendChild(li); });
    els.moveHistory.scrollTop = els.moveHistory.scrollHeight;
  }

  function renderStatus() {
    const blackTurn = state.turn === BLACK;
    const local = state.mode === "local";
    const label = local ? (blackTurn ? "Player 1" : "Player 2") : (blackTurn ? "You" : "Computer");
    els.turnText.textContent = state.gameOver ? "Game over" : `${label} to move`;
    els.turnPill.querySelector(".turn-arrow").textContent = blackTurn ? "▲" : "▼";
    if (state.gameOver) return;
    const check = isInCheck(state, state.turn);
    if (isAiTurn()) { els.statusTitle.textContent = "Computer's move"; els.statusText.textContent = "Looking through legal moves and piece drops."; return; }
    const statusHeading = label === "You" ? (check ? "You are in check" : "Your move") : (check ? `${label} is in check` : `${label}'s move`);
    els.statusTitle.textContent = statusHeading;
    if (state.selectedHand) els.statusText.textContent = `Choose a highlighted square to drop the ${NAMES[state.selectedHand.type]}.`;
    else if (state.selected) els.statusText.textContent = "Choose a highlighted destination, or select another piece.";
    else els.statusText.textContent = "Select a piece on the board, or choose a captured piece to drop.";
  }

  function onSquareClick(event) {
    if (state.gameOver || isAiTurn() || pendingPromotion) return;
    const r = Number(event.currentTarget.dataset.row), c = Number(event.currentTarget.dataset.col);
    const p = state.board[r][c];
    const target = state.legalTargets.find(m => m.to.r === r && m.to.c === c);
    if (target) { chooseMove(target); return; }
    if (state.selectedHand) { clearSelection(); render(); return; }
    if (p && p.color === state.turn && (state.mode === "local" || p.color === state.humanColor)) selectBoardPiece(r,c);
    else { clearSelection(); render(); }
  }

  function selectBoardPiece(r,c) {
    state.selected = { r,c }; state.selectedHand = null;
    state.legalTargets = legalMovesForPiece(state, r, c);
    playTone(340, .035); render();
  }
  function selectHand(type,color) {
    if (state.selectedHand?.type === type) { clearSelection(); render(); return; }
    state.selected = null; state.selectedHand = { type,color };
    state.legalTargets = legalDropsForType(state, color, type, true);
    playTone(380, .035); render();
  }
  function clearSelection() { state.selected = null; state.selectedHand = null; state.legalTargets = []; }

  function chooseMove(move) {
    const variants = move.variants || [move];
    const forced = variants.find(v => v.promote && isForcedPromotion(state.board[move.from?.r]?.[move.from?.c] || {type:move.pieceType,color:state.turn}, move.to.r));
    if (forced) { commitMove(forced); return; }
    if (variants.some(v => v.promote) && variants.some(v => !v.promote)) {
      pendingPromotion = { promote: variants.find(v => v.promote), plain: variants.find(v => !v.promote) };
      els.promotionModal.hidden = false; return;
    }
    commitMove(variants[0]);
  }

  function commitMove(move, ai = false) {
    state.history.push(snapshot());
    const mover = state.turn;
    const notation = notationForMove(state, move);
    applyMoveMutable(state, move);
    state.moveLog.push(notation);
    clearSelection(); pendingPromotion = null; els.promotionModal.hidden = true;
    playTone(move.capture ? 180 : move.drop ? 420 : 280, move.capture ? .09 : .055);
    const nextMoves = generateLegalMoves(state, state.turn, true);
    if (!nextMoves.length) {
      state.gameOver = true;
      const inCheck = isInCheck(state, state.turn);
      const winner = opponent(state.turn);
      showResult(winner, inCheck ? "Checkmate." : "No legal moves remain.");
    }
    render();
    if (!state.gameOver && state.mode === "ai" && state.turn === state.aiColor && !ai) scheduleAi();
  }

  function applyMoveMutable(pos, move) {
    const mover = pos.turn;
    if (move.drop) {
      pos.hands[mover][move.pieceType] -= 1;
      pos.board[move.to.r][move.to.c] = piece(move.pieceType, mover, false);
    } else {
      const p = pos.board[move.from.r][move.from.c];
      const captured = pos.board[move.to.r][move.to.c];
      if (captured) pos.hands[mover][demotedType(captured)] += 1;
      pos.board[move.from.r][move.from.c] = EMPTY;
      pos.board[move.to.r][move.to.c] = { ...p, promoted: p.promoted || !!move.promote };
    }
    pos.lastMove = { from: move.from ? {...move.from} : null, to:{...move.to}, drop:!!move.drop };
    pos.turn = opponent(mover);
  }

  function notationForMove(pos, move) {
    const side = pos.turn === BLACK ? "▲" : "△";
    const square = `${9 - move.to.c}${String.fromCharCode(97 + move.to.r)}`;
    const type = move.pieceType || pos.board[move.from.r][move.from.c].type;
    const action = move.drop ? "*" : move.capture ? "x" : "-";
    return `${side} ${LABELS[type][1]}${action}${square}${move.promote ? "+" : ""}`;
  }

  function pseudoMovesForPiece(pos, r, c) {
    const p = pos.board[r][c]; if (!p) return [];
    const f = forward(p.color), moves = [];
    const addStep = (dr,dc) => { const nr=r+dr,nc=c+dc; if(!inBounds(nr,nc))return; const t=pos.board[nr][nc]; if(!t||t.color!==p.color) moves.push(baseMove(r,c,nr,nc,p,!!t)); };
    const addSlide = (dr,dc) => { let nr=r+dr,nc=c+dc; while(inBounds(nr,nc)){ const t=pos.board[nr][nc]; if(!t) moves.push(baseMove(r,c,nr,nc,p,false)); else { if(t.color!==p.color)moves.push(baseMove(r,c,nr,nc,p,true)); break; } nr+=dr;nc+=dc; } };
    const gold = [[f,-1],[f,0],[f,1],[0,-1],[0,1],[-f,0]];
    const silver = [[f,-1],[f,0],[f,1],[-f,-1],[-f,1]];
    const king = [[-1,-1],[-1,0],[-1,1],[0,-1],[0,1],[1,-1],[1,0],[1,1]];
    if (p.type === "K") king.forEach(d=>addStep(...d));
    else if (p.type === "G" || (p.promoted && ["S","N","L","P"].includes(p.type))) gold.forEach(d=>addStep(...d));
    else if (p.type === "S") silver.forEach(d=>addStep(...d));
    else if (p.type === "N") { addStep(2*f,-1); addStep(2*f,1); }
    else if (p.type === "L") addSlide(f,0);
    else if (p.type === "P") addStep(f,0);
    else if (p.type === "R") { [[-1,0],[1,0],[0,-1],[0,1]].forEach(d=>addSlide(...d)); if(p.promoted)[[-1,-1],[-1,1],[1,-1],[1,1]].forEach(d=>addStep(...d)); }
    else if (p.type === "B") { [[-1,-1],[-1,1],[1,-1],[1,1]].forEach(d=>addSlide(...d)); if(p.promoted)[[-1,0],[1,0],[0,-1],[0,1]].forEach(d=>addStep(...d)); }
    return moves.flatMap(m => promotionVariants(p, r, m.to.r, m));
  }

  function baseMove(fr,fc,tr,tc,p,capture) { return { from:{r:fr,c:fc}, to:{r:tr,c:tc}, pieceType:p.type, promote:false, capture, drop:false }; }
  function promotionVariants(p, fromRow, toRow, move) {
    if (p.promoted || !PROMOTABLE.has(p.type) || !(zone(p.color,fromRow)||zone(p.color,toRow))) return [move];
    if (isForcedPromotion(p,toRow)) return [{...move,promote:true}];
    return [move,{...move,promote:true}];
  }
  function isForcedPromotion(p,toRow) {
    if (p.type === "P" || p.type === "L") return p.color === BLACK ? toRow === 0 : toRow === 8;
    if (p.type === "N") return p.color === BLACK ? toRow <= 1 : toRow >= 7;
    return false;
  }

  function legalMovesForPiece(pos,r,c) {
    const p=pos.board[r][c]; if(!p||p.color!==pos.turn)return[];
    const raw=pseudoMovesForPiece(pos,r,c).filter(m=>moveKeepsKingSafe(pos,m,p.color));
    return groupVariants(raw);
  }
  function groupVariants(moves) {
    const map=new Map();
    for(const m of moves){const k=keyOf(m.to.r,m.to.c);if(!map.has(k))map.set(k,{...m,variants:[]});map.get(k).variants.push(m);} return [...map.values()];
  }

  function generateLegalMoves(pos,color,includePawnMateRule=true) {
    const original=pos.turn; pos.turn=color; const result=[];
    for(let r=0;r<SIZE;r++)for(let c=0;c<SIZE;c++)if(pos.board[r][c]?.color===color) result.push(...pseudoMovesForPiece(pos,r,c).filter(m=>moveKeepsKingSafe(pos,m,color)));
    for(const type of HAND_TYPES) if(pos.hands[color][type]>0) result.push(...legalDropsForType(pos,color,type,includePawnMateRule));
    pos.turn=original; return result;
  }

  function legalDropsForType(pos,color,type,includePawnMateRule=true) {
    const moves=[];
    for(let r=0;r<SIZE;r++)for(let c=0;c<SIZE;c++){
      if(pos.board[r][c])continue;
      if((type==="P"||type==="L")&&(color===BLACK?r===0:r===8))continue;
      if(type==="N"&&(color===BLACK?r<=1:r>=7))continue;
      if(type==="P"&&fileHasPawn(pos.board,color,c))continue;
      const m={from:null,to:{r,c},pieceType:type,promote:false,capture:false,drop:true};
      if(!moveKeepsKingSafe(pos,m,color))continue;
      if(type==="P"&&includePawnMateRule&&isIllegalPawnDropMate(pos,m,color))continue;
      moves.push(m);
    }
    return moves;
  }
  function fileHasPawn(board,color,col) { for(let r=0;r<SIZE;r++){const p=board[r][col];if(p?.color===color&&p.type==="P"&&!p.promoted)return true;}return false; }
  function isIllegalPawnDropMate(pos,move,color) {
    const copy=clonePosition(pos); copy.turn=color; applyMoveMutable(copy,move);
    const enemy=opponent(color);
    if(!isInCheck(copy,enemy))return false;
    return generateLegalMoves(copy,enemy,false).length===0;
  }

  function moveKeepsKingSafe(pos,move,color) {
    const copy=clonePosition(pos); copy.turn=color; applyMoveMutable(copy,move); return !isInCheck(copy,color);
  }
  function findKing(board,color) { for(let r=0;r<SIZE;r++)for(let c=0;c<SIZE;c++){const p=board[r][c];if(p?.color===color&&p.type==="K")return{r,c};}return null; }
  function isInCheck(pos,color) {
    const king=findKing(pos.board,color); if(!king)return true;
    const enemy=opponent(color);
    for(let r=0;r<SIZE;r++)for(let c=0;c<SIZE;c++)if(pos.board[r][c]?.color===enemy){
      const attacks=pseudoMovesForPieceNoPromotion(pos,r,c); if(attacks.some(m=>m.to.r===king.r&&m.to.c===king.c))return true;
    }
    return false;
  }
  function pseudoMovesForPieceNoPromotion(pos,r,c) {
    const all=pseudoMovesForPiece(pos,r,c); const seen=new Set(); return all.filter(m=>{const k=keyOf(m.to.r,m.to.c);if(seen.has(k))return false;seen.add(k);return true;});
  }

  function isAiTurn() { return state.mode === "ai" && state.turn === state.aiColor && !state.gameOver; }
  function scheduleAi() {
    els.thinking.hidden=false; renderStatus();
    clearTimeout(aiTimer); aiTimer=setTimeout(()=>{
      const move=chooseAiMove(); els.thinking.hidden=true;
      if(move) commitMove(move,true); else render();
    },520);
  }

  function chooseAiMove() {
    const moves=generateLegalMoves(state,state.aiColor,true); if(!moves.length)return null;
    if(state.difficulty==="easy") {
      const captures=moves.filter(m=>m.capture); const pool=Math.random()<.55&&captures.length?captures:moves; return pool[Math.floor(Math.random()*pool.length)];
    }
    const ordered=orderMoves(state,moves,state.aiColor);
    if(state.difficulty==="medium") {
      const scored=ordered.slice(0,Math.min(28,ordered.length)).map(m=>({m,s:quickScore(state,m,state.aiColor)+Math.random()*24}));
      scored.sort((a,b)=>b.s-a.s); return scored[Math.floor(Math.random()*Math.min(3,scored.length))].m;
    }
    const deadline=performance.now()+720; let best=ordered[0],bestScore=-Infinity;
    const candidates=ordered.slice(0,Math.min(34,ordered.length));
    for(const m of candidates){
      if(performance.now()>deadline)break;
      const copy=clonePosition(state); copy.turn=state.aiColor; applyMoveMutable(copy,m);
      const replies=orderMoves(copy,generateLegalMoves(copy,copy.turn,true),copy.turn).slice(0,28);
      if(!replies.length)return m;
      let worst=Infinity;
      for(const reply of replies){
        if(performance.now()>deadline)break;
        const c2=clonePosition(copy); applyMoveMutable(c2,reply);
        const score=evaluate(c2,state.aiColor)+quickScore(state,m,state.aiColor)*.15;
        if(score<worst)worst=score;
      }
      if(worst>bestScore){bestScore=worst;best=m;}
    }
    return best;
  }
  function orderMoves(pos,moves,color){return moves.slice().sort((a,b)=>quickScore(pos,b,color)-quickScore(pos,a,color));}
  function quickScore(pos,m,color) {
    let score=0;
    if(m.capture){const target=pos.board[m.to.r][m.to.c];score+=(target?VALUES[displayType(target)]:0)*8;}
    if(m.promote)score+=260;
    if(m.drop)score+=dropActivity(m,color);
    const copy=clonePosition(pos); copy.turn=color; applyMoveMutable(copy,m);
    if(isInCheck(copy,opponent(color)))score+=180;
    score+=(4-Math.abs(4-m.to.c))*4+(4-Math.abs(4-m.to.r))*2;
    return score;
  }
  function dropActivity(m,color){const advance=color===BLACK?8-m.to.r:m.to.r;return advance*7+(m.pieceType==="P"?15:0);}
  function evaluate(pos,color) {
    let score=0;
    for(let r=0;r<SIZE;r++)for(let c=0;c<SIZE;c++){const p=pos.board[r][c];if(!p)continue;const v=VALUES[displayType(p)];score+=(p.color===color?v:-v);const advancement=p.color===BLACK?8-r:r;score+=(p.color===color?1:-1)*advancement*(p.type==="P"?6:2);}
    for(const side of [BLACK,WHITE])for(const t of HAND_TYPES){const v=VALUES[t]*.88*pos.hands[side][t];score+=(side===color?v:-v);}
    if(isInCheck(pos,opponent(color)))score+=85;if(isInCheck(pos,color))score-=120;return score;
  }

  function undoTurn() {
    if(!state.history.length)return;
    clearTimeout(aiTimer); els.thinking.hidden=true;
    if(state.mode==="ai") {
      restore(state.history.pop());
      if(state.turn!==state.humanColor&&state.history.length)restore(state.history.pop());
    } else restore(state.history.pop());
    state.gameOver=false; els.resultModal.hidden=true; render();
  }

  function showResult(winner,reason) {
    const local=state.mode==="local";
    const winnerName=local?(winner===BLACK?"Player 1":"Player 2"):(winner===state.humanColor?"You":"Computer");
    els.resultTitle.textContent=winner===state.humanColor&&!local?"You win":`${winnerName} wins`;
    els.resultText.textContent=reason; els.resultModal.hidden=false;
    playTone(winner===state.humanColor?650:150,.25);
  }

  function playTone(freq,duration) {
    if(!state.sound)return;
    try { audioCtx ||= new (window.AudioContext||window.webkitAudioContext)(); const osc=audioCtx.createOscillator(),gain=audioCtx.createGain();osc.frequency.value=freq;osc.type="sine";gain.gain.setValueAtTime(.05,audioCtx.currentTime);gain.gain.exponentialRampToValueAtTime(.001,audioCtx.currentTime+duration);osc.connect(gain).connect(audioCtx.destination);osc.start();osc.stop(audioCtx.currentTime+duration); } catch (_) {}
  }

  els.promoteButton.addEventListener("click",()=>pendingPromotion&&commitMove(pendingPromotion.promote));
  els.declinePromotionButton.addEventListener("click",()=>pendingPromotion&&commitMove(pendingPromotion.plain));
  els.newGameButton.addEventListener("click",resetGame);
  els.playAgainButton.addEventListener("click",resetGame);
  els.closeResultButton.addEventListener("click",()=>{els.resultModal.hidden=true;});
  els.undoButton.addEventListener("click",undoTurn);
  els.rotateButton.addEventListener("click",()=>{state.rotated=!state.rotated;document.body.classList.toggle("rotated",state.rotated);});
  els.modeSelect.addEventListener("change",resetGame);
  els.difficultySelect.addEventListener("change",()=>{state.difficulty=els.difficultySelect.value;});
  els.pieceStyleSelect.addEventListener("change",()=>{state.pieceStyle=els.pieceStyleSelect.value;storageSet("shogi-piece-style",state.pieceStyle);render();});
  els.soundButton.addEventListener("click",()=>{state.sound=!state.sound;storageSet("shogi-sound",state.sound?"on":"off");render();playTone(460,.05);});
  document.addEventListener("keydown",event=>{if(event.key==="Escape"){if(!els.promotionModal.hidden)return;clearSelection();render();}});

  resetGame();
})();
