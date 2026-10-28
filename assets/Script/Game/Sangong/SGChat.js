var SGModel           = require('./SGModel');
var SGProto           = require('./SGProto');
var RoomProto         = require('../../API/RoomProto');
var HallApi           = require('../../API/HallAPI');
var RoomAPI           = require('../../API/RoomAPI');
var RoomMessageRouter = 'game.gameHandler.roomMessageNotify';
var GameMessageRouter = 'game.gameHandler.gameMessageNotify';

cc.Class({
	extends: cc.Component,
	properties: {
		textPanle:cc.Node, // 
		textContent:cc.Node 
	},

	onLoad: function () {
		this.emotionLayout = cc.find('Panel/EmotionScrollView/view/content', this.node);
		let emotionNode = cc.find('emotion', this.node);
		for (let i = 0; i <= 23; ++i) {
			let node = cc.instantiate(emotionNode);
			Global.CCHelper.updateSpriteFrame(`Chat/Emotion/${i}/${i}_se`, node.getComponent(cc.Sprite)); 
			node.on(cc.Node.EventType.TOUCH_END, this.onEmotionClick.bind(this, i), this);
			node.parent = this.emotionLayout;
			node.active = true;
		}
		// ========== 修复 "Uncaught TypeError: Cannot set properties of null (setting 'active')" ==========
		//   报错出现在 onButtonClick 里 cc.find('Button', this.node).active = false 这一行:
		//   bg / Panel 都能正常 cc.find 到 (说明它们仍是 this.node 的直接子节点), 唯独 Button 为 null。
		//   cc.find(name, referenceNode) 在 name 里不带 '/' 时, 只会按"直接子节点"匹配, 不会往深层子
		//   节点递归查找。也就是说场景里触发 onButtonClick 的那个 Button 节点, 目前已经不是 this.node
		//   的直接子节点了 (被拖到别的父节点下面/改了层级), 用普通 cc.find('Button', this.node) 就再也
		//   找不到, 但它身上的 Button 组件依然挂着 onButtonClick 事件, 点击照样能触发回调, 回调里一
		//   访问 .active 就直接抛异常炸掉整个后续逻辑。
		//   修复方案:
		//     1) 用 _findDeep 做"找不到就递归遍历全部子孙节点再找一次"的兜底查找, 不再因为层级变动就找不到。
		//     2) onLoad 时把 bg/Panel/Button/EditBox/EmotionScrollView/MsgScrollView 这几个关键节点
		//        缓存到 this.xxxNode 上, 后面的方法都优先用缓存, 缓存缺失时才现查, 减少重复遍历开销。
		//     3) 所有用到这些节点的地方都加空判断 + console.error 提示, 找不到就跳过而不是让页面直接崩溃。
		try {
			this.bgNode        = this._findDeep('bg');
			this.panelNode      = this._findDeep('Panel');
			this.btnNode        = this._findButtonNode();
			this.editBoxNode    = this._findDeep('EditBox', this.panelNode) || cc.find('Panel/EditBox', this.node);
			this.emoScrollNode  = this._findDeep('EmotionScrollView', this.panelNode) || cc.find('Panel/EmotionScrollView', this.node);
			this.msgScrollNode  = this._findDeep('MsgScrollView', this.panelNode) || cc.find('Panel/MsgScrollView', this.node);

			if (this.bgNode)    { this.bgNode.active    = false; }
			if (this.panelNode) { this.panelNode.active = false; }
			if (this.btnNode)   { this.btnNode.active   = true;  }  // 按钮留着, 用户点击按钮 onButtonClick 才会打开面板
			else { console.error('[SZChat.onLoad] 找不到 Button 节点(直接子节点/子孙节点都没有), 聊天入口按钮可能不会正常显隐'); }
			// ========== 修复: 面板打开时默认应该显示"常用语"选项卡, 而不是"表情" ==========
			//   MsgScrollView = 常用语选项卡, EmotionScrollView = 表情选项卡.
			if (this.editBoxNode) { this.editBoxNode.getComponent(cc.EditBox).string = ''; }
			if (this.emoScrollNode) { this.emoScrollNode.active = false; }
			if (this.msgScrollNode) { this.msgScrollNode.active = true;  }
		} catch (e) {
			console.error('[SZChat.onLoad] hide default panel err', e);
		}
	},

	// ========== 修复配套: 聊天入口按钮节点在场景里实际叫 'MessageButton' (不是 'Button') ==========
	//   之前按 cc.find('Button', this.node) 精确匹配名字, 场景里改名后直接找不到, 点击就崩溃。
	//   这里优先按新名字 'MessageButton' 找, 找不到再兼容旧名字 'Button', 双重保险。
	_findButtonNode: function () {
		return this._findDeep('MessageButton') || this._findDeep('Button');
	},

	// ========== 通用工具: 递归查找子孙节点 ==========
	//   cc.find(name, root) 在 name 不带 '/' 时只匹配 root 的"直接子节点", 层级一旦变动就找不到。
	//   这里做一个兜底: 先按原来的直接子节点方式找, 找不到再 BFS 遍历所有子孙节点按 name 比对。
	_findDeep: function (name, root) {
		root = root || this.node;
		if (!root) { return null; }
		var direct = cc.find(name, root);
		if (direct) { return direct; }
		var queue = root.children ? root.children.slice() : [];
		while (queue.length > 0) {
			var n = queue.shift();
			if (n.name === name) { return n; }
			if (n.children && n.children.length > 0) {
				queue = queue.concat(n.children);
			}
		}
		return null;
	},

	// ========== 修复"第一次点击就提示聊天太频繁" ==========
	//   getCanSendChat() 里 chatRecord==null 的分支必然返回 true, 理论上真正的"第一次点击"
	//   不可能被冷却拦截。会出现这个现象, 基本可以断定是同一次点击触发了两次回调(最常见原因:
	//   Editor 里按钮的 Click Event 列表重复绑定了同一个方法两遍) —— 第一次调用正常发送并
	//   记录了 chatRecord, 几毫秒后的第二次调用马上就被冷却逻辑拦下, 弹出"聊天太频繁"。
	//   这里加一道短时间窗口内的防重复触发保险: 不管底层是不是真的双重绑定, 都先把"同一次点击"
	//   产生的多次回调去重, 只让第一次真正生效。
	_isDuplicateClick: function () {
		var now = Date.now();
		if (this._lastSendClickTime && now - this._lastSendClickTime < 300) {
			console.log('[SZChat] 检测到 300ms 内的重复点击回调(可能是 Editor 里 Click Event 重复绑定), 已忽略这一次');
			return true;
		}
		this._lastSendClickTime = now;
		return false;
	},

	onEmotionClick: function (param) {
		if (this._isDuplicateClick()) { return; }
		Global.AudioManager.playCommonSoundClickButton();
		var emoIdx = parseInt(param);
		// 修复: getCanSendChat() 有副作用(会更新 chatRecord), 一次点击只能调用一次并复用结果,
		// 否则第二次调用会因为"距刚才设置的 chatRecord 只过了 0ms"而被误判为冷却中。
		var canSend = this.getCanSendChat();
		console.log('[SZChat] onEmotionClick 触发, param=' + param + ' → emoIdx=' + emoIdx + ' canSend=' + canSend);
		if (canSend) {
			// 修复: 表情索引 0 会被服务端当成空值(falsy)清成 "", 导致收到推送后 msg 为空、表情不显示。
			//   发送时统一 +1 (协议里表情编号 1~24), 接收端 SGHead.gameChat 里必须 -1 还原成资源索引 0~23。
			var notify = SGProto.gameChatNotify(1, String(emoIdx + 1), null); // 服务端只接受字符串 msg, 数字会被清成 ""
			console.log('[SZChat][CHAT-SEND] 发送表情聊天 Notify type=' + notify.type + ' data=' + JSON.stringify(notify.data));
			Global.NetworkManager.notify(GameMessageRouter, notify);
		}
		else {
			Global.DialogManager.addTipDialog(`聊天太频繁，请${Global.Constant.chatCool}秒后再发！`);
		}
		this.onCloseClick();
	},

	onTextClick: function (event, param) {
		if (this._isDuplicateClick()) { return; }
		Global.AudioManager.playCommonSoundClickButton();
		let text = [ '',
			'快点啊，等到花儿都谢了！',
			'不要吵了，不要吵了。专心玩游戏吧！',
			'怎么又断线了，网络怎么这么差啊！',
			'不要走，决战到天亮！',
			'底牌亮出来绝对吓死你！',
			'风水轮流转，底裤都输光！',
			'看我通杀全场，这些钱都是我的！',
			'不好意思啊，我要离开一会！',
		][parseInt(param)];
		var canSend = this.getCanSendChat();
		console.log('[SZChat] onTextClick 触发, param=' + param + ' → text=' + text + ' canSend=' + canSend);
		if (canSend) {
			var notify = SGProto.gameChatNotify(2, text, null);
			console.log('[SZChat][CHAT-SEND] 发送快捷文字聊天 Notify type=' + notify.type + ' data=' + JSON.stringify(notify.data));
			Global.NetworkManager.notify(GameMessageRouter, notify);
		}
		else {
			Global.DialogManager.addTipDialog(`聊天太频繁，请${Global.Constant.chatCool}秒后再发！`);
		}
		this.onCloseClick();
	},

	onButtonClick: function (event, param) {
		Global.AudioManager.playCommonSoundClickButton();
		// this.textPanle.active = true
		// this.textContent.active = true
		var bg    = this.bgNode    || this._findDeep('bg');
		var panel = this.panelNode || this._findDeep('Panel');
		var btn   = this.btnNode   || this._findButtonNode();
		if (!bg || !panel || !btn) {
			console.error('[SZChat.onButtonClick] 缺少必要节点, bg=' + !!bg + ' panel=' + !!panel + ' btn=' + !!btn);
			return;
		}
		bg.active    = true;
		panel.active = true;
		btn.active   = false;
	},

	onChatClick: function (event, param) {
		if (this._isDuplicateClick()) { return; }
		Global.AudioManager.playCommonSoundClickButton();
		let edit = this.editBoxNode || this._findDeep('EditBox', this.panelNode) || cc.find('Panel/EditBox', this.node);
		if (!edit) {
			console.error('[SZChat.onChatClick] 找不到 EditBox 节点');
			return;
		}
		let text = edit.getComponent(cc.EditBox).string;
		var canSend = this.getCanSendChat();
		console.log('[SZChat] onChatClick 触发, 原始 text=' + JSON.stringify(text) + ' canSend=' + canSend);
		if (text.length > 0) {
			if (canSend) {
				var notify = SGProto.gameChatNotify(2, text, null);
				console.log('[SZChat][CHAT-SEND] 发送自定义文字聊天 Notify type=' + notify.type + ' data=' + JSON.stringify(notify.data));
				Global.NetworkManager.notify(GameMessageRouter, notify);
			}
			else {
				Global.DialogManager.addTipDialog(`聊天太频繁，请${Global.Constant.chatCool}秒后再发！`);
			}
			this.onCloseClick();
		} else {
			console.log('[SZChat] onChatClick text 为空, 不发送');
		}
	},

	onCloseClick: function (event, param) {
		if (event) {
			Global.AudioManager.playCommonSoundClickButton();
		}
		var bg    = this.bgNode    || this._findDeep('bg');
		var panel = this.panelNode || this._findDeep('Panel');
		var btn   = this.btnNode   || this._findButtonNode();
		if (bg)    { bg.active    = false; } else { console.error('[SZChat.onCloseClick] 找不到 bg 节点'); }
		if (panel) { panel.active = false; } else { console.error('[SZChat.onCloseClick] 找不到 Panel 节点'); }
		if (btn)   { btn.active   = true;  } else { console.error('[SZChat.onCloseClick] 找不到 Button 节点'); }
		let edit = this.editBoxNode || this._findDeep('EditBox', this.panelNode) || cc.find('Panel/EditBox', this.node);
		if (edit) { edit.getComponent(cc.EditBox).string = ''; }
	},

	onToggleClick: function (event, param) {
		var emoScroll = this.emoScrollNode || this._findDeep('EmotionScrollView', this.panelNode) || cc.find('Panel/EmotionScrollView', this.node);
		var msgScroll = this.msgScrollNode || this._findDeep('MsgScrollView', this.panelNode) || cc.find('Panel/MsgScrollView', this.node);
		if (!emoScroll || !msgScroll) {
			console.error('[SZChat.onToggleClick] 缺少必要节点, emoScroll=' + !!emoScroll + ' msgScroll=' + !!msgScroll);
			return;
		}
		if (param == 'emotion') {
			emoScroll.active = true;
			msgScroll.active = false;
		}
		else if (param == 'msg') {
			emoScroll.active = false;
			msgScroll.active = true;
		}
	},

	getCanSendChat: function () {
		if (this.chatRecord == null) {
			this.chatRecord = Date.now();
			console.log(Date.now(), this.chatRecord, "1");
			return true;
		}
		else if (Date.now()-this.chatRecord >= Global.Constant.chatCool*1000) {
			console.log(Date.now(), this.chatRecord, "2");
			this.chatRecord = Date.now();
			return true;
		}
		return false;
	},
});
