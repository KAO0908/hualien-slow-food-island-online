# 花蓮慢食島：線上試玩引擎

這份文件記錄網站採用的 **線上試玩補充規則**。它不是對實體桌遊原規則的追認。原始說明書未定義或卡面有歧義的部分，列於下方。

## 載入與資料

一般網頁：`<script src="engine.js"></script>`，API 為 `window.SFIEngine`。
Node：`const E = require('./engine.js')`。不需安裝套件；可用於 `file://` 的單檔打包版。

```js
const state = SFIEngine.createGame({
  players: [
    { name: '你', ai: false, roleId: '1' },
    { name: '小島夥伴', ai: true, roleId: '2' }
  ],
  data: {
    roles: [{ id: '1', name: '角色名稱', initial: [0, 3, 2] }, /* … */],
    regions: [{ id: 'north-1', title: '原卡標題', story: '原卡故事', delta: [2, 0, 0] }],
    events: [{ id: 'event-1', title: '原卡標題', story: '', delta: [1, 0, 0], target: 'all' }]
  }
}, 'optional-replay-seed');
```

`initial` 與 `delta` 的順序一律為 **永續、聲望、市場**。角色 ID 一律轉字串。`data` 原有圖片、來源、故事、備註等欄位會保留。每筆卡可加 `count` 表示重複張數，預設一張。引擎不會自行編造地區／事件卡。

實際原檔：地區卡 59 張，其中 `central-8` 的印刷數值是「農作物 +3」，尚無對應三大資源，應暫不加入可玩牌庫；其餘 58 張可依已核對 `delta` 使用。事件卡 29 張。說明書的 60 張地區卡、35 張事件卡與目前檔案盤點不一致，不應虛增卡片以湊數。

角色一未標示永續值，網站先以 0 起算並明示「原卡未標，線上試玩暫以 0 起算」；此資料整理在主程式完成，引擎本身要求三個完整整數。

## 不可變狀態 API

`nextState = E.apply(state, action)`：回傳新狀態，不修改輸入。無效動作丟出 Error。`E.dispatch` 為同一函式別名。

`E.actor(state)`：此刻應操作的玩家索引，可能是回應者或棄牌者；結束時為 `null`。

`E.choices(state)`：回傳 `{ actor,phase,actions,responses,activeCards,targets,resources,canEnd,discardCards }`。`discardCards` 是 `[{id,index}]`；`activeCards` 是去重的功能卡 ID。`targets` 是除了當前操作玩家的其他座位索引。

`E.aiAction(state)`：產生目前操作人的一個合法動作，無需限定 `ai: true`，適合完整自動測試。對玩家用作提示時，應只建議而非直接代按。

`E.validateState(state)`：檢查資源、階段、角色與卡牌守恆；通過回傳 true。

`E.gainBlocked(state, playerIndex, resourceIndex)`：查詢某位玩家某資源是否暫時不能增加。

| `state.phase` | 操作 |
| --- | --- |
| `region` | `{type:'DRAW_REGION'}` |
| `event` | `{type:'DRAW_EVENT'}` |
| `draw-function` | `{type:'DRAW_FUNCTION'}` |
| `action` | `{type:'PLAY',card:'exchange',target:1,resource:0}` 或 `{type:'END_TURN'}` |
| `response` | `{type:'RESPOND',choice:'pass'|'shield'|'no'|'reflect',target?:1}` |
| `discard` | `{type:'DISCARD',card:手牌陣列索引}` |
| `finished` | 無操作；重新 `createGame` 開新局 |

`PLAY` 的 typhoon 不需 target；其他主動卡需要其他玩家 target。exchange 另需 resource。reflect 另需選擇反彈 target。角色、資源選擇及反彈對象都在卡片確定打出前選好，以免消耗後無法選擇。

## 狀態與顯示

```js
{
  version: 1,
  rng: 123,                    // 可序列化的亂數狀態
  data: {roles,regions,events},
  players: [{
    id:'player-1', name:'你', ai:false,
    roleId:'1', tokenRoleId:'1',
    resources:[0,3,2], hand:['shield','exchange'], skip:0
  }],
  active: 0,                  // 本回合玩家，不一定是 actor
  turn: 1, round: 1,
  phase:'region', played:false,
  decks:{function:[],region:[],event:[]},
  discards:{function:[],region:[],event:[]},
  pending:null,
  lastCard:null,
  notice:'最新提示',
  log:[{turn:1,round:1,text:'一條完整中文紀錄'}],
  winners:[],                 // 可有複數共同獲勝者的座位索引
  blocks:[],
  discardQueue:[], resumePhase:null
}
```

`log` 保留最近 180 筆。渲染使用 `textContent`，不要當 HTML 插入。整個 state 可用 JSON 儲存並恢復，包含牌庫與亂數，因此在同一存檔做相同操作會抽出相同結果。

`lastCard`：

