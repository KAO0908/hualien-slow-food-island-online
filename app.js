(function () {
  'use strict';
  const $ = (s) => document.querySelector(s);
  const DATA = window.SFI_DATA;
  const E = window.SFIEngine;
  const COMPONENTS = window.SFI_COMPONENTS || {backs:{},pieces:[],pawns:{}};
  const SAVE_KEY = 'slow-food-island-save-v1';
  const RESOURCE_NAMES = ['永續', '聲望', '市場'];
  const RESOURCE_ICONS = ['leaf', 'star', 'market'];
  const RESOURCE_CLASSES = ['green', 'amber', 'blue'];
  let state = null, timer = null, toastTimer = null, setupMode = 'solo', chosenRole = 2;
  let revealedActor = null, localMode = false, inputLocked = false, paused = false;
  let resultShown = false, lastModalFocus = null, canSave = true;
  let selectedTarget = null, selectedResource = 0, cardToPlay = null;
  let setupDraft = {name:'',count:'4',names:{}}, rulesFromSetup = false;
  let tableCards = {turn:0}, manualPause = false, aiDelay = 1400, newHandCard = null;
  let stageKey = '', galleryTab = 'region';
  const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const icon = (name) => '<svg class="icon" aria-hidden="true"><use href="#i-' + name + '"/></svg>';
  const imageURL = (file) => (window.SFI_ASSETS && window.SFI_ASSETS[file]) || file;
  const role = (id) => DATA.roles.find(r => String(r.id) === String(id)) || DATA.roles[0];
  const resourceTags = (values) => values.map((v, i) => '<span class="resource-tag ' + RESOURCE_CLASSES[i] + '">' + icon(RESOURCE_ICONS[i]) + RESOURCE_NAMES[i] + ' ' + v + '</span>').join('');

  function toast(message) {
    $('#toast').textContent = message;
    $('#toast').classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => $('#toast').classList.remove('show'), 3600);
  }
  function openModal(html, wide) {
    clearTimeout(timer);
    paused = true;
    if (!$('#modal').open) lastModalFocus = document.activeElement;
    $('#modal-body').innerHTML = html;
    $('#modal').classList.toggle('wide', !!wide);
    document.body.classList.add('modal-open');
    if (!$('#modal').open) $('#modal').showModal();
    $('#modal').scrollTop = 0;
  }
  function closeModal() {
    if (rulesFromSetup) { rulesFromSetup=false; setup(); return; }
    if ($('#modal').open) $('#modal').close();
    document.body.classList.remove('modal-open');
    paused = false;
    if (lastModalFocus && lastModalFocus.isConnected) lastModalFocus.focus({preventScroll: true});
    if (state && !$('#game').hidden) scheduleAI();
  }
  function hasSave() { try { return !!localStorage.getItem(SAVE_KEY); } catch (_) { return false; } }
  function save() {
    try { localStorage.setItem(SAVE_KEY, JSON.stringify({state,localMode,tableCards,aiDelay,savedAt:Date.now()})); canSave = true; }
    catch (_) { canSave = false; }
    $('#autosave-status').textContent = canSave ? '進度自動保存在此裝置' : '此瀏覽器未允許儲存，關頁後進度不保留';
  }
  function renderCharacters() {
    $('#characters-grid').innerHTML = DATA.roles.map(r => '<button class="character-card" data-action="character" data-id="' + r.id + '"><div class="character-image"><img loading="lazy" src="' + imageURL(r.image) + '" alt="' + esc(r.name) + '完整原創角色卡" width="482" height="794"></div><h3>' + esc(r.name) + '<span aria-hidden="true">＋</span></h3><p>' + esc(r.subtitle) + '</p></button>').join('');
  }
  function characterDetail(id) {
    const r = role(id);
    openModal('<div class="character-detail"><img src="' + imageURL(r.image) + '" alt="' + esc(r.name) + '原始卡面"><div><p class="eyebrow">LOCAL BRAND / ' + r.id + '</p><h2>' + esc(r.name) + '</h2><p>' + esc(r.subtitle) + '</p><p>' + esc(r.story) + '</p><div class="detail-resources">' + resourceTags(r.initial) + '</div>' + (r.digitalNote ? '<p class="detail-note">' + esc(r.digitalNote) + '</p>' : '') + '<button class="btn btn-forest" data-action="choose-role" data-id="' + r.id + '">以這位角色出發</button></div></div>', true);
  }
  function setup() {
    openModal('<p class="eyebrow">WELCOME TO SLOW FOOD ISLAND</p><h2>今天，和誰一起出發？</h2><p class="modal-subtitle">選好角色，就可以走進花蓮的日常。</p><div class="mode-switch"><button class="mode-option" data-action="mode" data-mode="solo" aria-pressed="' + (setupMode === 'solo') + '">挑戰三位電腦<small>你＋3 位電腦，隨時開始</small></button><button class="mode-option" data-action="mode" data-mode="local" aria-pressed="' + (setupMode === 'local') + '">和朋友同桌玩<small>2–4 人使用同一台裝置輪流</small></button></div><div class="setup-row"><div><label class="field-label" for="player-name">' + (setupMode === 'solo' ? '你的稱呼' : '玩家 1 的稱呼') + '</label><input id="player-name" type="text" maxlength="12" placeholder="島嶼旅人" autocomplete="off" value=""></div><div><label class="field-label" for="player-count">' + (setupMode === 'solo' ? '這一桌的經營者' : '一起玩的朋友') + '</label><select id="player-count"' + (setupMode === 'solo' ? ' disabled' : '') + '>' + (setupMode === 'solo' ? '<option value="4">你 ＋ 3 位電腦</option>' : '<option value="2">2 位玩家</option><option value="3">3 位玩家</option><option value="4">4 位玩家</option>') + '</select></div></div><div id="local-names"></div><p class="field-label">' + (setupMode === 'solo' ? '選擇你的品牌' : '選擇玩家 1 的品牌') + '</p><div class="setup-role-grid">' + DATA.roles.map(r => '<button class="role-option" data-action="select-role" data-id="' + r.id + '" aria-pressed="' + (r.id === chosenRole) + '"><img src="' + imageURL(r.image) + '" alt="' + esc(r.name) + '角色插畫"><span>' + esc(r.name) + '</span></button>').join('') + '</div><p id="setup-resources" class="detail-resources">' + resourceTags(role(chosenRole).initial) + '</p><div class="setup-note">兩項資源達到 10 分，即可完成冒險。其他玩家會分配不同角色。' + (setupMode === 'local' ? '換手時會遮住手牌，請將裝置交給指定玩家。' : '電腦會自動行動，你只需要做自己的選擇。') + '<div id="role-note">' + esc(role(chosenRole).digitalNote || '') + '</div><button class="inline-link" data-action="rules">查看線上試玩規則</button></div><div class="setup-actions"><button class="btn btn-forest" data-action="start-game">開始這場冒險</button>' + (hasSave() ? '<button class="btn btn-outline" data-action="resume">繼續上次的遊戲</button>' : '') + '</div>');
    $('#player-name').value=setupDraft.name;
    $('#player-count').value=setupMode === 'solo' ? '4' : setupDraft.count;
    renderLocalNames();
  }
  function captureSetup() {
    if(!$('#player-name'))return;
    setupDraft.name=$('#player-name').value;
    setupDraft.count=$('#player-count').value;
    document.querySelectorAll('[id^="local-name-"]').forEach(el=>{setupDraft.names[el.id]=el.value;});
  }
  function renderLocalNames() {
    if (!$('#local-names')) return;
    const count = Number($('#player-count').value);
    $('#local-names').innerHTML = setupMode === 'local' ? Array.from({length:count-1}, (_, i) => '<div class="local-name-row"><label for="local-name-' + (i+2) + '">玩家 ' + (i+2) + '</label><input id="local-name-' + (i+2) + '" type="text" maxlength="12" placeholder="玩家 ' + (i+2) + '" autocomplete="off" value="'+esc(setupDraft.names['local-name-'+(i+2)]||'')+'"></div>').join('') : '';
  }
  function startGame() {
    captureSetup();
    const count = setupMode === 'solo' ? 4 : Number($('#player-count').value);
    const name = $('#player-name').value.trim() || (setupMode === 'solo' ? '島嶼旅人' : '玩家 1');
    const remaining = DATA.roles.filter(r => r.id !== chosenRole).map(r => r.id);
    // Randomize only the other roles; every seat keeps a unique role.
    for (let i = remaining.length-1; i>0; i--) { const j=Math.floor(Math.random()*(i+1)); [remaining[i],remaining[j]]=[remaining[j],remaining[i]]; }
    const players = [{name, ai:false, roleId:chosenRole}];
    for(let i=1;i<count;i++) players.push({name:setupMode==='solo' ? ['小禾','阿田','小嶼'][i-1] : ($('#local-name-'+(i+1)).value.trim()||'玩家 '+(i+1)),ai:setupMode==='solo',roleId:remaining[i-1]});
    try {
      state = E.createGame({players,data:DATA});
      tableCards={turn:state.turn}; manualPause=false; newHandCard=null; stageKey='';
      localMode = setupMode === 'local';
      revealedActor = localMode ? null : 0;
      resultShown = false;
      closeModal();
      enterGame();
      save();
    } catch (error) { toast('無法開始：'+error.message); }
  }
  function enterGame() {
    $('#landing').hidden = true;
    $('#game').hidden = false;
    history.replaceState(null, '', '#play');
    window.scrollTo({top:0,behavior:'instant'});
    render();
  }
  function resume() {
    try {
      const saved = JSON.parse(localStorage.getItem(SAVE_KEY));
      if (!saved || !saved.state) throw new Error('找不到存檔');
      E.validateState(saved.state);
      state = saved.state; localMode = !!saved.localMode;
      tableCards=saved.tableCards&&saved.tableCards.turn===state.turn?saved.tableCards:{turn:state.turn};
      aiDelay=[650,1400,2400].includes(saved.aiDelay)?saved.aiDelay:1400; $('#ai-speed').value=String(aiDelay);
      manualPause=false;newHandCard=null;stageKey='';
      revealedActor = localMode ? null : 0; resultShown = false;
      closeModal(); enterGame(); toast('已接回上次的島嶼故事。');
    } catch (_) { toast('這份存檔無法讀取，請開始新的一局。'); }
  }
  function goHome() {
    clearTimeout(timer); if (state) save(); closeModal();
    $('#game').hidden = true; $('#landing').hidden = false;
    history.replaceState(null,'','#home'); window.scrollTo({top:0,behavior:'instant'});
  }
  function perform(action) {
    if (inputLocked || !state || manualPause) return;
    inputLocked = true;
    clearTimeout(timer);
    try {
      const previous=state;
      state = E.apply(state, action);
      E.validateState(state);
      syncTableCards();
      newHandCard=action.type==='DRAW_FUNCTION'&&!previous.players[previous.active].ai?{player:previous.active,index:state.players[previous.active].hand.length-1}:null;
      if(action.type==='RESPOND'&&action.choice!=='pass') tableCards.response={player:E.actor(previous),card:action.choice};
      save(); render();
    } catch(error) { toast(error.message || '這個操作目前無法執行。'); }
    finally { inputLocked = false; }
  }
  function syncTableCards() {
    if(!state)return;
    if(tableCards.turn!==state.turn)tableCards={turn:state.turn};
    if(state.lastCard)tableCards[state.lastCard.kind]=state.lastCard;
  }
  function pawnHTML(id, extraClass) {
    const p=COMPONENTS.pawns&&COMPONENTS.pawns[String(id)];
    if(!p)return '';
    return '<span class="pawn-piece '+(extraClass||'')+'" style="aspect-ratio:'+p.width+'/'+p.height+'"><img src="'+imageURL(p.image)+'" alt="'+esc(role(id).name)+'原創人物立牌" style="width:'+(p.sheetWidth/p.width*100)+'%;max-width:none;left:'+(-p.x/p.width*100)+'%;top:'+(-p.y/p.height*100)+'%"></span>';
  }
  function resourceRails(p, self) {
    return p.resources.map((v,k)=>'<div class="resource-track '+(self?'large-track':'')+'" data-resource="'+k+'" role="meter" aria-label="'+esc(p.name)+'的'+RESOURCE_NAMES[k]+'值" aria-valuemin="0" aria-valuemax="10" aria-valuenow="'+v+'"><span class="resource-caption">'+icon(RESOURCE_ICONS[k])+'<span>'+RESOURCE_NAMES[k]+'</span></span><div class="token-rail"><div class="rail-ticks">'+Array.from({length:11},(_,i)=>'<i class="'+(i<=v?'reached':'')+'"'+(self?' title="'+i+'"':'')+'></i>').join('')+'</div><span class="resource-marker" style="left:'+v*10+'%" aria-hidden="true">'+icon(RESOURCE_ICONS[k])+'</span></div><strong class="resource-value">'+v+'<small>/10</small></strong></div>').join('');
  }
  function playerPanel(p,i,self) {
    const actor=E.actor(state),r=role(p.roleId),status=state.winners.includes(i)?'完成冒險':p.skip?'下回合暫停':i===actor?'行動中':p.ai?'電腦玩家':'玩家';
    return '<article class="player-score '+(self?'self-score ':'')+(state.phase!=='finished'&&i===actor?'current ':'')+(state.winners.includes(i)?'winner':'')+'" data-seat="'+i+'"><div class="player-identity"><div class="player-art"><button class="player-portrait" data-action="original" data-file="'+esc(r.image)+'" data-title="'+esc(r.name)+'" aria-label="查看'+esc(p.name)+'的'+esc(r.name)+'角色卡"><img src="'+imageURL(r.image)+'" alt="'+esc(r.name)+'完整角色卡"></button>'+pawnHTML(p.tokenRoleId||p.roleId,'seat-pawn')+'</div><div class="player-heading"><div class="player-name">'+esc(p.name)+(self?'<span class="you-tag">'+(localMode?'本次操作':'你')+'</span>':'')+'</div><button class="player-role" data-action="character" data-id="'+r.id+'">'+esc(r.name)+'</button><span class="pill '+(p.skip?'skip':i===actor?'current':'')+'">'+status+'</span>'+(!self?'<div class="opponent-hand" aria-label="'+esc(p.name)+'有'+p.hand.length+'張隱藏手牌"><span class="back-fan">'+Array.from({length:Math.min(p.hand.length,5)},(_,j)=>'<img src="'+imageURL(COMPONENTS.backs.function)+'" alt="" style="--card-index:'+j+'">').join('')+'</span><small>'+p.hand.length+' 張手牌</small></div>':'')+'</div></div><div class="player-resources">'+resourceRails(p,self)+'</div></article>';
  }
  function renderDecks() {
    const legal=E.choices(state),a=E.actor(state),actor=a===null?null:state.players[a];
    const usable=actor&&!actor.ai&&!manualPause&&(!localMode||revealedActor===a);
    const decks=[['region','地區卡','DRAW_REGION'],['event','事件卡','DRAW_EVENT'],['function','功能卡','DRAW_FUNCTION']];
    $('#deck-piles').innerHTML=decks.map(([kind,label,type])=>{
      const enabled=usable&&legal.actions.includes(type),n=state.decks[kind].length,d=state.discards[kind].length;
      return '<div class="deck-unit '+(enabled?'ready':'')+'"><button class="deck-pile" data-action="game-action" data-type="'+type+'" aria-label="抽取'+label+'，剩餘'+n+'張" '+(enabled?'':'disabled')+'><span class="deck-stack"><img src="'+imageURL(COMPONENTS.backs[kind])+'" alt="'+label+'原創卡背"></span><span class="deck-count">'+n+'</span></button><strong>'+label+'</strong><span class="deck-instruction">'+(enabled?'點牌堆抽一張':'等待對應階段')+'</span><small>棄牌 '+d+(n===0&&d>0?' · 抽牌時重洗':'')+'</small></div>';
    }).join('');
  }
  function render() {
    if (!state || $('#game').hidden) return;
    syncTableCards();
    const active=state.players[state.active],actor=E.actor(state),current=actor===null?null:state.players[actor],owner=handOwner();
    $('#turn-eyebrow').textContent='第 '+state.round+' 輪 · '+(localMode?'好友同桌':'1 人對 '+(state.players.length-1)+' 位電腦')+' · 兩項資源達 10 分獲勝';
    $('#turn-title').textContent=state.phase==='finished'?'這一場島嶼冒險，完成了。':manualPause?'先停一下，慢慢看牌。':state.phase==='response'?current.name+'，輪到你回應':state.phase==='discard'?current.name+'，整理一下手牌':actor===owner?({region:'輪到你，把故事翻開。',event:'看看島上，發生了什麼事。','draw-function':'補一張牌，想好下一步。',action:state.played?'完成選擇，交給下一位。':'輪到你，打出自己的選擇。'}[state.phase]||'輪到你了。'):active.name+' 的島嶼日常';
    $('#score-grid').className='opponents-strip players-'+(state.players.length-1);
    $('#score-grid').innerHTML=state.players.map((p,i)=>i===owner?'':playerPanel(p,i,false)).join('');
    $('#my-player').innerHTML=playerPanel(state.players[owner],owner,true);
    $('#pause-game').textContent=manualPause?'繼續遊戲':'暫停';
    $('#pause-game').setAttribute('aria-pressed',String(manualPause));
    $('#pause-game').disabled=state.phase==='finished';
    const phase=({region:0,event:1,'draw-function':2,action:2,response:state.pending&&state.pending.kind==='event'?1:2,discard:2,finished:3})[state.phase];
    $('#phase-track').innerHTML=['地區故事','島嶼事件','功能卡','換下一位'].map((p,i)=>'<span class="'+(i===phase?'active':'')+'"><b>'+(i+1)+'</b>'+p+'</span>').join('');
    const blocks=(state.blocks||[]).filter(b=>state.turn<=b.untilTurn);
    $('#active-restrictions').hidden=!blocks.length||state.phase==='finished';
    $('#active-restrictions').innerHTML=blocks.map(b=>'<p>'+icon(RESOURCE_ICONS[b.resource])+'<strong>'+RESOURCE_NAMES[b.resource]+'暫停增加</strong> · 本次限制還有 '+(b.untilTurn-state.turn+1)+' 個玩家回合'+(b.protected.length?'；'+b.protected.map(i=>esc(state.players[i].name)).join('、')+'已免疫':'')+'。</p>').join('');
    renderDecks();renderTable();renderHand();renderActions();
    $('#game-log').innerHTML=state.log.slice(-20).reverse().map(l=>'<li><time>第 '+l.round+' 輪 · 回合 '+l.turn+'</time>'+esc(l.text)+'</li>').join('');
    if(state.phase==='finished'){if(!resultShown){resultShown=true;showResult();}return;}
    scheduleAI();
  }
  function renderTable() {
    const last=state.lastCard,kinds=tableCards.function?['region','event','function']:['region','event'];
    const key=state.turn+':'+kinds.map(k=>tableCards[k]&&tableCards[k].card.id||'').join(':');
    const fresh=stageKey!==key;stageKey=key;
    $('#table-owner').textContent=state.players[state.active].name+' 的本回合';
    $('#table-card').className='table-card physical-table '+(kinds.length===3?'three-cards':'');
    $('#table-card').innerHTML=kinds.map(kind=>{
      const entry=tableCards[kind],c=entry&&entry.card,label=kind==='region'?'地區故事':kind==='event'?'島嶼事件':'使用的功能卡';
      const title=c?(c.title||c.name):'尚未翻開',file=c?(kind==='function'?DATA.functionImages[c.id]:c.image):COMPONENTS.backs[kind];
      return '<figure class="board-card-slot '+kind+' '+(c?'has-card':'unopened')+' '+(fresh&&last&&last.kind===kind?'new-card':'')+'"><figcaption><span>'+label+'</span><small>'+(c?'已翻開':'等待抽牌')+'</small></figcaption>'+(c?'<button class="physical-card" data-action="original" data-file="'+esc(file)+'" data-title="'+esc(title)+'" aria-label="放大'+esc(title)+'原創卡面">':'<div class="physical-card card-awaiting">')+'<img src="'+imageURL(file)+'" alt="'+esc(c?title+'原創卡面':label+'卡背')+'">'+(c?'</button>':'</div>')+(c?'<button class="card-caption" data-action="original" data-file="'+esc(file)+'" data-title="'+esc(title)+'">'+esc(title)+' <span>放大</span></button>':'<p class="card-caption">'+(kind==='region'?'從亮起的地區牌堆出發':'接著迎接島上的日常')+'</p>')+'</figure>';
    }).join('');
    $('#map-location').textContent=tableCards.region?tableCards.region.card.title:'翻開地區卡，認識一段花蓮故事。';
    if(!last){$('#table-effects').innerHTML='<div class="table-welcome"><strong>一張卡，一段花蓮故事。</strong><span>抽出卡牌後，完整原圖會放在桌面上。點選任何卡面，都能放大閱讀。</span></div>';return;}
    const c=last.card,kind=last.kind,title=c.title||c.name;
    const effects=Array.isArray(c.delta)?c.delta.map((v,i)=>v?'<span class="effect '+(v<0?'negative':'positive')+'">'+icon(RESOURCE_ICONS[i])+RESOURCE_NAMES[i]+' <strong>'+(v>0?'+':'')+v+'</strong></span>':'').join(''):'';
    const changes=(last.changes||[]).filter(x=>x.delta.some(v=>v!==0)).map(x=>esc(state.players[x.player].name)+'：'+x.delta.map((v,i)=>v?RESOURCE_NAMES[i]+(v>0?'+':'')+v:'').filter(Boolean).join('、')).join('；');
    const pending=state.phase==='response'?'<p class="card-target pending-effect">等待玩家回應，效果尚未結算。</p>':changes?'<p class="card-target">'+changes+'</p>':last.cancelled?'<p class="card-target">這次效果已被抵擋。</p>':(kind==='region'||kind==='event')?'<p class="card-target">已結算；本次資源沒有變動。</p>':'';
    const description=kind==='region'?c.story:(c.effect||c.description||c.story||'');
    const response=tableCards.response?'<div class="response-echo"><button data-action="original" data-file="'+esc(DATA.functionImages[tableCards.response.card])+'" data-title="'+esc(E.CARDS[tableCards.response.card].name)+'"><img src="'+imageURL(DATA.functionImages[tableCards.response.card])+'" alt="'+esc(E.CARDS[tableCards.response.card].name)+'回應卡"></button><span><small>最近的回應</small><strong>'+esc(state.players[tableCards.response.player].name)+'</strong> 使用了 '+esc(E.CARDS[tableCards.response.card].name)+'</span></div>':'';
    $('#table-effects').innerHTML='<div class="effect-summary"><div><h2>'+esc(title)+'</h2><div class="effects">'+effects+'</div></div>'+(newHandCard&&newHandCard.player===handOwner()?'<span class="new-hand-note">新功能卡已放入你的手牌</span>':'')+'</div>'+pending+(description?'<details class="card-story"><summary>'+(kind==='region'?'閱讀這段地方故事':'查看卡牌效果')+'</summary><p>'+esc(description)+'</p></details>':'')+(last.digitalNote?'<p class="card-digital-note">'+esc(last.digitalNote)+'</p>':'')+(last.protected&&last.protected.length?'<p class="card-target">'+last.protected.map(i=>esc(state.players[i].name)).join('、')+' 已受到保護。</p>':'')+response;
  }
  function handOwner() {
    if (!localMode) return 0;
    const actor=E.actor(state);
    return actor==null?0:actor;
  }
  function renderHand() {
    const owner=handOwner(),p=state.players[owner],actor=E.actor(state),legal=E.choices(state),hidden=localMode&&revealedActor!==owner&&state.phase!=='finished';
    $('#hand-title').textContent=localMode?p.name+' 的功能卡':'我的功能卡';
    $('#hand-count').textContent=p.hand.length+' / 7 張';
    $('#hand-hint').textContent=hidden?'交接裝置後才能查看這位玩家的手牌。':manualPause?'遊戲已暫停，可以點選卡牌閱讀。':state.phase==='discard'&&actor===owner?'手牌超過 7 張。請選擇要棄掉的牌。':actor!==owner?'卡牌正面只有你看得到。點選卡面可放大閱讀。':state.phase==='response'?'可以直接點選亮起的防禦卡回應，也可以接受效果。':state.phase==='action'&&!state.played?'點「使用這張牌」出牌；點卡面可先放大看效果。':'點選卡面放大閱讀，適合出牌時會亮起。';
    if(hidden){$('#hand-cards').innerHTML='<div class="concealed-hand">'+Array.from({length:p.hand.length},()=>'<img src="'+imageURL(COMPONENTS.backs.function)+'" alt="隱藏的功能卡背">').join('')+'<p>手牌已遮蔽，等待玩家接手。</p></div>';return;}
    if(!p.hand.length){$('#hand-cards').innerHTML='<div class="empty-hand">目前沒有手牌，功能卡階段會再補充。</div>';return;}
    $('#hand-cards').innerHTML=p.hand.map((id,index)=>{
      const c=E.CARDS[id],discard=!manualPause&&state.phase==='discard'&&actor===owner,playable=!manualPause&&actor===owner&&state.phase==='action'&&legal.activeCards.includes(id),reactive=!manualPause&&actor===owner&&state.phase==='response'&&legal.responses.includes(id),fresh=newHandCard&&newHandCard.player===owner&&newHandCard.index===index;
      const action=discard?'discard':reactive?'respond':'play-card',attributes=discard?'data-index="'+index+'"':reactive?'data-choice="'+id+'"':'data-card="'+id+'"';
      return '<article class="hand-card '+(discard||playable||reactive?'playable':'resting')+' '+(!c.active?'defense':'')+' '+(fresh?'newly-drawn':'')+'"><div class="hand-card-label"><span>'+(fresh?'新抽到':c.active?'主動功能':'即時防禦')+'</span><small>'+(index+1)+'</small></div><button class="hand-card-image" data-action="card-info" data-card="'+id+'" aria-label="放大'+esc(c.name)+'，第'+(index+1)+'張手牌"><img src="'+imageURL(DATA.functionImages[id])+'" alt="'+esc(c.name)+'原創功能卡"></button><strong>'+esc(c.name)+'</strong>'+(discard||playable||reactive?'<button class="hand-play" data-action="'+action+'" '+attributes+'>'+(discard?'棄掉這張牌':reactive?'使用這張防禦牌':'使用這張牌')+'</button>':'<span class="hand-wait">'+(c.active?'回合中使用':'等待回應時機')+'</span>')+'</article>';
    }).join('');
  }
  function renderActions() {
    const a=E.actor(state),p=a==null?null:state.players[a],phase=state.phase,legal=E.choices(state);
    if(manualPause&&phase!=='finished'){$('#action-panel').innerHTML='<p>桌面已暫停。你可以放大卡面、閱讀規則，再回來繼續。</p><button class="btn btn-forest" data-action="pause">繼續這場遊戲</button>';return;}
    if(phase==='finished'){$('#action-panel').innerHTML='<p>島嶼的故事還會繼續。</p><div class="action-pair"><button class="btn btn-forest" data-action="result">查看這次結果</button><button class="btn btn-outline" data-action="new">再玩一局</button></div>';return;}
    if(p.ai){$('#action-panel').innerHTML='<div class="thinking">'+esc(p.name)+' 正在'+({region:'探索地方故事',event:'面對島嶼事件','draw-function':'補充功能卡',action:'思考下一步',response:'選擇回應',discard:'整理手牌'}[phase]||'思考')+'…</div>';return;}
    if(localMode&&revealedActor!==a){$('#action-panel').innerHTML='<p>請把裝置交給 <strong>'+esc(p.name)+'</strong>，再查看他的手牌。</p><button class="btn btn-forest" data-action="reveal">我是 '+esc(p.name)+'，準備好了</button>';return;}
    const description={region:'從一段地方故事，開始今天的品牌日常。',event:'接著看看，島上今天發生了什麼事。','draw-function':'補充一張功能卡，再決定這回合要怎麼走。',action:state.played?'你已使用一張主動功能卡。可以結束回合了。':'每回合最多使用一張主動功能卡，也可以保留。',discard:'手牌超過 7 張，請從手牌區選擇要棄掉的牌。'};
    const labels={region:['DRAW_REGION','翻開地區故事'],event:['DRAW_EVENT','抽取島嶼事件'],'draw-function':['DRAW_FUNCTION','補充一張功能卡'],action:['END_TURN','結束我的回合']};
    if(labels[phase]){$('#action-panel').innerHTML='<p>'+description[phase]+'</p><div class="action-pair">'+(phase==='action'&&!state.played?'<button class="btn btn-outline" data-action="show-hand">查看我的手牌 ↓</button>':'')+'<button class="btn btn-forest" data-action="game-action" data-type="'+labels[phase][0]+'">'+(phase==='region'?icon('card'):'')+labels[phase][1]+'</button></div>';return;}
    if(phase==='discard'){$('#action-panel').innerHTML='<p><strong>'+esc(p.name)+'</strong> 有 '+p.hand.length+' 張手牌，請棄掉 '+(p.hand.length-7)+' 張。</p><button class="btn btn-forest" data-action="show-hand">前往手牌區整理 ↓</button>';return;}
    if(phase==='response'){
      const pn=state.pending,attack=pn.kind==='event'?pn.card.title:E.CARDS[pn.card].name;
      $('#action-panel').innerHTML='<div class="response-banner"><strong>'+esc(p.name)+'，要如何回應？</strong><br><span>「'+esc(attack)+'」即將影響你。</span></div><div class="response-buttons">'+legal.responses.map(r=>'<button class="btn '+(r==='pass'?'btn-outline':'btn-forest')+'" data-action="respond" data-choice="'+r+'">'+({pass:'接受效果',shield:'卡卡查萬・保護自己',no:'我不接受・抵擋',reflect:'反彈給其他玩家'}[r])+'</button>').join('')+'</div>';
    }
  }
  function scheduleAI() {
    clearTimeout(timer);
    if(paused||manualPause||!state||$('#game').hidden||state.phase==='finished'||document.hidden) return;
    const a=E.actor(state);if(a==null||!state.players[a].ai)return;
    timer=setTimeout(()=>{if(paused||manualPause||$('#game').hidden)return;try{const action=E.aiAction(state);if(action)perform(action);else toast('電腦暫時無法行動，請重新開始這一局。');}catch(e){toast(e.message);}},aiDelay);
  }
  function choosePlay(card, isReflect) {
    cardToPlay=isReflect?'reflect-response':card;
    selectedTarget=null;selectedResource=0;
    const c=E.CARDS[card],a=E.actor(state);
    const preview='<img class="play-preview" src="'+imageURL(DATA.functionImages[card])+'" alt="'+esc(c.name)+'原創卡面">';
    if(card==='typhoon'&&!isReflect){openModal(preview+'<p class="eyebrow">FUNCTION CARD</p><h2>'+esc(c.name)+'</h2><p class="modal-subtitle">所有未抵擋的玩家將順時針交換手牌與角色。現有資源留在原玩家的位置。</p><button class="btn btn-forest full-width" data-action="confirm-play">打出颱風大風吹</button>');return;}
    openModal(preview+'<p class="eyebrow">'+(isReflect?'CHOOSE A NEW TARGET':'YOUR NEXT MOVE')+'</p><h2>'+esc(c.name)+'</h2><p class="modal-subtitle">'+(isReflect?'選擇一位其他玩家承受這次效果。':esc(c.description))+'</p><div class="target-select">'+state.players.map((p,i)=>i===a?'':'<button class="target-button" data-action="target" data-target="'+i+'"><img src="'+imageURL(role(p.roleId).image)+'" alt="'+esc(role(p.roleId).name)+'"><strong>'+esc(p.name)+'</strong><small>'+esc(role(p.roleId).name)+'</small><small>'+p.resources.map((v,k)=>RESOURCE_NAMES[k]+' '+v).join(' / ')+'</small></button>').join('')+'</div>'+(card==='exchange'&&!isReflect?'<p class="field-label">交換哪一項資源？</p><div class="resource-select">'+RESOURCE_NAMES.map((r,i)=>'<button data-action="resource" data-resource="'+i+'" class="'+(i===0?'selected':'')+'">'+icon(RESOURCE_ICONS[i])+' '+r+'</button>').join('')+'</div>':'')+'<button class="btn btn-forest full-width" data-action="confirm-play" id="confirm-play" disabled>先選擇一位玩家</button>');
  }
  function confirmPlay() {
    const a=cardToPlay==='reflect-response'?{type:'RESPOND',choice:'reflect',target:selectedTarget}:{type:'PLAY',card:cardToPlay,target:selectedTarget,resource:selectedResource};
    closeModal();perform(a);
  }
  function showRules() {
    if($('#player-name')){captureSetup();rulesFromSetup=true;}
    const list=Object.values(E.CARDS).map(c=>'<div class="rules-card-row"><strong>'+esc(c.name)+'<br><small>'+c.count+' 張</small></strong><span>'+esc(c.description)+'</span></div>').join('');
    openModal('<p class="eyebrow">PLAY AT YOUR OWN PACE</p><h2>島嶼冒險手冊</h2><p class="modal-subtitle">這是依原始卡牌改編的線上體驗版。以下補充，讓每一場遊戲都有清楚的判定。</p><details class="rules-accordion" open><summary>如何開始與獲勝</summary><p>每位玩家選一個不同的角色，依角色起始資源放置三項分數，各抽 3 張功能卡。一號角色先手；如果沒有一號，由場上角色編號最小的玩家先手。每張卡完整結算後，只要有兩項資源達到 10 分，即完成冒險；同一效果讓多人達標時，並列獲勝。</p></details><details class="rules-accordion" open><summary>一個回合怎麼進行</summary><ol><li>抽 1 張地區卡，獲得卡面資源。</li><li>抽 1 張事件卡，符合條件的玩家依序回應，再一起結算。</li><li>補充 1 張功能卡，可使用最多 1 張主動功能卡；防禦牌不受這個數量限制。</li><li>結束回合，交給下一位玩家。</li></ol><p>每項資源最低 0、最高 10。手牌超過 7 張，選擇棄到 7 張。各牌堆抽完後，重新洗勻該類棄牌堆。地區卡上的「功能卡」字樣用途未在原說明書定義，本版不再額外補牌。原版桌板上的「抽卡／棄卡」格也暫不另外觸發，保持每回合固定補 1 張的線上流程。</p></details><details class="rules-accordion"><summary>八種功能卡</summary>'+list+'</details><details class="rules-accordion"><summary>防禦、交換與暫停的判定</summary><ul><li>卡卡查萬：保護自己免受這一次事件的負面效果，其他玩家照常結算。</li><li>我不接受：抵擋對自己的攻擊，也能退出颱風的交換；其餘未抵擋者照座位順時針交換。</li><li>反彈：把單體攻擊轉給其他玩家，包含原出牌者。同一人每次攻擊只能回應一次，避免無限反彈。</li><li>交換一下：交換兩名玩家同一項資源的完整數值。</li><li>角色交換、颱風大風吹：交換角色卡，不重設資源；分數仍屬於原座位玩家。颱風另外交換所有手牌。</li><li>搶奪：隨機奪走對方一張手牌，不能先偷看。</li><li>禁止營業：跳過下一次完整回合，最多記一次，不累加；被跳過期間仍可回應其他人的效果。</li></ul></details><details class="rules-accordion"><summary>特殊事件與原始資料補充</summary><ul><li>資源最高或最低若並列，所有符合者一同受到影響。</li><li>「本輪不能增加資源」從事件生效，持續到抽卡者下一回合開始前。受限的資源增加無效；會讓受限者增加資源的交換也不執行。</li><li>輪灌危機：原卡的猜拳，由系統隨機選出一位玩家代替，再結算市場 −2、永續 −1。</li><li>土壤養分流失：原卡條件與效果敘述不同，本版以永續值達 4 的玩家為對象，各扣永續 2。</li><li>花野菜餐桌原卡未標永續起始值，本版暫以 0 起算；其他起始數值依原卡。</li><li>現有地區卡 59 張，中區第 8 張的「農作物 +3」未能對應三項資源，暫不加入抽牌；試玩使用 '+DATA.regions.length+' 張地區卡、'+DATA.events.length+' 張事件卡與 85 張功能卡。</li></ul><p>這些都是線上體驗版的判定補充，並非宣稱原始說明書已載明。團隊確認後可統一更新。</p></details><details class="rules-accordion"><summary>遊玩方式與進度保存</summary><p>一人試玩：你對上 3 位電腦經營者，電腦會自動抽牌、出牌與回應，並使用固定策略做選擇。好友同桌：2–4 人使用同一台手機或電腦輪流遊玩，換手時會遮住手牌。本版本沒有跨裝置即時連線房間。</p><p>進度保存在你的瀏覽器。返回首頁或關閉頁面後，可用「繼續上次的遊戲」接續。清除瀏覽器資料、無痕模式或換裝置後，原進度可能無法保留。開新的一局會覆蓋舊存檔。</p></details><p class="rules-version">桌面版本：v2.0 · 沿用 v1.0 試玩規則 · <a class="inline-link" href="https://drive.google.com/file/d/19JvkMA9wM2CVSyQCGPAOn9z78QF2q9e4/view?usp=drivesdk" target="_blank" rel="noopener">閱讀原版說明書</a></p>',true);
  }
  function showResult() {
    const names=state.winners.map(i=>state.players[i].name).join('、');
    openModal('<div class="game-result"><svg class="icon result-sun"><use href="#i-sun"/></svg><p class="eyebrow" style="justify-content:center">A LITTLE CHOICE, A BETTER ISLAND</p><h2>'+esc(names)+'<br>完成了島嶼冒險！</h2><p class="modal-subtitle">'+(state.winners.length>1?'同一個效果讓你們一起達標，這局並列獲勝。':'兩項資源抵達 10 分，你的在地品牌迎來新的篇章。')+'</p><div class="result-players">'+state.players.map((p,i)=>'<div class="result-player"><strong>'+esc(p.name)+(state.winners.includes(i)?' ✦':'')+'</strong><div class="detail-resources">'+resourceTags(p.resources)+'</div></div>').join('')+'</div><div class="setup-actions"><button class="btn btn-forest" data-action="new">再出發一次</button><button class="btn btn-outline" data-action="share">把慢食島分享出去</button></div></div>');
  }
  function versionInfo() {
    openModal('<p class="eyebrow">ABOUT THIS EDITION</p><h2>一張卡，一段花蓮故事。</h2><p class="modal-subtitle">嶼食織心 · 花蓮慢食島原創桌面體驗版 v2.0</p><ul class="version-list"><li>角色插畫與卡面取自團隊提供的原始作品，保留原比例。</li><li>四個品牌、'+DATA.regions.length+' 張可判讀地區卡、'+DATA.events.length+' 張事件卡、八種功能卡。</li><li>玩法依《慢食島 遊戲說明書 (2).pdf》及實際卡牌整理，未定義處另附試玩判定。</li><li>本版預設一人對三位電腦，也提供同裝置 2–4 人輪流遊玩。地圖上的數位棋子同步本局資源，小立牌沿用原稿；沒有新增擲骰或地理移動規則。</li><li>不需帳號，遊戲進度僅保存在你的瀏覽器；本網站不收集姓名或遊玩紀錄。</li></ul><p><button class="text-link" data-action="rules">查看完整試玩規則</button></p><p class="rules-version">原創卡面、故事與品牌內容之權利屬於原創作者及團隊。頁面沒有加入虛構獎項、推薦或販售資訊。</p>');
  }
  function showBoard() {
    if(!state||$('#game').hidden){inspectImage(COMPONENTS.map,'花蓮慢食島・原版桌板',false);return;}
    const colors=['#386a43','#c97a28','#367b9e','#9b5375'],xs=[0,15.5,24,32.4,41,49.8,58.5,67.3,76.1,84.9,93.5],ys=[7.2,17,26.6];
    const tokens=state.players.map((p,i)=>p.resources.map((v,k)=>v===0?'':'<span class="live-token" style="left:'+(xs[v]+(i%2?1.7:-1.7))+'%;top:'+(ys[k]+(i<2?-1.8:1.8))+'%;--seat-color:'+colors[i]+'" title="'+esc(p.name)+'的'+RESOURCE_NAMES[k]+': '+v+'" aria-label="'+esc(p.name)+'的'+RESOURCE_NAMES[k]+': '+v+'">'+(i+1)+'</span>').join('')).join('');
    const legal=E.choices(state),a=E.actor(state),can=a!==null&&!state.players[a].ai&&!manualPause&&(!localMode||revealedActor===a);
    const zones=[{kind:'event',type:'DRAW_EVENT',label:'事件卡',left:.3,width:24.8},{kind:'region',type:'DRAW_REGION',label:'地區卡',left:37.8,width:25},{kind:'function',type:'DRAW_FUNCTION',label:'功能卡',left:75.3,width:24.4}];
    openModal('<p class="eyebrow">ORIGINAL GAME BOARD</p><h2>慢食島・原版桌板</h2><p class="modal-subtitle">棋子位置同步本局分數。亮起的牌堆可以直接點選抽牌。</p><div class="live-board"><img src="'+imageURL(COMPONENTS.map)+'" alt="花蓮慢食島原版桌板，含三條資源軌及三種牌堆">'+tokens+zones.map(z=>'<button class="board-hotspot" style="left:'+z.left+'%;width:'+z.width+'%;top:49%;height:41.2%" data-action="board-draw" data-type="'+z.type+'" aria-label="從原版桌板抽取'+z.label+'" '+(can&&legal.actions.includes(z.type)?'':'disabled')+'><span>'+z.label+' · '+state.decks[z.kind].length+' 張</span></button>').join('')+'</div><div class="board-legend">'+state.players.map((p,i)=>'<div><b style="background:'+colors[i]+'">'+(i+1)+'</b><span><strong>'+esc(p.name)+'</strong><small>'+p.resources.map((v,k)=>RESOURCE_NAMES[k]+' '+v).join(' · ')+'</small></span></div>').join('')+'</div><p class="board-rule-note">0 分的棋子尚未進入原圖的 1–10 軌道。原圖的「抽卡／棄卡」格在本版不額外觸發，仍依固定回合流程抽牌；點「規則說明」可查看完整判定。</p>',true);
  }
  function inspectImage(file,title,fromGallery) {
    openModal('<div class="image-viewer"><p class="eyebrow">花蓮慢食島 · 原創素材</p><h2>'+esc(title)+'</h2><div class="viewer-tools">'+(fromGallery?'<button class="btn btn-small btn-outline" data-action="gallery" data-tab="'+galleryTab+'">回到圖鑑</button>':'')+'<button class="btn btn-small btn-outline" data-action="zoom-image" aria-pressed="false">放大閱讀</button><span>保留原始比例</span></div><img class="original-card-image" src="'+imageURL(file)+'" alt="'+esc(title)+'原圖"></div>',true);
  }
  function cardInfo(id) {
    const c=E.CARDS[id],a=state?E.actor(state):null,owner=state?handOwner():null,legal=state?E.choices(state):null;
    const canPlay=state&&!manualPause&&a===owner&&state.phase==='action'&&legal.activeCards.includes(id),canRespond=state&&!manualPause&&a===owner&&state.phase==='response'&&legal.responses.includes(id);
    openModal('<div class="function-detail"><img src="'+imageURL(DATA.functionImages[id])+'" alt="'+esc(c.name)+'完整原創卡面"><div><p class="eyebrow">'+(c.active?'主動功能卡':'即時防禦卡')+'</p><h2>'+esc(c.name)+'</h2><p class="modal-subtitle">'+esc(c.description)+'</p><p class="detail-note">'+(c.active?'在自己回合的功能卡階段使用，每回合最多一張主動牌。':'在事件或攻擊需要你回應時使用，不占主動出牌次數。')+'</p>'+(canPlay?'<button class="btn btn-forest full-width" data-action="play-card" data-card="'+id+'">選擇目標，使用這張牌</button>':canRespond?'<button class="btn btn-forest full-width" data-action="respond-from-modal" data-choice="'+id+'">使用這張防禦牌</button>':'<button class="btn btn-outline full-width" data-action="close-modal">了解，回到桌面</button>')+'</div></div>',true);
  }
  function componentItems() {
    const items=[];
    if(COMPONENTS.map)items.push({title:'花蓮慢食島・原版地圖',image:COMPONENTS.map,kind:'map'});
    (COMPONENTS.pieces||[]).forEach(p=>items.push(p));
    return items;
  }
  function renderComponents() {
    if(COMPONENTS.map)$('#island-map-image').src=imageURL(COMPONENTS.map);
    const cards=[{title:'原版島嶼地圖',note:'原版山海桌板與三條資源軌，帶著分數一起前進。',image:COMPONENTS.map,kind:'map'},{title:'原創卡牌與卡背',note:'地區、事件與功能卡，直接在桌面翻開。',image:COMPONENTS.backs.function,kind:'backs'},{title:'人物小立牌',note:'沿用你們的四位原創人物，陪每位玩家出發。',image:COMPONENTS.standees&&COMPONENTS.standees[0]&&COMPONENTS.standees[0].image||DATA.roles[0].image,kind:'standees'}];
    $('#components-showcase').innerHTML=cards.map(c=>'<button class="component-feature '+c.kind+'" data-action="'+(c.kind==='map'?'component':'gallery')+'" '+(c.kind==='map'?'data-kind="map"':'data-tab="components"')+'><div class="component-image"><img loading="lazy" src="'+imageURL(c.image)+'" alt="'+c.title+'">'+(c.kind==='backs'?'<img class="extra-back" src="'+imageURL(COMPONENTS.backs.event)+'" alt="事件卡原創卡背">':'')+'</div><div><h3>'+c.title+'</h3><p>'+c.note+'</p><span>點開細看</span></div></button>').join('');
  }
  function showGallery(tab) {
    galleryTab=tab||galleryTab;
    const tabs=[['region','地區卡',DATA.regions.length],['event','事件卡',DATA.events.length],['function','功能卡',8],['role','角色卡',4],['components','地圖與配件',componentItems().length]];
    const items=galleryTab==='region'?DATA.regions:galleryTab==='event'?DATA.events:galleryTab==='function'?Object.values(E.CARDS).map(c=>({title:c.name,image:DATA.functionImages[c.id],description:c.description})):galleryTab==='role'?DATA.roles.map(r=>({title:r.name,image:r.image,description:r.subtitle})):componentItems();
    openModal('<p class="eyebrow">THE ORIGINAL COLLECTION</p><h2>慢食島・卡牌與配件圖鑑</h2><p class="modal-subtitle">點選原圖放大。這裡展示完整卡片種類，不顯示本局牌庫順序或其他玩家的手牌。</p><div class="gallery-tabs" role="tablist" aria-label="圖鑑分類">'+tabs.map(([id,label,count])=>'<button role="tab" aria-selected="'+(id===galleryTab)+'" data-action="gallery" data-tab="'+id+'">'+label+'<small>'+count+'</small></button>').join('')+'</div><div class="card-gallery '+(galleryTab==='components'?'component-gallery':'')+'" role="tabpanel">'+items.map(c=>'<button class="gallery-card" data-action="original" data-gallery="true" data-file="'+esc(c.image)+'" data-title="'+esc(c.title||c.name)+'"><img loading="lazy" src="'+imageURL(c.image)+'" alt="'+esc(c.title||c.name)+'原圖"><strong>'+esc(c.title||c.name)+'</strong>'+(c.description?'<small>'+esc(c.description)+'</small>':'')+'</button>').join('')+'</div>',true);
  }
  async function share() {
    if(location.protocol==='file:' || /localhost|127\.0\.0\.1/.test(location.hostname)) {openModal('<h2>把慢食島帶給朋友</h2><p class="modal-subtitle">這是本機版本。網站上線後，這個按鈕就能分享公開網址；也可以直接把完整 HTML 檔案傳給朋友。</p>');return;}
    const url = new URL('.',location.href).href;
    const shareData={title:'花蓮慢食島｜嶼食織心',text:'一張卡，一段地方故事。和我一起來花蓮慢食島，經營在地品牌！',url};
    if(navigator.share){try{await navigator.share(shareData);return;}catch(error){if(error.name==='AbortError')return;}}
    try{await navigator.clipboard.writeText(url);toast('連結已複製，把慢食島分享給朋友吧！');}
    catch(_){openModal('<h2>分享花蓮慢食島</h2><p class="modal-subtitle">長按或選取下方網址，即可複製分享。</p><div class="share-field"><input readonly aria-label="網站分享網址" value="'+esc(url)+'"></div>');}
  }
  document.addEventListener('click',event=>{
    const button=event.target.closest('[data-action]');if(!button||button.disabled)return;
    const action=button.dataset.action;
    if(action==='setup')setup();
    else if(action==='close-modal')closeModal();
    else if(action==='rules')showRules();
    else if(action==='character')characterDetail(Number(button.dataset.id));
    else if(action==='choose-role'){chosenRole=Number(button.dataset.id);setup();}
    else if(action==='mode'){captureSetup();setupMode=button.dataset.mode;setup();}
    else if(action==='select-role'){chosenRole=Number(button.dataset.id);document.querySelectorAll('.role-option').forEach(b=>b.setAttribute('aria-pressed',String(Number(b.dataset.id)===chosenRole)));$('#setup-resources').innerHTML=resourceTags(role(chosenRole).initial);$('#role-note').textContent=role(chosenRole).digitalNote||'';}
    else if(action==='start-game')startGame();
    else if(action==='resume')resume();
    else if(action==='home')goHome();
    else if(action==='new'){if(state&&state.phase!=='finished'){openModal('<h2>開啟新的島嶼冒險？</h2><p class="modal-subtitle">開始新遊戲後，這台裝置原本的進度將被取代。</p><div class="setup-actions"><button class="btn btn-forest" data-action="setup">選擇新遊戲</button><button class="btn btn-outline" data-action="close-modal">繼續這一局</button></div>');}else setup();}
    else if(action==='game-action')perform({type:button.dataset.type});
    else if(action==='reveal'){revealedActor=E.actor(state);render();}
    else if(action==='play-card')choosePlay(button.dataset.card,false);
    else if(action==='card-info')cardInfo(button.dataset.card);
    else if(action==='discard')perform({type:'DISCARD',card:Number(button.dataset.index)});
    else if(action==='respond'){if(button.dataset.choice==='reflect')choosePlay('reflect',true);else perform({type:'RESPOND',choice:button.dataset.choice});}
    else if(action==='target'){selectedTarget=Number(button.dataset.target);document.querySelectorAll('.target-button').forEach(b=>b.classList.toggle('selected',Number(b.dataset.target)===selectedTarget));$('#confirm-play').disabled=false;$('#confirm-play').textContent=cardToPlay==='reflect-response'?'確認反彈':'確認出牌';}
    else if(action==='resource'){selectedResource=Number(button.dataset.resource);document.querySelectorAll('.resource-select button').forEach(b=>b.classList.toggle('selected',Number(b.dataset.resource)===selectedResource));}
    else if(action==='confirm-play')confirmPlay();
    else if(action==='result')showResult();
    else if(action==='share')share();
    else if(action==='about-version')versionInfo();
    else if(action==='original')inspectImage(button.dataset.file,button.dataset.title,button.dataset.gallery==='true');
    else if(action==='gallery')showGallery(button.dataset.tab);
    else if(action==='component')showBoard();
    else if(action==='board-draw'){closeModal();perform({type:button.dataset.type});}
    else if(action==='zoom-image'){const viewer=$('.image-viewer');viewer.classList.toggle('is-zoomed');button.setAttribute('aria-pressed',String(viewer.classList.contains('is-zoomed')));button.textContent=viewer.classList.contains('is-zoomed')?'看完整原圖':'放大閱讀';}
    else if(action==='pause'){manualPause=!manualPause;clearTimeout(timer);render();}
    else if(action==='show-hand'){$('.my-table').scrollIntoView({block:'start',behavior:'auto'});$('#hand-title').focus({preventScroll:true});}
    else if(action==='show-table'){$('.play-table').scrollIntoView({block:'start',behavior:'auto'});}
    else if(action==='respond-from-modal'){closeModal();if(button.dataset.choice==='reflect')choosePlay('reflect',true);else perform({type:'RESPOND',choice:button.dataset.choice});}
  });
  document.addEventListener('change',event=>{if(event.target.id==='player-count'){captureSetup();renderLocalNames();}else if(event.target.id==='ai-speed'){aiDelay=Number(event.target.value);scheduleAI();if(state)save();}});
  $('#modal').addEventListener('cancel',event=>{event.preventDefault();closeModal();});
  $('#modal').addEventListener('click',event=>{if(event.target===$('#modal')){const rect=$('#modal').getBoundingClientRect();if(event.clientX<rect.left||event.clientX>rect.right||event.clientY<rect.top||event.clientY>rect.bottom)closeModal();}});
  document.addEventListener('visibilitychange',()=>{if(document.hidden){clearTimeout(timer);if(state)save();}else scheduleAI();});
  window.addEventListener('pagehide',()=>{clearTimeout(timer);if(state)save();});
  renderCharacters();renderComponents();
  if(location.hash==='#play')setup();
})();
