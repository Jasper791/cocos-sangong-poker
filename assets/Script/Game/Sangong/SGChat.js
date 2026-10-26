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
	},

	onLoad: function () {
		this.emotionLayout = cc.find('Panel/EmotionScrollView/view/content', this.node);
		let emotionNode = cc.find('emotion', this.node);

		// ========== 修复: 表情弹窗没有完整展示 (24个表情堆在同一个位置(0,0)只看到1个) ==========
		// 根因: emotionLayout(content) 没挂 cc.Layout, 24 次 instantiate 后所有表情都默认落在 position(0,0), 互相覆盖
		// 修复: 确保 content 挂 cc.Layout, type=GRID, 6列4行=24个, 自动 resize 高度 让 ScrollView 能滚动
		if (this.emotionLayout) {
			try {
				let layout = this.emotionLayout.getComponent(cc.Layout);
				if (!layout) {
					layout = this.emotionLayout.addComponent(cc.Layout);
				}
				layout.type = cc.Layout.Type.GRID;
				layout.resizeMode = cc.Layout.ResizeMode.CONTAINER;
				// 6 列 4 行 = 24 个表情; cell size 默认 80x80; 从左到右从上到下
				layout.startAxis = cc.Layout.AxisDirection.HORIZONTAL;
				layout.cellSize = cc.size(80, 80);
				layout.spacingX = 14;
				layout.spacingY = 12;
				layout.paddingLeft = 10;
				layout.paddingRight = 10;
				layout.paddingTop = 10;
				layout.paddingBottom = 10;
				// 父 ScrollView 通常固定宽度, content 只在纵方向 resize. 先设 ScrollView.view 的 width 为参考,
				// 这里让 content width=父 view width, 让 GRID 按宽度自动换行到 6 列
				try {
					let view = cc.find('Panel/EmotionScrollView/view', this.node);
					if (view) {
						this.emotionLayout.width = view.width;
						// 估算期望列数: 6 列, cell(80) + spacing(14) + padding(20) = 6*80+5*14+20=480+70+20=570
						// 若 view 宽度和期望差异大, 则调整 cellSize 适配 (按宽度优先策略)
						let expectPad = layout.paddingLeft + layout.paddingRight;
						let cols = 6;
						let availW = Math.max(200, view.width - expectPad);
						let cellW = Math.floor((availW - layout.spacingX * (cols - 1)) / cols);
						if (cellW > 20 && cellW !== layout.cellSize.width) {
							layout.cellSize = cc.size(cellW, cellW); /* 正方形表情占位 */
						}
					}
				} catch(e) {}
				// 强制刷新一次 layout, 保证后续加入的表情节点立即按网格排列
				layout.updateLayout();
				this._emotionGridLayout = layout;
			} catch(e) {
				console.warn('[SGChat] layout setup err:', e && e.message ? e.message : e);
			}
		}

		// MsgScrollView: 快捷语列表也要纵向排列, 同样补 Layout 防堆在一起
		try {
			let msgContent = cc.find('Panel/MsgScrollView/view/content', this.node);
			if (msgContent) {
				let ml = msgContent.getComponent(cc.Layout);
				if (!ml) { ml = msgContent.addComponent(cc.Layout); }
				ml.type = cc.Layout.Type.VERTICAL;
				ml.resizeMode = cc.Layout.ResizeMode.CONTAINER;
				ml.spacingY = 4;
				ml.paddingTop = 8;
				ml.paddingBottom = 8;
				ml.paddingLeft = 8;
				ml.paddingRight = 8;
				ml.updateLayout();
			}
		} catch(e) {}

		if (!emotionNode) {
			// 模板节点缺失的兜底: 现场创建一个, 保证后续表情循环能正常工作
			console.warn('[SGChat] emotion template missing, create fallback template');
			emotionNode = new cc.Node('emotion');
			emotionNode.addComponent(cc.Sprite);
			emotionNode.setContentSize(80, 80);
			emotionNode.parent = this.node;
			emotionNode.active = false;
		}
		for (let i = 0; i <= 23; ++i) {
			let node = cc.instantiate(emotionNode);
			node.active = true;
			try {
				node.setContentSize(80, 80);
			} catch(_) {}
			// 每个表情热区加 BlockInputEvents, 避免点表情时滚动 ScrollView 误触吞掉点击
			try {
				if (!node.getComponent(cc.BlockInputEvents)) { node.addComponent(cc.BlockInputEvents); }
			} catch(_) {}
			// 表情静态缩略图加载 + 缺失兜底 (灰色格子 + "表情N" 文字)
			let sprite = node.getComponent(cc.Sprite);
			if (!sprite) { sprite = node.addComponent(cc.Sprite); }
			Global.CCHelper.updateSpriteFrame(`Chat/Emotion/${i}/${i}_se`, sprite, (err) => {
				try {
					if (err || (!node.isValid ? false : (!sprite.spriteFrame))) {
						// 静态缩略图缺失兜底: 画一个浅色占位 + label 显示表情编号, 让用户能知道对应位置仍可点击
						try {
							if (node.isValid) {
								let place = node.getComponent(cc.Sprite);
								if (place && !place.spriteFrame) {
									// 用一张通用公共图优先兜底
									Global.CCHelper.updateSpriteFrame('Game/Common/default_avatar', place, (e2) => {
										if (e2 && node.isValid && !place.spriteFrame) {
											// 没有公共图时给 node 一个纯色底: 用 Graphics 画灰底
											try {
												let gfx = node.getComponent(cc.Graphics) || node.addComponent(cc.Graphics);
												gfx.clear();
												gfx.fillColor = cc.color(230, 230, 230, 220);
												gfx.rect(-40, -40, 80, 80);
												gfx.fill();
											} catch(_) {}
										}
									});
								}
								// 加文字 "E0"~"E23" 做标识
								let tagNode = new cc.Node('_tag');
								tagNode.parent = node;
								let lb = tagNode.addComponent(cc.Label);
								lb.string = 'E' + i;
								lb.fontSize = 18;
								lb.lineHeight = 20;
								lb.fontFamily = 'Arial';
								lb.overflow = cc.Label.Overflow.CLAMP;
								if (typeof lb._isSystemFontUsed === 'boolean') { lb._isSystemFontUsed = true; }
								if (lb.useSystemFont !== undefined) { lb.useSystemFont = true; }
								lb.font = null;
								lb.file = null;
							}
						} catch(_) {}
					}
				} catch(_) {}
			});
			node.on(cc.Node.EventType.TOUCH_END, this.onEmotionClick.bind(this, i), this);
			node.parent = this.emotionLayout;
		}
		// 循环加完后, 再刷新一次布局, 防止第一帧还没按网格排
		if (this._emotionGridLayout) {
			try { this._emotionGridLayout.updateLayout(); } catch(_) {}
		}
	},

	onEmotionClick: function (param) {
        Global.AudioManager.playCommonSoundClickButton();
		var emoIdx = parseInt(param);
		// 修复: getCanSendChat() 有副作用(会更新 chatRecord), 一次点击只能调用一次并复用结果,
		// 否则第二次调用会因为"距刚才设置的 chatRecord 只过了 0ms"而被误判为冷却中。
		var canSend = this.getCanSendChat();
		console.log('[SZChat] onEmotionClick 触发, param=' + param + ' → emoIdx=' + emoIdx + ' canSend=' + canSend);
		if (canSend) {
			var notify = SZProto.gameChatNotify(1, emoIdx, null);
			console.log('[SZChat][CHAT-SEND] 发送表情聊天 Notify type=' + notify.type + ' data=' + JSON.stringify(notify.data));
			Global.NetworkManager.notify(GameMessageRouter, notify);
		}
		else {
			Global.DialogManager.addTipDialog(`聊天太频繁，请${Global.Constant.chatCool}秒后再发！`);
		}
		this.onCloseClick();
	},

	onTextClick: function (event, param) {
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
		if (this.getCanSendChat()) {
			Global.NetworkManager.notify(GameMessageRouter, SGProto.gameChatNotify(2, text, null));
		}
		else {
			Global.DialogManager.addTipDialog(`聊天太频繁，请${Global.Constant.chatCool}秒后再发！`);
		}
		this.onCloseClick();
	},

	onButtonClick: function (event, param) {
        Global.AudioManager.playCommonSoundClickButton();
		cc.find('bg', this.node).active = true;
		cc.find('Panel', this.node).active = true;
		cc.find('Button', this.node).active = false;
	},

	onChatClick: function (event, param) {
        Global.AudioManager.playCommonSoundClickButton();
		let edit = cc.find('Panel/EditBox', this.node);
		let text = edit.getComponent(cc.EditBox).string;
		if (text.length > 0) {
			if (this.getCanSendChat()) {
				Global.NetworkManager.notify(GameMessageRouter, SGProto.gameChatNotify(2, text, null));
			}
			else {
				Global.DialogManager.addTipDialog(`聊天太频繁，请${Global.Constant.chatCool}秒后再发！`);
			}
			this.onCloseClick();
		}
	},

	onCloseClick: function (event, param) {
		if (event) {
			Global.AudioManager.playCommonSoundClickButton();
		}
		cc.find('bg', this.node).active = false;
		cc.find('Panel', this.node).active = false;
		cc.find('Button', this.node).active = true;
		let edit = cc.find('Panel/EditBox', this.node);
		edit.getComponent(cc.EditBox).string = '';
	},

	onToggleClick: function (event, param) {
		if (param == 'emotion') {
			cc.find('Panel/EmotionScrollView', this.node).active = true;
			cc.find('Panel/MsgScrollView', this.node).active = false;
		}
		else if (param == 'msg') {
			cc.find('Panel/EmotionScrollView', this.node).active = false;
			cc.find('Panel/MsgScrollView', this.node).active = true;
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

