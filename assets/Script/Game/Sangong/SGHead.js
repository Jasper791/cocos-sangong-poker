var SGModel           = require('./SGModel');
var SGProto           = require('./SGProto');
var SGLogic           = require('./SGLogic');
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
		console.log('[SGHead] onLoad v3 node=' + this.node.name);
		/* 消息监听最先注册: 即使后续节点绑定异常也不中断消息处理 */
		Global.MessageCallback.addListener('RoomMessagePush', this);
		Global.MessageCallback.addListener('GameMessagePush', this);
		Global.MessageCallback.addListener('ReConnectSuccess', this);
		try {
			this.seatNames = ['北京', '上海', '广州', '天津', '重庆', '香港', '南京', '澳门', '海口', '深圳'];
			this.msgbg = cc.find('msgbg', this.node);
			/* 头像图节点: prefab 实际结构为 headedg(兼容旧结构 head) */
			let headNode = cc.find('head', this.node) || cc.find('headedg', this.node);
			this.headNode = headNode;
			this.headSprite = headNode ? headNode.getComponent(cc.Sprite) : null;
			let n1 = cc.find('name', this.node);
			this.nameLabel = n1 ? n1.getComponent(cc.Label) : null;
			let n2 = cc.find('id', this.node);
			this.idLabel = n2 ? n2.getComponent(cc.Label) : null;
			let n3 = cc.find('robstate', this.node);
			this.robSprite = n3 ? n3.getComponent(cc.Sprite) : null;
			this.scoreNode = cc.find('scorebg', this.node);
			this.scoreNodePos = this.scoreNode ? this.scoreNode.getPosition() : null;
			let n4 = this.scoreNode ? cc.find('gold', this.scoreNode) : null;
			this.scoreLabel = n4 ? n4.getComponent(cc.Label) : null;
			this.goldNode = this.scoreNode ? cc.find('icon', this.scoreNode) : null;
			this.bankerNode = cc.find('banker', this.node);
			this.readyNode = cc.find('ready', this.node);
			this.readyNodePos = this.readyNode ? this.readyNode.getPosition() : null;
			this.fangzhuNode = cc.find('fangzhu', this.node);
			this.light = this.node.getChildByName('light');
			this.winScoreNode = this.node.getChildByName('winscore');
			this.loseScoreNode = this.node.getChildByName('losescore');
		} catch (e) {
			console.error('[SGHead] 节点绑定异常, 降级处理:', e && e.message, this.node.name);
		}
		this.node.active = false;
	},

	setIndex: function (index) {
		this.index = index;
		/* 防御: 节点绑定未完成(onLoad 异常降级)时不做位置适配 */
		if (!this.readyNode || !this.readyNodePos) { return; }
		if (this.index == 0 && cc.visibleRect.width/cc.visibleRect.height > 1.8) {
			console.log("index", index);
			this.readyNode.x = cc.visibleRect.width/2-1920/2+this.readyNodePos.x;
			this.scoreNode.x = cc.visibleRect.width/2-1920/2+this.scoreNodePos.x;
		}
	},

	showSeat: function () {
		let names = ['msgbg', 'head', 'headedg', 'fangzhu', 'name', 'id', 'robstate', 'scorebg', 'banker', 'winscore', 'losescore', 'light', 'text', 'ready', 'offline'];
		for (let name of names) {
			let node = this.node.getChildByName(name);
			if (node) {
				node.active = false;
			}
		}
		this.refrushName();
	},

	hideSeat: function () {
		if (this.seatNode) {
			this.seatNode.active = false;
		}
		let names = ['msgbg', 'head', 'headedg', 'name', 'id', 'robstate', 'scorebg', 'banker', 'winscore', 'losescore', 'ready'];
		for (let name of names) {
			let node = this.node.getChildByName(name);
			if (node) {
				node.active = true;
			}
		}
	},

	/**
	 * 昵称本地截断工具: 超过 maxLen 个 Unicode 字符(中文每个算1, 英数字每个算1)时,
	 * 取前 maxLen-1 个字符 + "..."，避免预制体 name Label 宽度不够时被 clip 裁成"半个字"。
	 * 同时兜底 emoji/Unicode 代理对，防止拆成乱码 (Cocos JS string 是 UTF-16 代理对)。
	 */
	_truncateNickname: function (name, maxLen) {
		if (name == null) { return ''; }
		let raw = String(name);
		maxLen = Number(maxLen) > 0 ? Number(maxLen) : 6;
		try {
			// Array.from 能正确拆 UTF-16 代理对 (emoji 等), 避免半个 emoji
			let chars = Array.from(raw);
			if (chars.length <= maxLen) { return raw; }
			return chars.slice(0, maxLen - 1).join('') + '...';
		} catch (e) {
			// 退化方案: substr (可能拆 emoji, 但至少不抛错)
			try {
				if (raw.length <= maxLen) { return raw; }
				return raw.substr(0, maxLen - 1) + '...';
			} catch (_) { return raw; }
		}
	},

	refrushName: function () {
		if (!this.seatNode) {
			let node = new cc.Node();
			node.setPosition(this.msgbg.getPosition()); 
			node.parent = this.node;  

			let bgNode = new cc.Node();
			bgNode.parent = node;
			cc.loader.loadRes('Game/Common/citybg', cc.SpriteFrame, (err, spriteFrame) => {
				if (!err) {
					bgNode.addComponent(cc.Sprite).spriteFrame = spriteFrame;
				}
				if (this.msgbg.width > this.msgbg.height) {
					bgNode.angle = 90; /* rotation 已在 v2.1.0 弃用, 改用 angle */
					bgNode.width = this.msgbg.height;
					bgNode.height = this.msgbg.width;
				}
				else {
					bgNode.height = this.msgbg.height;
					bgNode.width = this.msgbg.width;
				}
			});
			let labelNode = new cc.Node();
			labelNode.color = new cc.Color(255, 255, 255);
			labelNode.name = 'Label'; 
			labelNode.parent = node;
			labelNode.y = 10;
			let label = labelNode.addComponent(cc.Label);
			label.fontSize = 25;
			label.string = this.seatNames[this.getChairID()];     

			bgNode.on(cc.Node.EventType.TOUCH_END, this.onSeatClick.bind(this), this); 
			this.seatNode = node;

			let arrow = new cc.Node();
			arrow.parent = node;
			arrow.y = -15;
			cc.loader.loadRes('Game/Common/jiantou', cc.SpriteFrame, (err, spriteFrame) => {
				if (!err) { arrow.addComponent(cc.Sprite).spriteFrame = spriteFrame; }
			});
			arrow.setScale(0.8);
		}
		else {
			this.seatNode.active = true;
			cc.find('Label', this.seatNode).getComponent(cc.Label).string = this.seatNames[this.getChairID()];  
		}
	},

	onSeatClick: function () {
		if (SGModel.isUnionCreate()) {
			let user = SGModel.getUserByChairID(SGModel.getMyChairID());
			if (user.userInfo.score < SGModel.getGameRule().scoreLowLimit) {
				Global.DialogManager.addTipDialog('金币不足，不能入座');
				return;
			}
		}
		Global.NetworkManager.notify(RoomMessageRouter, RoomProto.getUserChangeSeatNotify(SGModel.getMyChairID(), this.getChairID()));
	},

	getChairID: function (chairID) {
		let myChair = SGModel.getMyChairID();
		if (myChair == null || myChair >= SGModel.getChairCount()) {
			return this.index;
		}
		else {
			return (myChair + this.index) % SGModel.getChairCount();
		}
	},

	gameInit () {
		if (typeof(this.index) != 'number') { return; } /* 未使用，等待销毁 */
		/* 防御: onLoad 绑定异常降级的头像实例不再执行刷新(避免二级 null 崩溃) */
		if (!this.robSprite || !this.readyNode || !this.scoreNode || !this.nameLabel) { return; }
		this.node.active = true;
		let user = SGModel.getUserByChairID(this.getChairID());
		if (!user) {
			/* 空座位: 已入座玩家(房主等)直接隐藏, 不显示北京/上海等占位城市牌; 仅旁观者显示可入座占位牌 */
			let myChair = SGModel.getMyChairID();
			let isSpectator = (myChair == null || myChair >= SGModel.getChairCount());
			if (isSpectator && SGModel.getGameRule().canEnter) {
				this.showSeat();
			}
			else {
				this.hideSeat();
				this.node.active = false;
			}
			return;
		}
		else {
			this.hideSeat();
		}

		// ========== 修复1: 用户昵称完整展示 ==========
		// 旧代码 this.nameLabel.string = user.userInfo.nickname 存在 3 个问题:
		//  1) 长昵称(7字以上)直接超出 Label 节点 clip, 用户看只剩一半字 (没加省略号)
		//  2) 7+位纯数字(手机号)未按项目约定 convertNickname 脱敏中间打星号, 直接展示完整手机号
		//  3) Label overflow 默认为 NONE + 自定义字体可能引用断链, 导致截断或渲染异常/空白
		// 修复流程: 先 convertNickname(脱敏) → 再 _truncateNickname(超 6 字省略) → 强制 Label overflow=CLAMP + _isSystemFontUsed 系统字体 Arial
		try {
			let rawName = (user && user.userInfo && user.userInfo.nickname != null) ? String(user.userInfo.nickname) : '';
			try {
				if (Global && Global.UserModel && typeof Global.UserModel.convertNickname === 'function') {
					rawName = Global.UserModel.convertNickname(rawName);
				}
			} catch(e) {}
			this.nameLabel.string = this._truncateNickname(rawName, 6);
			try {
				this.nameLabel.overflow = cc.Label.Overflow.CLAMP;
				this.nameLabel.lineHeight = this.nameLabel.fontSize > 18 ? this.nameLabel.fontSize : 22;
				// 项目记忆: 所有 cc.Label 必须使用系统默认 Arial, 禁止自定义字体文件 uuid, 避免断链 404
				try {
					if (typeof this.nameLabel._isSystemFontUsed === 'boolean') {
						this.nameLabel._isSystemFontUsed = true;
					}
					if (this.nameLabel.useSystemFont !== undefined) {
						this.nameLabel.useSystemFont = true;
					}
					this.nameLabel.fontFamily = 'Arial, "Microsoft YaHei", sans-serif';
					this.nameLabel.font = null;
					this.nameLabel.file = null;
				} catch(_) {}
			} catch(e) {
				console.warn('[SGHead] nameLabel config err:', e && e.message ? e.message : e);
			}
		} catch(e) {
			console.warn('[SGHead] nickname apply err:', e && e.message ? e.message : e);
			try { this.nameLabel.string = (user && user.userInfo && user.userInfo.nickname) ? String(user.userInfo.nickname) : ''; } catch(_) {}
		}

		/* this.idLabel.string = Math.floor(user.userInfo.score); */
		this.idLabel.string = SGModel.getCurScore(this.getChairID());
		// idLabel 同样强制系统字体 + clamp 避免数字显示截断(超长金币数)
		try {
			if (this.idLabel) {
				this.idLabel.overflow = cc.Label.Overflow.CLAMP;
				try {
					if (typeof this.idLabel._isSystemFontUsed === 'boolean') { this.idLabel._isSystemFontUsed = true; }
					if (this.idLabel.useSystemFont !== undefined) { this.idLabel.useSystemFont = true; }
					this.idLabel.fontFamily = 'Arial';
					this.idLabel.font = null;
					this.idLabel.file = null;
				} catch(_) {}
			}
		} catch(e) {}
		let is_creator = (SGModel.getRoomCreatorChairID() == this.getChairID());
		this.fangzhuNode.active = is_creator;
		if (this.headSprite) {
			Global.CCHelper.updateSpriteFrame(user.userInfo.avatar, this.headSprite);
		}

		if (SGModel.getGameStatus() == SGProto.gameStatus.NONE) {
			this.scoreNode.active = false;
			this.bankerNode.active = false;
			this.readyNode.active = (user.userStatus&RoomProto.userStatusEnum.READY);
		}
		else if (SGModel.getGameStatus() == SGProto.gameStatus.ROB_BANK) {
			this.scoreNode.active = false;
			this.bankerNode.active = false;
			this.readyNode.active = false;
		}
		else if (SGModel.getGameStatus() >= SGProto.gameStatus.POUR_SCORE) {
			this.setPourScore(SGModel.getPourScoreByChairID(this.getChairID()));
			this.bankerNode.active = (this.getChairID() == SGModel.getBankerChairID());
			this.readyNode.active = false;
		}
		this.setRobScale();
		this.showResultScore();
		try {
			let offNodeInit = cc.find('offline', this.node);
			if (offNodeInit) { offNodeInit.active = (user.userStatus&RoomProto.userStatusEnum.OFFLINE) > 0; }
		} catch(_) {}
	},

	/*
	 * 设置抢庄倍数
	 */
	setRobScale: function () {
		let scale = SGModel.getRobScaleByChairID(this.getChairID());
		this.robSprite.node.active = false;
		if (scale == null) {
			return;
		}
		scale = Number(scale);
		/* 防御: 三公抢庄倍数仅 0(不抢)~4, 非法值不加载图片(避免拼出 xxx/undefined 的加载报错) */
		// 目前抢庄背倍数仅限 0-3
		// if (Number.isNaN(scale) || scale < 0 || scale > 4) {
		// 	return;
		// }
		if (Number.isNaN(scale) || scale < 0 || scale > 3) {
			return;
		}
		if (SGModel.getGameStatus() == SGProto.gameStatus.ROB_BANK && SGModel.getBankerChairID() == null) {
			let array = ['buqiang', 'qiang1', 'qiang2', 'qiang3', 'qiang4'];
			let url = 'Game/Sangong/'+array[scale];
			Global.CCHelper.updateSpriteFrame(url, this.robSprite); 
			this.robSprite.node.active = true;
		}
		else {
			/* 庄家倍数图: robScale>=1 才显示(scale=0 全员不抢随机定庄时无倍数可显, 避免 '' 拼出 Game/Sangong/ 空路径) */
			if (SGModel.getBankerChairID() == this.getChairID() && (SGModel.getGameType() != SGProto.gameType.PAIDAZHUANG) && scale >= 1) {
				let url = 'Game/Sangong/' + ['', '1bei', '2bei', '3bei', '4bei'][scale];
				Global.CCHelper.updateSpriteFrame(url, this.robSprite);
				this.robSprite.node.active = true;
			}
		}
	},

	/*
	 * 设置下分
	 */
	setPourScore: function (score, animal) {
		/* 庄家不下注, 不显示下注分 */
		if (SGModel.getBankerChairID() == this.getChairID()) {
			this.scoreNode.active = false;
			return;
		}
		if (score == 0 || score == null) {
			this.scoreNode.active = false;
		}
		else {
			this.scoreLabel.string = score;
			this.scoreNode.active = true;
			if (animal) {
				let icon = cc.find('scorebg/icon', this.node);
				let icon_pos = icon.getPosition();
				let scorebg_pos = cc.find('scorebg', this.node).getPosition();
				let end_pos = cc.v2(scorebg_pos.x+icon_pos.x, scorebg_pos.y+icon_pos.y);
				Global.AudioManager.playSound('Game/Sangong/SGAudio/fly_gold');
				for (let i = 0; i < 10; ++i) {
					let node = cc.instantiate(icon);
					node.setPosition(0, 0);
					node.parent = this.node;
					node.runAction(cc.sequence(
						cc.delayTime(0.08*i),
						cc.moveTo(0.3, end_pos),
						cc.removeSelf()
					));
				}
			}
		}
	},

	messageCallbackHandler: function(router, msg) {
		if (!SGModel.getGameInited()) { return; }
		if (router === 'RoomMessagePush') {
			if(msg.type === RoomProto.GET_ROOM_SCENE_INFO_PUSH) {
				this.gameInit();
			}
			else if(msg.type === RoomProto.USER_READY_PUSH) {
				if (msg.data.chairID == SGModel.getMyChairID() && SGModel.getCurBureau() == 0) {
					this.gameInit();
				}
				if (this.node.active && msg.data.chairID == this.getChairID()) {
					this.readyNode.active = true;
					this.robSprite.node.active = false;
					this.scoreNode.active = false;
				}
				if (this.node.active && msg.data.chairID == SGModel.getMyChairID()) {
					let user = SGModel.getUserByChairID(this.getChairID());
					if (user) {
						this.robSprite.node.active = false;
						this.scoreNode.active = false;
						this.readyNode.active = (user.userStatus&RoomProto.userStatusEnum.READY);
						this.bankerNode.active = (SGModel.getBankerChairID() == this.getChairID());
						this.winScoreNode.active = false;
						this.loseScoreNode.active = false;
					}
				}
			}
			else if(msg.type === RoomProto.USER_LEAVE_ROOM_RESPONSE) {
				/* if(msg.data.chairID == this.getChairID()) {
					this.node.active = false;
				} */
			}
			else if(msg.type === RoomProto.OTHER_USER_ENTRY_ROOM_PUSH) {
				if (msg.data.roomUserInfo.chairID == this.getChairID()) {
					this.gameInit();
				}
			}
			else if(msg.type === RoomProto.USER_LEAVE_ROOM_PUSH) {
				if (msg.data.roomUserInfo.chairID == this.getChairID()) {
					this.node.active = false;
				}
			}
			else if(msg.type === RoomProto.USER_CHANGE_SEAT_PUSH) {
				if (SGModel.getCurBureau() == 0) {
					this.gameInit();
				}
				else {
					if (SGModel.getMyUid() != msg.data.uid) {
						if (this.getChairID() == msg.data.fromChairID || this.getChairID() == msg.data.toChairID) {
							this.gameInit();
						}
					}
					else {
						this.gameInit();
					}
				}
			}
			else if(msg.type === RoomProto.ROOM_USER_INFO_CHANGE_PUSH) {
				let user = SGModel.getUserByChairID(this.getChairID());
				if (this.node.active && user) {
					/* this.idLabel.string = Math.floor(user.userInfo.score); */
					this.idLabel.string = Math.floor(SGModel.getCurScore(this.getChairID()));
				}
			}
			else if(msg.type === RoomProto.USER_OFF_LINE_PUSH) {
				if (msg.data.chairID == this.getChairID()) {
					let offNode = cc.find('offline', this.node);
					if (offNode) { offNode.active = true; }
				}
			}
			else if(msg.type === RoomProto.USER_RECONNECT_PUSH) {
				// ========== 修复: 服务端重连广播 412(room.go UserReconnectPushData) 无人处理,
				// offline 图标永远亮着. 收到重连推送 → 熄灭对应玩家头像的离线图标.
				if (msg.data.chairID == this.getChairID()) {
					let offNodeR = cc.find('offline', this.node);
					if (offNodeR) { offNodeR.active = false; }
				}
			}
		}
		else if(router === 'GameMessagePush') {
			if(msg.type === SGProto.GAME_ROB_BANK_PUSH) {
				if (msg.data.chairID == this.getChairID()) {
					this.setRobScale(msg.data.robScale);
				}
			}
			else if(msg.type === SGProto.GAME_BANKER_PUSH) {
				this.setBanker(msg.data.robChairIDs, true);
			}
			else if(msg.type === SGProto.GAME_POUR_SCORE_PUSH) {
				if (msg.data.chairID == this.getChairID()) {
					this.setPourScore(msg.data.score, true);
					this.idLabel.string = SGModel.getCurScore(this.getChairID());
				}
			}
			else if(msg.type === SGProto.GAME_STATUS_PUSH) {
				if (msg.data.gameStatus == SGProto.gameStatus.SEND_CARDS) {
					let user = SGModel.getUserByChairID(this.getChairID());
					if (user) {
						this.robSprite.node.active = false;
						/* 下注分按座位公示, 发牌阶段继续显示; 下一局 USER_READY_PUSH 时统一清空 */
						this.readyNode.active = (user.userStatus&RoomProto.userStatusEnum.READY);
						this.bankerNode.active = (SGModel.getBankerChairID() == this.getChairID());
						this.winScoreNode.active = false;
						this.loseScoreNode.active = false;
					}
				}
				if (msg.data.gameStatus != SGProto.gameStatus.NONE) {
					this.readyNode.active = false;
				}
				else {
					this.idLabel.string = SGModel.getCurScore(this.getChairID());
				}
			}
			else if(msg.type === SGProto.GAME_RESULT_PUSH) {
				if (SGModel.getUserByChairID(this.getChairID())) {
					this.showResultScore(true);
					this.idLabel.string = SGModel.getCurScore(this.getChairID());
				}
			}
			else if(msg.type === SGProto.GAME_CHAT_PUSH) {
				this.gameChat(msg.data);
			}
		} 
	},

	setBanker: function (robChairIDs, animal) {
		let is_banker = (SGModel.getBankerChairID() == this.getChairID());
		if (is_banker && animal && SGModel.getGameType() == SGProto.gameType.QIANGZHUANG) {
			Global.AudioManager.playSound('Game/Sangong/SGAudio/rob_zhuang_ani');
		} 
		this.robSprite.node.active = false;
		if (robChairIDs && animal) {
			if (robChairIDs.indexOf(this.getChairID()) != -1) {
				this.light.active = true;
				this.light.runAction(cc.repeat(cc.sequence(cc.fadeOut(0.1), cc.fadeIn(0.1)), 5));
				if (is_banker) {
					this.bankerNodeMoveAnimal(2);
				}
				else {
					this.scheduleOnce(() => {
						this.light.active = false; 
						this.setRobScale();
					}, 2);
				}
			}
		}
		else if (SGModel.getGameType() == SGProto.gameType.PAIDAZHUANG && animal) {
			if (SGModel.getBankerChairID() == this.getChairID()) {
				this.bankerNodeMoveAnimal(0);
			}
		}
	},

	/*
	 * 庄家图标移动动画
	 */
	bankerNodeMoveAnimal: function (delay) {
		let bank_node = cc.find('BankerNode', this.node.parent);
		bank_node.setScale(1); 
		bank_node.setPosition(cc.v2(0, 0));
		let node_pos = this.node.getPosition();
		let banker_pos = this.bankerNode.getPosition();
		let end_pos = cc.v2(node_pos.x+banker_pos.x, node_pos.y+banker_pos.y);
		this.scheduleOnce(() => {
			bank_node.active = true;
			bank_node.runAction(cc.sequence(
				cc.moveTo(0.5, end_pos),
				cc.callFunc(() => {
					bank_node.active = false;
					this.light.active = false;
					this.bankerNode.active = true;
					this.setRobScale();
				})
			));
			bank_node.runAction(cc.scaleTo(0.5, 0.16));
		}, delay);
	},

	// 结算得分标签的最终位置: 头像正上方 (所有座位统一)
	_getResultScorePos: function (scoreNode) {
		let x = 0, y = 60; // 兜底值, 取不到头像时使用
		if (this.headNode) {
			let h = this.headNode;
			let top = h.getBoundingBox().yMax; // 头像顶边 (父节点坐标系)
			// 标签底边 = y - height*scaleY*anchorY, 让底边落在头像顶边上方 gap 处
			let below = scoreNode ? scoreNode.height * scoreNode.scaleY * scoreNode.anchorY : 12;
			y = top + below + 4; // 4px 间距, 想离头像更远就加大
			x = h.x; // 与头像水平居中对齐
		}
		return cc.v2(x, y);
	},

	showResultScore: function (animal) {
		this.winScoreNode.active = false;
		this.loseScoreNode.active = false;
		let result = SGModel.getResult();
		if (result) {
			let score = Math.floor(result[this.getChairID()]);
			if (score >= 0) {
				this.winScoreNode.active = true;
				this.winScoreNode.getComponent(cc.Label).string = '+' + score;
				let pos = this._getResultScorePos(this.winScoreNode);
				if (animal) {
					this.winScoreNode.setPosition(pos.x - 50, pos.y);
					this.winScoreNode.runAction(cc.moveTo(0.2, pos).easing(cc.easeIn(3.0)));
				} else {
					this.winScoreNode.setPosition(pos);
				}
			}
			else if(score < 0) {
				this.loseScoreNode.active = true;
				this.loseScoreNode.getComponent(cc.Label).string = ''+score; 
				let pos = this._getResultScorePos(this.loseScoreNode);
				if (animal) {
					this.loseScoreNode.setPosition(pos.x - 50, pos.y);
					this.loseScoreNode.runAction(cc.moveTo(0.2, pos).easing(cc.easeIn(3.0)));
				} else {
					this.loseScoreNode.setPosition(pos);
				}
			}
		}
		if (animal) {
			let bankerID = SGModel.getBankerChairID();
			if (bankerID == null) {
				bankerID = 0;
				for (let i = 1; i < result.length; ++i) {
					if (result[i] > result[bankerID]) {
						bankerID = i;
					}
				}
			}
			if (this.getChairID() != bankerID) {
				return;
			}

			let winScore = [];
			for (let i = 0; i < SGModel.getChairCount(); ++i) {
				winScore[i] = 0;
			}
			let mypour = SGModel.getRobScaleByChairID(bankerID);
			if (mypour == null) {
				mypour = SGModel.getPourScoreByChairID(bankerID);
			}
			let myCards = SGModel.getHandCardsByChairID(this.getChairID());
			for (let i = 0; i < SGModel.getChairCount(); ++i) {
				let cards = SGModel.getHandCardsByChairID(i); 
				if (!cards || i == this.getChairID()) {
					continue;
				}
				let scale = 0;
				/* 此处 this 为庄家: cards1IsBanker=true, 同级(同点同最大单张)时庄家胜 (文档 L75) */
				if (SGLogic.compareCards(myCards, cards, true) > 0) {
					scale = SGLogic.getScaleByCards(myCards, SGModel.getGameRule().scaleType);
					winScore[i] = scale * SGModel.getPourScoreByChairID(i) * mypour;
				}
				else {
					scale = SGLogic.getScaleByCards(cards, SGModel.getGameRule().scaleType);
					winScore[i] = -scale * SGModel.getPourScoreByChairID(i) * mypour;
				}
			}

			let has_lose = false;
			for (let i = 0; i < winScore.length; ++i) {
				if (winScore[i] < 0) {
					has_lose = true;
					this.goldMove(this.getChairID(), i);
				}
			}
			this.scheduleOnce(() => {
				for (let i = 0; i < winScore.length; ++i) {
					if (winScore[i] > 0) {
						this.goldMove(i, this.getChairID());
					}
				}
			}, (has_lose)? 1:0);
		}
	},

	/*
	 * 获取其他头像相对于自己头像的位置
	 * @param Number chairID 其他头像的chairID
	 */
	getHeadNodePosByChairID: function (chairID) {
		let mainLogic = this.node.parent.getComponent('SGMainDialog');
		let headNode = mainLogic.getHeadNodeByChairID(chairID);
		let myPos = this.node.getPosition();
		let otherPos = headNode.getPosition();
		return cc.v2(otherPos.x-myPos.x, otherPos.y-myPos.y);
	},

	/*
	 * 结算时金币移动
	 * @param Number startChairID 开始的头像chairID
	 * @param Number endChairID 结束的头像chairID
	 */
	goldMove: function (startChairID, endChairID) {
		let speed = 1500;
		let startPos = this.getHeadNodePosByChairID(startChairID);
		let endPos = this.getHeadNodePosByChairID(endChairID);
		let distance = Math.sqrt(Math.pow(startPos.x-endPos.x, 2)+Math.pow(startPos.y-endPos.y, 2));
		let dt = distance/speed;

		let callFunc = cc.callFunc(() => {
			Global.AudioManager.playSound('Game/Sangong/SGAudio/xiazhu');
		});
		for (let i = 0; i < 10; ++i) {
			let icon = cc.find('scorebg/icon', this.node);
			let gold = cc.instantiate(icon);
			gold.parent = this.node;
			gold.setPosition(startPos);
			gold.runAction(cc.sequence(
				cc.delayTime(0.08*i),
				cc.moveTo(dt, endPos),
				callFunc,
				cc.removeSelf()
			));
		}
	},

	/*
	 * 游戏聊天
	 */
	gameChat: function (data) {
		try {
			let node = cc.find('text', this.node);
			if (!node) { console.warn('[SGHead.gameChat] text node missing'); return; }
			let label = cc.find('Label', node);
			if (data.chairID == this.getChairID()) {
				let existEmotion = cc.find('emotion', node);
				if (existEmotion) { try { existEmotion.destroy(); } catch(_) {} }
				if (data.type == 1) {
					// ========== 修复2: 发送的表情没有正常展示 (资源缺失兜底 + 索引越界防御) ==========
					// 旧代码: getChatEmotionNode 依赖 Chat/Emotion/${idx}/${idx}.json (JsonAsset 动画描述),
					//   若 json 或 帧图 资源不存在 → 异步 err return, emotionNode 里 Sprite 永远为空 → 气泡不显示任何图
					// 修复:
					//   1) data.msg 先 parseInt 做数字范围校验(0~23), 非法直接 return + 弹警告
					//   2) 仍先调用 getChatEmotionNode, 但同步挂 300ms 兜底定时器:
					//      若到时 spriteFrame 仍空 → 降级加载 Chat/Emotion/${idx}/${idx}_se 静态缩略图(和SGChat面板同路径)
					//   3) 最后再 2.5s 强制气泡消失 (防 json 缺失时的 action 也没跑)
					console.log('[SGHead.gameChat] emotion data=' + JSON.stringify(data));
					/* 表情编号字段兼容: 服务端字段名可能不是 msg */
					let idxRaw = null;
					if (data != null) {
						let keys = ['msg', 'emotion', 'emotionID', 'emotionId', 'index', 'idx', 'id', 'content', 'emoji'];
						for (let k of keys) {
							if (data[k] != null && data[k] !== '') { idxRaw = data[k]; break; }
						}
					}
					let idxN = parseInt(String(idxRaw).replace(/\D/g, ''), 10) - 1; // 协议编号 1~24 → 资源索引 0~23
					if (isNaN(idxN) || idxN < 0 || idxN > 23) {
						console.warn('[SGHead.gameChat] invalid emotion index: raw=' + JSON.stringify(idxRaw) + ' data=' + JSON.stringify(data));
						return;
					}
					if (label) { label.active = false; }
					let emotionNode = null;
					try {
						emotionNode = Global.CCHelper.getChatEmotionNode(idxN, () => {
							try { node.active = false; } catch(_) {}
						});
					} catch(e) {
						console.warn('[SGHead.gameChat] getChatEmotionNode threw:', e && e.message ? e.message : e);
						emotionNode = null;
					}
					if (!emotionNode) {
						// getChatEmotionNode 抛异常的最差兜底: 自行 new 一个空 Sprite 走降级
						emotionNode = new cc.Node();
						emotionNode.name = 'emotion';
						emotionNode.addComponent(cc.Sprite);
					}
					emotionNode.parent = node;
					emotionNode.setPosition(-70, 0);
					emotionNode.scaleX = node.scaleX || 1;
					emotionNode.name = 'emotion';
					node.setContentSize(130, 110);
					node.active = true;

					// 静态兜底: 300ms 后检测 spriteFrame, 仍为空 → 用缩略图静态图 + 2s 消失
					this.scheduleOnce(() => {
						try {
							if (!emotionNode || !emotionNode.isValid) { return; }
							let sp = emotionNode.getComponent(cc.Sprite);
							if (sp && !sp.spriteFrame) {
								let fallbackUrl = `Chat/Emotion/${idxN}/${idxN}_se`;
								Global.CCHelper.updateSpriteFrame(fallbackUrl, sp, () => {
									// 加载完成后兜底: 无 json 动画 → 放大至合适尺寸, 并给气泡 2.5s 自动消失
									try {
										if (emotionNode && emotionNode.isValid) {
											emotionNode.setContentSize(100, 100);
										}
									} catch(_) {}
								});
								// 静态兜底即使缩略图也加载失败, 仍保证 2.5s 关闭气泡, 不残留
								try {
									node.stopAllActions();
									node.runAction(cc.sequence(
										cc.delayTime(2.5),
										cc.callFunc(() => { try { node.active = false; } catch(_) {} })
									));
								} catch(_) {}
							}
						} catch(e) {
							console.warn('[SGHead.gameChat] emotion fallback err:', e && e.message ? e.message : e);
						}
					}, 0.3);

					// 强制保底: 3.5s 后无论动画/兜底情况, 气泡都关掉, 防永久残留
					try {
						node.stopAllActions();
						node.runAction(cc.sequence(
							cc.delayTime(3.5),
							cc.callFunc(() => { try { node.active = false; } catch(_) {} })
						));
					} catch(_) {}
				}
				else if(data.type == 2) {
					let user = SGModel.getUserByChairID(this.getChairID());
					let textMsg = (data.msg != null) ? String(data.msg) : '';
					let shortcutList = ['快点啊，等到花儿都谢了！', '不要吵了，不要吵了。专心玩游戏吧！', '怎么又断线了，网络怎么这么差啊！', '不要走，决战到天亮！', '底牌亮出来绝对吓死你！', '风水轮流转，底裤都输光！', '看我通杀全场，这些钱都是我的！', '不好意思啊，我要离开一会！'];
					let index = shortcutList.indexOf(textMsg);
					try {
						if (index >= 0 && user && user.userInfo) {
							let sexPath = (user.userInfo.sex == 0) ? 'man/' : 'woman/';
							Global.AudioManager.playSound('Game/ChatAudio/' + sexPath + index);
						}
					} catch(e) { /* 音频资源缺失不影响文本显示 */ }
					if (label) {
						label.active = true;
						try {
							let lb = label.getComponent(cc.Label);
							if (lb) {
								lb.string = textMsg;
								try {
									lb.overflow = cc.Label.Overflow.RESIZE_HEIGHT;
									lb.lineHeight = lb.fontSize > 14 ? lb.fontSize : 20;
									if (typeof lb._isSystemFontUsed === 'boolean') { lb._isSystemFontUsed = true; }
									if (lb.useSystemFont !== undefined) { lb.useSystemFont = true; }
									lb.fontFamily = 'Arial, "Microsoft YaHei", sans-serif';
									lb.font = null;
									lb.file = null;
								} catch(_) {}
							}
						} catch(_) {}
					}
					this.scheduleOnce(() => {
						try {
							if (label) {
								node.width = Math.min(420, label.width + 50);
								node.height = Math.max(58, label.height + 20);
							}
						} catch(_) {
							node.width = 200;
							node.height = 58;
						}
					}, 0);
					node.active = true;
					node.stopAllActions();
					node.runAction(cc.sequence(
						cc.delayTime(2),
						cc.callFunc(() => {
							node.active = false;
						})
					));
				}
			}
		} catch (outer) {
			console.warn('[SGHead.gameChat] outer err:', outer && outer.message ? outer.message : outer);
		}
	},

	onDestroy: function () {
		Global.MessageCallback.removeListener('RoomMessagePush', this);
		Global.MessageCallback.removeListener('GameMessagePush', this);
		Global.MessageCallback.removeListener('ReConnectSuccess', this);
	},
});