```js
{
  kind:'region'|'event'|'function',
  card:{ /* 完整卡片資料；功能卡含 id/name/description/count/active */ },
  player:0,
  changes:[{player:0,before:[0,3,2],after:[2,3,2],delta:[2,0,0]}],
  digitalNote:'可選：這張卡採用的線上補充規則',
  protected:[1],             // 可選：抵擋事件或颱風的玩家
  selectedPlayer:2,          // 可選：抽籤選中對象
  block:{ /* 同 blocks 格式 */ },
  cancelled:true,            // 可選：被「我不接受」取消
  blocked:true,              // 可選：因資源成長封鎖而無效
  resolvedSource:1, resolvedTarget:0
}
```

功能卡名稱是 `card.name`，地區／事件是 `card.title`。`pending.kind` 有 `event`、`attack`、`typhoon`；`pending.card` 在事件是原事件物件，另兩者為功能卡 ID。UI 可用 `lastCard` 統一渲染，不需依賴 `pending.card` 的差異。

`blocks`：`[{resource:0, untilTurn:7, protected:[1], cardId:'event-24',title:'農業事件'}]`。當 `state.turn > untilTurn` 自動移除。玩家是否被限制以 `E.gainBlocked` 為準。

## 線上試玩補充規則 V1

1. **完整順序：** 抽地區卡、處理事件、補 1 張功能卡、最多使用 1 張主動功能卡、換人。可以不使用主動卡。防禦卡只在指定回應時機使用，不占主動卡名額。
2. **功能卡張數：** 颱風 5、交換 10、禁止營業 10、搶奪 10、卡卡查萬 15、角色交換 10、我不接受 15、反彈 10，合計 85 張。每人開局抽 3 張。
3. **手牌：** 上限 7 張，超過時選擇棄到 7 張才能繼續；沒有補牌以外的「自動補滿」。地區卡上單獨印出的「功能卡」字樣，因未有明確效果說明，暫不視為再抽一張的規則。
4. **資源：** 最低 0、最高 10。每張卡完整結算後判斷勝利，任意兩項達 10 即獲勝；同一張卡讓多人達標，並列共同獲勝。
5. **起始人：** 場上角色編號最小者開始，因此沒有抽到一號角色也能遊玩。順時針換人。
6. **牌庫：** 各類抽牌堆耗盡時只將該類棄牌洗回；手上卡不會被洗回。地區卡依網站使用的已核對卡片混合抽取。
7. **資源交換：** 交換雙方「同一項」目前數值。
8. **角色交換：** 只換角色卡，目前資源、座位及原始玩家標記不換，也不重設起始分數。
9. **颱風：** 打出的颱風與回應卡先進棄牌堆。未抵擋的玩家依座位順時針循環傳遞剩餘整副手牌及角色。抵擋者保留角色和手牌，跳過其座位。資源留在原玩家。
10. **禁止營業：** 跳過下一個完整回合，多次效果不累加。被跳過的人在其他玩家回合仍可防禦。
11. **搶奪：** 從對方未知手牌隨機抽 1 張；對方沒牌時無效果。亂數可隨存檔重播。
12. **卡卡查萬：** 對自己抵擋本次事件所有負面資源變動，保留同張卡的正面效果。也能免疫本次事件產生的資源成長封鎖。
13. **我不接受：** 可抵擋颱風、資源交換、禁止營業、搶奪、角色交換。颱風只讓自己退出交換，其他人繼續；單人指定卡則取消該次效果。
14. **反彈：** 只回應單人指定的交換、禁止營業、搶奪、角色交換，不能反彈颱風。反彈後由回應者成為新效果來源，選另一位玩家（可選原使用者）。每人在同一條攻防鏈最多回應一次；再次回到已回應者就直接結算，避免無限反彈。
15. **並列最高／最低：** 所有並列者均符合事件條件。條件以事件發動當下數值一次判定，資源變化不影響同卡其他玩家資格。
16. **農業／部落／市集限制事件：** 這三張的「本輪」採從事件抽出起，到抽卡玩家下一個回合開始前。被禁止營業而跳過的回合仍計入期間。正向加分被擋住，扣分正常；若一筆資源交換會讓受限制者取得較高數值，整筆交換無效但仍消耗該卡。持續事件各自記錄，抵擋其中一張不會移除另一張的限制。
17. **輪灌危機：** 為方便單人對電腦及同裝置輪流，線上版以等機率抽籤代替猜拳，只選 1 位玩家承受永續 -1、市場 -2。卡片與紀錄明示此替代方式。
18. **土壤養分流失：** 原卡的條件與全體字樣互相歧義，線上試玩暫採「永續值至少 4 的玩家各減 2 點」，卡片與紀錄明示此解讀。
19. **原卡保留：** 文化傳承困境的條件是「聲望至少 5」，扣分是「市場 -2」；灌溉設備升級依卡面仍是「永續至少 5 的玩家永續 -2」，不因名稱看似正面而擅自改成加分。

角色一缺漏的永續值與上述歧義，應在團隊確認後更新資料／規則版本。遊戲可玩不代表實體說明書已釐清。

## 驗證

在專案目錄執行：

```sh
node --test tests/engine.test.cjs
```

涵蓋：8 種功能卡、單卡一回合限制、反彈方向與有界鏈、多人颱風抵擋、盾牌與正負混合事件、上下限、同時勝利、資源封鎖與到期、抽籤可重播、卡片重洗、7 張上限、非法操作不修改狀態、所有牌堆張數守恆及完整 AI 對局。
