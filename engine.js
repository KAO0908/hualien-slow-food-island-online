/* 花蓮慢食島 — dependency-free, serializable game rules for the online trial. */
(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.SFIEngine = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var VERSION = 1;
  var RESOURCE_NAMES = ['永續值', '聲望值', '市場值'];
  var CARDS = {
    typhoon: { name: '颱風大風吹', count: 5, active: true, description: '所有未抵擋的玩家，順時針傳遞整副手牌與角色。資源留在原位。' },
    exchange: { name: '交換一下', count: 10, active: true, description: '與一位玩家交換同一項資源的目前數值。' },
    skip: { name: '禁止營業', count: 10, active: true, description: '指定一位玩家跳過下一個完整回合；效果不累加。' },
    steal: { name: '搶奪', count: 10, active: true, description: '從一位玩家的手牌中，隨機拿取一張功能卡。' },
    shield: { name: '卡卡查萬', count: 15, active: false, description: '事件結算前，抵擋這次事件對自己的所有負面資源變動。' },
    role: { name: '角色交換', count: 10, active: true, description: '與一位玩家交換角色；目前資源與座位不變。' },
    no: { name: '我不接受', count: 15, active: false, description: '被其他玩家的功能卡影響時，抵擋該次效果。' },
    reflect: { name: '反彈', count: 10, active: false, description: '被指定時，改由自己將該效果送給另一位玩家，可送回原使用者。' }
  };
  Object.keys(CARDS).forEach(function (id) { CARDS[id].id = id; Object.freeze(CARDS[id]); });
  Object.freeze(CARDS);

  function copy(value) { return JSON.parse(JSON.stringify(value)); }
  function assert(ok, message) { if (!ok) throw new Error(message); }
  function clamp(value) { return Math.min(10, Math.max(0, value)); }
  function vector(value, label) {
    assert(Array.isArray(value) && value.length === 3 && value.every(function (n) { return Number.isInteger(n); }), (label || '資源') + '必須有三個整數。');
    return value.slice();
  }
  function seedNumber(seed) {
    if (typeof seed === 'function') seed = Math.floor(seed() * 4294967296);
    if (seed == null) seed = Date.now() ^ Math.floor(Math.random() * 4294967296);
    if (typeof seed === 'string') {
      var result = 2166136261;
      for (var i = 0; i < seed.length; i++) result = Math.imul(result ^ seed.charCodeAt(i), 16777619);
      seed = result;
    }
    return (Number(seed) >>> 0) || 0x6d2b79f5;
  }
  function random(state) {
    var x = state.rng >>> 0;
    x ^= x << 13; x ^= x >>> 17; x ^= x << 5;
    state.rng = x >>> 0;
    return state.rng / 4294967296;
  }
  function shuffle(state, values) {
    var result = values.slice();
    for (var i = result.length - 1; i > 0; i--) {
      var j = Math.floor(random(state) * (i + 1));
      var item = result[i]; result[i] = result[j]; result[j] = item;
    }
    return result;
  }
  function say(state, text) {
    state.notice = text;
    state.log.push({ turn: state.turn, round: state.round, text: text });
    if (state.log.length > 180) state.log.splice(0, state.log.length - 180);
  }
  function draw(state, kind) {
    if (!state.decks[kind].length) {
      assert(state.discards[kind].length, '沒有可抽取的卡牌。');
      state.decks[kind] = shuffle(state, state.discards[kind]);
      state.discards[kind] = [];
      say(state, (kind === 'function' ? '功能' : kind === 'region' ? '地區' : '事件') + '卡抽完，將棄牌洗勻成為新的牌堆。');
    }
    return state.decks[kind].pop();
  }
  function spend(state, player, card) {
    var index = state.players[player].hand.indexOf(card);
    assert(index !== -1, '手上沒有這張功能卡。');
    state.players[player].hand.splice(index, 1);
    state.discards.function.push(card);
  }
  function normalizeData(data) {
    assert(data && Array.isArray(data.roles) && data.roles.length >= 2, '需要至少兩位角色。');
    assert(Array.isArray(data.regions) && data.regions.length, '需要已核對的地區卡資料。');
    assert(Array.isArray(data.events) && data.events.length, '需要已核對的事件卡資料。');
    var result = copy(data);
    result.roles.forEach(function (role, i) {
      role.id = String(role.id == null ? i + 1 : role.id);
      role.name = String(role.name || '角色 ' + (i + 1));
      role.initial = vector(role.initial, '角色起始資源');
      assert(role.initial.every(function (n) { return n >= 0 && n <= 10; }), '角色起始資源必須在 0–10 之間。');
    });
    ['regions', 'events'].forEach(function (kind) {
      result[kind].forEach(function (card, i) {
        card.id = String(card.id == null ? kind + '-' + (i + 1) : card.id);
        card.title = String(card.title || card.name || '卡牌 ' + (i + 1));
        card.story = String(card.story || card.text || '');
        card.delta = vector(card.delta, card.title + '的資源變化');
        if (card.count != null) assert(Number.isInteger(card.count) && card.count > 0 && card.count < 1000, '卡牌張數必須是正整數。');
      });
    });
    ['roles', 'regions', 'events'].forEach(function (kind) {
      assert(new Set(result[kind].map(function (v) { return v.id; })).size === result[kind].length, '同類卡牌的 id 不可重複。');
    });
    result.events.forEach(function (card) {
      card.target = card.target || 'all';
      assert(['all', 'self', 'others', 'highest', 'lowest', 'selected'].indexOf(card.target) !== -1, '不支援的事件對象：' + card.target);
      if (card.special) {
        assert(['block_resource_gain', 'rock_paper_scissors_loser', 'ambiguous_target'].indexOf(card.special.type) !== -1, '不支援的特殊事件。');
        if (card.special.type === 'block_resource_gain') assert(Number.isInteger(card.special.resource) && card.special.resource >= 0 && card.special.resource < 3, '封鎖事件需要有效的資源欄位。');
      }
    });
    return result;
  }
  function expand(cards) {
    var result = [];
    cards.forEach(function (card) { for (var i = 0; i < (card.count || 1); i++) result.push(card.id); });
    return result;
  }
  function findCard(state, kind, id) {
    return state.data[kind === 'region' ? 'regions' : 'events'].find(function (card) { return card.id === id; });
  }
  function roleOrder(state, player) {
    var role = state.data.roles.find(function (r) { return r.id === player.roleId; });
    if (Number.isFinite(role.order)) return role.order;
    var match = role.id.match(/\d+/);
    return match ? Number(match[0]) : state.data.roles.indexOf(role) + 1;
  }
  function createGame(options, seed) {
    assert(options && Array.isArray(options.players) && options.players.length >= 2 && options.players.length <= 4, '遊戲需要 2–4 位玩家。');
    var data = normalizeData(options.data);
    assert(data.roles.length >= options.players.length, '角色數不足。');
    var state = {
      version: VERSION, rng: seedNumber(seed == null ? options.seed : seed), data: data,
      players: [], active: 0, turn: 1, round: 1, phase: 'region', played: false,
      decks: { function: [], region: [], event: [] }, discards: { function: [], region: [], event: [] },
      pending: null, lastCard: null, log: [], notice: '', winners: [], discardQueue: [], resumePhase: null, blocks: []
    };
    var available = data.roles.map(function (r) { return r.id; });
    options.players.forEach(function (player, i) {
      var roleId = String(player.roleId == null ? available[0] : player.roleId);
      assert(available.indexOf(roleId) !== -1, '角色不存在或已被其他玩家選擇。');
      available.splice(available.indexOf(roleId), 1);
      var role = data.roles.find(function (r) { return r.id === roleId; });
      state.players.push({ id: String(player.id || 'player-' + (i + 1)), name: String(player.name || '玩家 ' + (i + 1)).slice(0, 24), ai: !!player.ai, roleId: roleId, tokenRoleId: roleId, resources: role.initial.slice(), hand: [], skip: 0 });
    });
    Object.keys(CARDS).forEach(function (id) { for (var i = 0; i < CARDS[id].count; i++) state.decks.function.push(id); });
    state.decks.function = shuffle(state, state.decks.function);
    state.decks.region = shuffle(state, expand(data.regions));
    state.decks.event = shuffle(state, expand(data.events));
    state.players.forEach(function (player) { for (var i = 0; i < 3; i++) player.hand.push(draw(state, 'function')); });
    state.active = state.players.reduce(function (best, player, i) { return roleOrder(state, player) < roleOrder(state, state.players[best]) ? i : best; }, 0);
    say(state, state.players[state.active].name + '先開始，請抽一張地區卡。');
    return state;
  }
  function checkWinners(state) {
    var winners = [];
    state.players.forEach(function (player, i) { if (player.resources.filter(function (n) { return n >= 10; }).length >= 2) winners.push(i); });
    if (!winners.length) return false;
    state.winners = winners; state.phase = 'finished'; state.pending = null; state.discardQueue = []; state.resumePhase = null;
    say(state, winners.map(function (i) { return state.players[i].name; }).join('、') + (winners.length > 1 ? '同時達標，共同獲勝！' : '有兩項資源達到 10 分，獲勝！'));
    return true;
  }
  function settle(state, nextPhase) {
    state.pending = null;
    if (checkWinners(state)) return;
    state.discardQueue = [];
    state.players.forEach(function (player, i) { if (player.hand.length > 7) state.discardQueue.push(i); });
    if (state.discardQueue.length) {
      state.phase = 'discard'; state.resumePhase = nextPhase;
      say(state, state.players[state.discardQueue[0]].name + '的手牌超過 7 張，請選擇要棄掉的卡。');
    } else { state.phase = nextPhase; state.resumePhase = null; }
  }
  function gainBlocked(state, index, resource) {
    return (state.blocks || []).some(function (block) { return block.resource === resource && state.turn <= block.untilTurn && block.protected.indexOf(index) === -1; });
  }
  function changeResources(state, index, delta) {
    var before = state.players[index].resources.slice();
    state.players[index].resources = before.map(function (n, i) { return clamp(n + (delta[i] > 0 && gainBlocked(state, index, i) ? 0 : delta[i])); });
    return { player: index, before: before, after: state.players[index].resources.slice(), delta: state.players[index].resources.map(function (n, i) { return n - before[i]; }) };
  }
  function conditionMatches(condition, player, state) {
    if (!condition) return true;
    if (Array.isArray(condition)) return condition.every(function (c) { return conditionMatches(c, player, state); });
    if (condition.all) return condition.all.every(function (c) { return conditionMatches(c, player, state); });
    if (condition.any) return condition.any.some(function (c) { return conditionMatches(c, player, state); });
    if (condition.roleId != null) return player.roleId === String(condition.roleId);
    var resource = typeof condition.resource === 'string' ? ['sustainability', 'reputation', 'market'].indexOf(condition.resource) : condition.resource;
    assert(Number.isInteger(resource) && resource >= 0 && resource < 3, '事件條件需要有效的資源欄位。');
    var value = player.resources[resource], threshold = Number(condition.value);
    if (condition.op === 'min' || condition.op === 'max') {
      var edge = (condition.op === 'min' ? Math.min : Math.max).apply(Math, state.players.map(function (p) { return p.resources[resource]; }));
      return value === edge;
    }
    assert(Number.isFinite(threshold), '事件條件需要有效數值。');
    switch (condition.op || '>=') {
      case '>=': return value >= threshold;
      case '>': return value > threshold;
      case '<=': return value <= threshold;
      case '<': return value < threshold;
      case '=': case '==': case '===': return value === threshold;
      case '!=': case '!==': return value !== threshold;
      default: throw new Error('不支援的事件條件。');
    }
  }
  function eventTargets(state, card) {
    var targets = state.players.map(function (_, i) { return i; });
    if (card.special && card.special.type === 'rock_paper_scissors_loser') return [Math.floor(random(state) * state.players.length)];
    if (card.target === 'self') targets = [state.active];
    if (card.target === 'others') targets = targets.filter(function (i) { return i !== state.active; });
    if (card.target === 'highest' || card.target === 'lowest') {
      var resource = card.resource == null ? 2 : card.resource;
      var values = state.players.map(function (p) { return resource === 'total' ? p.resources.reduce(function (a, b) { return a + b; }, 0) : p.resources[resource]; });
      var edge = (card.target === 'highest' ? Math.max : Math.min).apply(Math, values);
      targets = targets.filter(function (i) { return values[i] === edge; });
    }
    var condition = card.special && card.special.type === 'ambiguous_target' ? card.special.printedCondition : card.condition;
    return targets.filter(function (i) { return conditionMatches(condition, state.players[i], state); });
  }
  function resolveEvent(state) {
    var pending = state.pending;
    var changes = pending.effects.map(function (effect) {
      var delta = effect.delta.map(function (n) { return pending.protected.indexOf(effect.player) !== -1 && n < 0 ? 0 : n; });
      return changeResources(state, effect.player, delta);
    });
    state.lastCard.changes = changes;
    state.lastCard.protected = pending.protected.slice();
    if (pending.card.special && pending.card.special.type === 'block_resource_gain') {
      nextBlock(state, pending);
    } else say(state, pending.effects.length ? '事件「' + pending.card.title + '」已完成結算。' : '這次沒有符合事件條件的玩家，資源不變。');
    settle(state, 'draw-function');
  }
  function nextBlock(state, pending) {
    var resource = pending.card.special.resource;
    var block = { resource: resource, untilTurn: state.turn + state.players.length - 1, protected: pending.protected.slice(), cardId: pending.card.id, title: pending.card.title };
    state.blocks.push(block);
    state.lastCard.block = copy(block);
    state.lastCard.digitalNote = '線上版將「本輪」定義為從現在起，到抽卡玩家下一個回合開始前。卡卡查萬可使自己免受這次限制。';
    say(state, '「' + pending.card.title + '」生效：到' + state.players[state.active].name + '下個回合開始前，未抵擋玩家不能增加' + RESOURCE_NAMES[resource] + '。');
  }
  function validTarget(state, source, target) {
    return Number.isInteger(target) && target >= 0 && target < state.players.length && target !== source;
  }
  function canReact(state, player, kind) {
    var hand = state.players[player].hand;
    return kind === 'event' ? hand.indexOf('shield') !== -1 : hand.indexOf('no') !== -1 || (kind === 'attack' && hand.indexOf('reflect') !== -1);
  }
  function resolveAttack(state) {
    var pending = state.pending;
    var source = state.players[pending.source], target = state.players[pending.target];
    var changes = [];
    if (pending.card === 'exchange') {
      if ((target.resources[pending.resource] > source.resources[pending.resource] && gainBlocked(state, pending.source, pending.resource)) || (source.resources[pending.resource] > target.resources[pending.resource] && gainBlocked(state, pending.target, pending.resource))) {
        say(state, RESOURCE_NAMES[pending.resource] + '正受到事件限制，這次資源交換不生效。');
        state.lastCard.blocked = true;
        settle(state, 'action');
        return;
      }
      var sourceBefore = source.resources.slice(), targetBefore = target.resources.slice();
      var old = source.resources[pending.resource];
      source.resources[pending.resource] = target.resources[pending.resource]; target.resources[pending.resource] = old;
      changes = [pending.source, pending.target].map(function (i, j) {
        var before = j === 0 ? sourceBefore : targetBefore;
        return { player: i, before: before, after: state.players[i].resources.slice(), delta: state.players[i].resources.map(function (n, k) { return n - before[k]; }) };
      });
      say(state, source.name + '與' + target.name + '交換了' + RESOURCE_NAMES[pending.resource] + '。');
    } else if (pending.card === 'skip') {
      target.skip = 1;
      say(state, target.name + '將跳過下一個回合。');
    } else if (pending.card === 'steal') {
      if (target.hand.length) {
        var at = Math.floor(random(state) * target.hand.length);
        source.hand.push(target.hand.splice(at, 1)[0]);
        say(state, source.name + '隨機取得' + target.name + '的一張功能卡。');
      } else say(state, target.name + '沒有手牌可被搶奪，效果結束。');
    } else if (pending.card === 'role') {
      var role = source.roleId; source.roleId = target.roleId; target.roleId = role;
      say(state, source.name + '與' + target.name + '交換角色，目前資源保持不變。');
    }
    state.lastCard.changes = changes;
    state.lastCard.resolvedSource = pending.source;
    state.lastCard.resolvedTarget = pending.target;
    settle(state, 'action');
  }
  function resolveTyphoon(state) {
    var pending = state.pending;
    var participants = state.players.map(function (_, i) { return i; }).filter(function (i) { return pending.protected.indexOf(i) === -1; });
    if (participants.length > 1) {
      var before = participants.map(function (i) { return { hand: state.players[i].hand.slice(), roleId: state.players[i].roleId }; });
      participants.forEach(function (index, offset) {
        var gift = before[(offset - 1 + participants.length) % participants.length];
        state.players[index].hand = gift.hand; state.players[index].roleId = gift.roleId;
      });
      say(state, participants.map(function (i) { return state.players[i].name; }).join('、') + '順時針交換手牌與角色，資源留在原位。');
    } else say(state, '其他玩家都已抵擋，颱風沒有造成交換。');
    state.lastCard.protected = pending.protected.slice();
    settle(state, 'action');
  }
  function actor(state) {
    if (state.phase === 'finished') return null;
    if (state.phase === 'discard') return state.discardQueue[0];
    if (state.phase === 'response') return state.pending.kind === 'attack' ? state.pending.target : state.pending.queue[0];
    return state.active;
  }
  function choices(state) {
    var playerIndex = actor(state), result = { actor: playerIndex, phase: state.phase, actions: [], responses: [], activeCards: [], targets: [], resources: [0, 1, 2], canEnd: false, discardCards: [] };
    if (playerIndex == null) return result;
    var player = state.players[playerIndex];
    result.targets = state.players.map(function (_, i) { return i; }).filter(function (i) { return i !== playerIndex; });
    if (state.phase === 'region') result.actions = ['DRAW_REGION'];
    if (state.phase === 'event') result.actions = ['DRAW_EVENT'];
    if (state.phase === 'draw-function') result.actions = ['DRAW_FUNCTION'];
    if (state.phase === 'action') {
      result.actions = ['END_TURN']; result.canEnd = true;
      if (!state.played) {
        result.activeCards = Array.from(new Set(player.hand)).filter(function (id) { return CARDS[id].active; });
        if (result.activeCards.length) result.actions.unshift('PLAY');
      }
    }
    if (state.phase === 'response') {
      result.actions = ['RESPOND']; result.responses = ['pass'];
      if (state.pending.kind === 'event') {
        if (player.hand.indexOf('shield') !== -1) result.responses.push('shield');
      } else {
        if (player.hand.indexOf('no') !== -1) result.responses.push('no');
        if (state.pending.kind === 'attack' && player.hand.indexOf('reflect') !== -1) result.responses.push('reflect');
      }
    }
    if (state.phase === 'discard') {
      result.actions = ['DISCARD'];
      result.discardCards = player.hand.map(function (id, index) { return { id: id, index: index }; });
    }
    return result;
  }
  function apply(state, action) {
    assert(state && state.version === VERSION, '存檔版本不相容。');
    assert(action && typeof action.type === 'string', '請提供有效操作。');
    assert(state.phase !== 'finished', '這場遊戲已結束。');
    var legal = choices(state);
    assert(legal.actions.indexOf(action.type) !== -1, '目前階段無法進行這個操作。');
    var next = copy(state), player = next.players[next.active];
    if (action.type === 'DRAW_REGION') {
      var regionId = draw(next, 'region'), region = findCard(next, 'region', regionId);
      next.discards.region.push(regionId);
      next.lastCard = { kind: 'region', card: copy(region), player: next.active, changes: [changeResources(next, next.active, region.delta)] };
      say(next, player.name + '探索「' + region.title + '」，依卡牌調整資源。');
      settle(next, 'event');
    } else if (action.type === 'DRAW_EVENT') {
      var eventId = draw(next, 'event'), event = findCard(next, 'event', eventId);
      next.discards.event.push(eventId);
      var targets = eventTargets(next, event);
      var effects = targets.map(function (i) { return { player: i, delta: event.delta.slice() }; });
      next.lastCard = { kind: 'event', card: copy(event), player: next.active, changes: [] };
      next.pending = { kind: 'event', card: copy(event), effects: effects, protected: [], queue: effects.filter(function (e) { return canReact(next, e.player, 'event') && (e.delta.some(function (n) { return n < 0; }) || (event.special && event.special.type === 'block_resource_gain')); }).map(function (e) { return e.player; }) };
      if (event.special && event.special.type === 'rock_paper_scissors_loser') {
        next.lastCard.selectedPlayer = targets[0];
        next.lastCard.digitalNote = '線上版以抽籤代替猜拳。';
        say(next, '線上版以抽籤代替猜拳：' + next.players[targets[0]].name + '抽中「輪灌危機」，將承受這次事件。');
      }
      if (event.special && event.special.type === 'ambiguous_target') {
        next.lastCard.digitalNote = '原卡觸發條件與效果對象有歧義；線上試玩採「永續值至少 4 的玩家扣 2 點」。';
        say(next, '線上試玩判讀：「土壤養分流失」只影響永續值至少 4 的玩家。');
      }
      if (next.pending.queue.length) {
        next.phase = 'response';
        say(next, '事件「' + event.title + '」即將結算，受影響玩家可使用「卡卡查萬」。');
      } else resolveEvent(next);
    } else if (action.type === 'DRAW_FUNCTION') {
      var functionId = draw(next, 'function');
      player.hand.push(functionId);
      say(next, player.name + '補充 1 張功能卡，可以使用 1 張主動功能卡或結束回合。');
      settle(next, 'action');
    } else if (action.type === 'PLAY') {
      assert(legal.activeCards.indexOf(action.card) !== -1, '這張卡不能在此時使用。');
      if (action.card !== 'typhoon') assert(validTarget(next, next.active, action.target), '請指定其他玩家。');
      if (action.card === 'exchange') assert(Number.isInteger(action.resource) && action.resource >= 0 && action.resource < 3, '請選擇一項資源。');
      spend(next, next.active, action.card);
      next.played = true;
      next.lastCard = { kind: 'function', card: copy(CARDS[action.card]), player: next.active, changes: [] };
      if (action.card === 'typhoon') {
        next.pending = { kind: 'typhoon', card: action.card, source: next.active, protected: [], queue: next.players.map(function (_, i) { return i; }).filter(function (i) { return i !== next.active && canReact(next, i, 'typhoon'); }) };
        next.phase = 'response';
        say(next, player.name + '使用「颱風大風吹」，其他玩家可選擇抵擋。');
        if (!next.pending.queue.length) resolveTyphoon(next);
      } else {
        next.pending = { kind: 'attack', card: action.card, source: next.active, originalSource: next.active, target: action.target, resource: action.resource == null ? null : action.resource, responded: [] };
        next.phase = 'response';
        say(next, player.name + '對' + next.players[action.target].name + '使用「' + CARDS[action.card].name + '」。');
        if (!canReact(next, action.target, 'attack')) resolveAttack(next);
      }
    } else if (action.type === 'RESPOND') {
      assert(legal.responses.indexOf(action.choice) !== -1, '無法使用這種回應。');
      var responder = legal.actor, pending = next.pending;
      if (action.choice === 'reflect') assert(validTarget(next, responder, action.target), '請選擇反彈對象。');
      if (action.choice !== 'pass') spend(next, responder, action.choice);
      if (pending.kind === 'event') {
        if (action.choice === 'shield') { pending.protected.push(responder); say(next, next.players[responder].name + '使用「卡卡查萬」，保護自己免受這次事件的負面影響。'); }
        pending.queue.shift();
        if (!pending.queue.length) resolveEvent(next);
        else say(next, '輪到' + next.players[pending.queue[0]].name + '回應事件。');
      } else if (pending.kind === 'typhoon') {
        if (action.choice === 'no') { pending.protected.push(responder); say(next, next.players[responder].name + '抵擋颱風，保留自己的手牌與角色。'); }
        pending.queue.shift();
        if (!pending.queue.length) resolveTyphoon(next);
        else say(next, '輪到' + next.players[pending.queue[0]].name + '決定是否抵擋颱風。');
      } else {
        pending.responded.push(responder);
        if (action.choice === 'no') {
          say(next, next.players[responder].name + '使用「我不接受」，這次功能卡效果取消。');
          next.lastCard.cancelled = true;
          settle(next, 'action');
        } else if (action.choice === 'reflect') {
          pending.source = responder; pending.target = action.target;
          say(next, next.players[responder].name + '將「' + CARDS[pending.card].name + '」反彈給' + next.players[action.target].name + '。');
          if (pending.responded.indexOf(action.target) !== -1 || !canReact(next, action.target, 'attack')) resolveAttack(next);
        } else resolveAttack(next);
      }
    } else if (action.type === 'DISCARD') {
      var discardPlayer = next.players[legal.actor];
      assert(Number.isInteger(action.card) && action.card >= 0 && action.card < discardPlayer.hand.length, '請選擇要棄掉的手牌位置。');
      var discarded = discardPlayer.hand.splice(action.card, 1)[0];
      next.discards.function.push(discarded);
      say(next, discardPlayer.name + '棄掉「' + CARDS[discarded].name + '」。');
      if (discardPlayer.hand.length <= 7) next.discardQueue.shift();
      if (!next.discardQueue.length) { next.phase = next.resumePhase; next.resumePhase = null; }
    } else if (action.type === 'END_TURN') {
      next.played = false; next.lastCard = null;
      var count = 0;
      do {
        next.active = (next.active + 1) % next.players.length; next.turn++;
        next.round = Math.floor((next.turn - 1) / next.players.length) + 1;
        next.blocks = (next.blocks || []).filter(function (block) { return block.untilTurn >= next.turn; });
        if (next.players[next.active].skip) {
          next.players[next.active].skip = 0;
          say(next, next.players[next.active].name + '受到「禁止營業」影響，本回合跳過。');
        } else break;
        count++;
      } while (count <= next.players.length);
      next.phase = 'region';
      say(next, '輪到' + next.players[next.active].name + '，請抽一張地區卡。');
    }
    return next;
  }
  function score(player) {
    var sorted = player.resources.slice().sort(function (a, b) { return b - a; });
    return sorted[0] + sorted[1] * 1.6 + sorted[2] * 0.2;
  }
  function aiAction(state) {
    var legal = choices(state), index = legal.actor;
    if (index == null) return null;
    if (state.phase === 'region') return { type: 'DRAW_REGION' };
    if (state.phase === 'event') return { type: 'DRAW_EVENT' };
    if (state.phase === 'draw-function') return { type: 'DRAW_FUNCTION' };
    var me = state.players[index];
    if (state.phase === 'discard') {
      var value = { no: 8, reflect: 9, shield: 7, exchange: 10, skip: 5, steal: 4, typhoon: 3, role: 1 };
      var weakest = me.hand.reduce(function (best, id, i) { return value[id] < value[me.hand[best]] ? i : best; }, 0);
      return { type: 'DISCARD', card: weakest };
    }
    if (state.phase === 'response') {
      var pending = state.pending;
      if (pending.kind === 'event') return { type: 'RESPOND', choice: legal.responses.indexOf('shield') !== -1 ? 'shield' : 'pass' };
      if (pending.kind === 'typhoon') {
        var defend = me.hand.length > 3 && legal.responses.indexOf('no') !== -1;
        return { type: 'RESPOND', choice: defend ? 'no' : 'pass' };
      }
      if (pending.card === 'role' || (pending.card === 'steal' && !me.hand.length)) return { type: 'RESPOND', choice: 'pass' };
      if (pending.card === 'exchange' && state.players[pending.source].resources[pending.resource] >= me.resources[pending.resource]) return { type: 'RESPOND', choice: 'pass' };
      if (legal.responses.indexOf('reflect') !== -1) return { type: 'RESPOND', choice: 'reflect', target: pending.source };
      return { type: 'RESPOND', choice: legal.responses.indexOf('no') !== -1 ? 'no' : 'pass' };
    }
    if (state.phase === 'action') {
      if (!legal.activeCards.length) return { type: 'END_TURN' };
      var opponents = legal.targets.slice().sort(function (a, b) { return score(state.players[b]) - score(state.players[a]); });
      if (legal.activeCards.indexOf('exchange') !== -1) {
        var best = null, gain = 0;
        opponents.forEach(function (target) {
          for (var resource = 0; resource < 3; resource++) {
            var amount = state.players[target].resources[resource] - me.resources[resource];
            if (amount > gain) { gain = amount; best = { type: 'PLAY', card: 'exchange', target: target, resource: resource }; }
          }
        });
        if (best) return best;
      }
      if (legal.activeCards.indexOf('skip') !== -1) {
        var toSkip = opponents.find(function (i) { return !state.players[i].skip; });
        if (toSkip != null) return { type: 'PLAY', card: 'skip', target: toSkip };
      }
      if (legal.activeCards.indexOf('steal') !== -1) {
        var toSteal = opponents.find(function (i) { return state.players[i].hand.length > 0; });
        if (toSteal != null) return { type: 'PLAY', card: 'steal', target: toSteal };
      }
      if (legal.activeCards.indexOf('typhoon') !== -1 && me.hand.length <= 3 && opponents.some(function (i) { return state.players[i].hand.length >= 4; })) return { type: 'PLAY', card: 'typhoon' };
      return { type: 'END_TURN' };
    }
    return null;
  }
  function validateState(state) {
    assert(state && state.version === VERSION && state.players.length >= 2 && state.players.length <= 4, '存檔格式不正確。');
    assert(Number.isInteger(state.active) && state.active >= 0 && state.active < state.players.length, '目前玩家無效。');
    assert(['region', 'event', 'draw-function', 'action', 'response', 'discard', 'finished'].indexOf(state.phase) !== -1, '遊戲階段無效。');
    state.players.forEach(function (p) {
      vector(p.resources);
      assert(p.resources.every(function (v) { return v >= 0 && v <= 10; }), '資源超出範圍。');
      assert(p.hand.every(function (id) { return !!CARDS[id]; }), '手牌不正確。');
      assert(p.skip === 0 || p.skip === 1, '跳過回合狀態不正確。');
      assert(state.data.roles.some(function (r) { return r.id === p.roleId; }), '角色資料不正確。');
      assert(p.hand.length <= 7 || state.phase === 'discard' || state.phase === 'response' || state.phase === 'finished', '手牌超過上限但未進入棄牌階段。');
    });
    var all = state.players.reduce(function (a, p) { return a.concat(p.hand); }, []).concat(state.decks.function, state.discards.function);
    Object.keys(CARDS).forEach(function (id) { assert(all.filter(function (value) { return value === id; }).length === CARDS[id].count, '功能卡張數不守恆：' + id); });
    ['region', 'event'].forEach(function (kind) {
      var initial = expand(state.data[kind === 'region' ? 'regions' : 'events']);
      var current = state.decks[kind].concat(state.discards[kind]);
      assert(initial.length === current.length, '故事卡張數不守恆。');
      var count = {};
      initial.forEach(function (id) { count[id] = (count[id] || 0) + 1; });
      current.forEach(function (id) { count[id] = (count[id] || 0) - 1; });
      assert(Object.keys(count).every(function (id) { return count[id] === 0; }), '故事卡內容不守恆。');
    });
    if (state.phase === 'response') assert(state.pending && actor(state) != null, '回應狀態不正確。');
    if (state.phase === 'discard') assert(state.discardQueue.length && state.players[actor(state)].hand.length > 7, '棄牌狀態不正確。');
    return true;
  }
  return { VERSION: VERSION, CARDS: CARDS, RESOURCE_NAMES: RESOURCE_NAMES, createGame: createGame, apply: apply, dispatch: apply, actor: actor, choices: choices, aiAction: aiAction, validateState: validateState, gainBlocked: gainBlocked };
});
