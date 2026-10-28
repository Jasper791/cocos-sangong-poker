/*
 * 主场景
 * author: sfmy
 */
var SGModel           = require('./SGModel');
let roomAPI           = require('../../API/RoomAPI');
var SGProto           = require('./SGProto');
var RoomProto         = require('../../API/RoomProto');
var HallApi           = require('../../API/HallAPI');
var RoomAPI           = require('../../API/RoomAPI');
var RoomMessageRouter = 'game.gameHandler.roomMessageNotify';
var GameMessageRouter = 'game.gameHandler.gameMessageNotify';

cc.Class({
	extends: cc.Component,
	properties: {
		readyButton:       cc.Node,
		showCardsButton:   cc.Node,
		roomIdLabel:       cc.Label,
		bureauLabel:       cc.Label,
		cuopaiPrefab:      cc.Prefab,
		chatAnim:          cc.Prefab,
	},

	onLoad: function () {
		this.headNodeArray = [];
		this.cardsNodeArray = [];
		SGModel.init(); /* 保存数据 */ 
		Global.MessageCallback.addListener('RoomMessagePush', this);
		Global.MessageCallback.addListener('GameMessagePush', this);
		Global.MessageCallback.addListener('ReConnectSuccess', this);
        Global.MessageCallback.addListener('GAME_EVENT', this);
        Global.MessageCallback.addListener('UpdateGameBg', this);

		/* 获取场景 */
        this.scheduleOnce(function () {
            RoomAPI.roomMessageNotify(RoomProto.getRoomSceneInfoNotify());
        }, 0.2);
		this.updateBgSprite();
		if (cc.sys.localStorage.getItem('gameMusic') == "gameMusic2") {
			Global.AudioManager.startPlayBgMusic("Game/Common/Audio/game_bg_2");
		}
		else {
			Global.AudioManager.startPlayBgMusic("Game/Common/Audio/game_bg_1");
		}
	},

	/*
	 * 游戏初始化
	 * 断线重连
	 */
	gameInit () {
		this.headNodeArray = [];
		this.cardsNodeArray = [];
		this.setHeadAndCard();
		this.roomIdLabel.string = '房号：'+SGModel.getRoomID();
		this.bureauLabel.string = '局数：'+SGModel.getCurBureau()+'/'+SGModel.getMaxBureau();

		/* 说明: 下面 UI 区段任一 cc.find 返回 null 都会抛 TypeError, 旧代码会连带跳过末尾的头像/昵称刷新、聊天/回看按钮显隐.
		 * 现在每段独立 try/catch + 空节点防御, 互不影响. */
		try { this._initRoomUI(); } catch (e) { console.error('[SGMainDialog.gameInit] _initRoomUI err', e); }
		try { this._refreshHeads(); } catch (e) { console.error('[SGMainDialog.gameInit] _refreshHeads err', e); }
	},

	/* 安全设置节点显隐: 节点不存在时静默跳过 */
	_setNodeActive: function (path, active) {
		let n = cc.find(path, this.node);
		if (n) { n.active = !!active; }
		return n;
	},

	_initRoomUI () {
		let user = SGModel.getUserByChairID(SGModel.getMyChairID());
		if (user) {
			if (SGModel.getGameStatus() == SGProto.gameStatus.NONE && !(user.userStatus&RoomProto.userStatusEnum.READY) && SGModel.getMyChairID() < SGModel.getChairCount()) {
				this.readyButton.active = true;
			}
			else {
				this.readyButton.active = false;
			}
			this.showCardsButton.active = false;
			this._setNodeActive('cuopai', false);
			if (SGModel.getGameStatus() == SGProto.gameStatus.SHOW_CARDS) {
				let cards = SGModel.getHandCardsByChairID(SGModel.getMyChairID());
				if (!SGModel.getShowCards(SGModel.getMyChairID()) && SGModel.getIsPlayingByChairID(SGModel.getMyChairID())) {
					this.showCardsButton.active = true;
					/* 搓牌按钮按房规 cuopai 开关显示(断线重连场景恢复) */
					/* 搓牌按钮按房规 cuopai 开关 + 全暗玩法显隐(明牌玩法搓牌无意义) */
					let cuopaiBtn = cc.find('cuopai', this.node);
					if (cuopaiBtn) { cuopaiBtn.active = !!SGModel.getGameRule().cuopai && SGModel.isQuanAnPlay(); }
				}
			}
		}		/* cc.find('TrustLabel', this.node).active = SGModel.getTrustByChairID(SGModel.getMyChairID()); */
		this.updateTrustButton();
		this._updateRobBankButtons();
		this.updatePangguan();
		this._updateEntryButtons();
		this._setNodeActive('Voice', SGModel.getGameRule().yuyin);
		/* 聊天/回放按钮按房规显隐 (isChat/isReview 为 false 才隐藏, 缺省显示以兼容老房间) */
		let sgRule = SGModel.getGameRule() || {};
		let chatNode = cc.find('ChatNode', this.node);
		if (chatNode) { chatNode.active = (sgRule.isChat !== false); }
		// let huikanBtn = cc.find('Setting/Layout/HuikanButton', this.node);
		// if (huikanBtn) { huikanBtn.active = (sgRule.isReview !== false); }
	},

	_refreshHeads () {
		// 修复: 创建房间成为房主后, 首帧看不到房主头像/座位.
		if (Array.isArray(this.headNodeArray)) {
			for (let i = 0; i < this.headNodeArray.length; ++i) {
				let headNode = this.headNodeArray[i];
				if (!headNode || !headNode.isValid) { continue; }
				let comp = headNode.getComponent('SGHead');
				if (comp && typeof comp.gameInit === 'function') {
					try { comp.gameInit(); } catch (e) {
						console.error('[SGMainDialog.gameInit] refresh head err index='+i, e);
					}
				}
				this._fitNameLabels(headNode);
			}
		}
	},

	/**
	 * 昵称显示兜底: 若昵称 Label 的 Overflow 为 CLAMP(超出直接截断), 改为 SHRINK(自动缩字号完整显示).
	 * 仅按节点名(name/nick)匹配昵称 Label, 命中会打日志, 便于确认; 真正的根因通常在 SGHead 预制体 Label 设置.
	 */
	_fitNameLabels: function (headNode) {
		try {
			let labels = headNode.getComponentsInChildren(cc.Label);
			for (let label of labels) {
				if (!/name|nick/i.test(label.node.name)) { continue; }
				if (label.overflow === cc.Label.Overflow.CLAMP) {
					label.overflow = cc.Label.Overflow.SHRINK;
					label.enableWrapText = false;
					console.log('[SGMainDialog._fitNameLabels] CLAMP->SHRINK:', label.node.name);
				}
			}
		} catch (e) {
			console.warn('[SGMainDialog._fitNameLabels] err', e);
		}
	},

	/**
	 * 统一收口「旁观」节点显示/隐藏逻辑。
	 */
	updatePangguan: function () {
		try {
			let myChair = SGModel.getMyChairID();
			let chairCount = SGModel.getChairCount();
			let isSpectator = (myChair == null || myChair >= chairCount);
			let pn = cc.find('Pangguan', this.node);
			if (pn) { pn.active = isSpectator; }
		} catch (e) {
			console.error('[SGMainDialog.updatePangguan] err', e);
		}
	},

	/**
	 * 统一收口「托管按钮」与「托管节点」的显示/隐藏逻辑。
	 */
	updateTrustButton: function () {
		try {
			let myChair = SGModel.getMyChairID();
			let trust = false;
			if (myChair != null && myChair < SGModel.getChairCount()) {
				trust = !!SGModel.getTrustByChairID(myChair);
			}
			let tgNode = cc.find('Tuoguan', this.node);
			if (tgNode) { tgNode.active = trust; }
			let btn = cc.find('Setting/Layout/TuoButton', this.node);
			if (!btn) { return; }
			let show = false;
			do {
				let rule = SGModel.getGameRule();
				if (!rule || !rule.canTrust) { break; } /* 创建房间未勾选"托管", 不显示托管按钮 */
				if (!SGModel.getGameInited()) { break; }
				let gs = SGModel.getGameStatus();
				if (gs == SGProto.gameStatus.NONE || gs == SGProto.gameStatus.SHOW_CARDS || gs == SGProto.gameStatus.GAME_END) { break; }
				if (myChair == null || myChair >= SGModel.getChairCount()) { break; }
				if (trust) { break; }
				let user = SGModel.getUserByChairID(myChair); /* SGModel 无 getUserStatusByChairID, 从 user 对象取状态 */
				/* 三公 RoomProto.userStatusEnum 只有 NONE/READY/PLAYING/OFFLINE/DISMISS, 无 ABANDON/LOSE, 不做该位判断 */
				if (!user) { break; }
				show = true;
			} while (false);
			btn.active = !!show;
		} catch (e) {
			console.error('[SGMainDialog.updateTrustButton] err', e);
		}
	},

	addHeadClickEvent: function (node) {
		node.on(cc.Node.EventType.TOUCH_START, () => {
			let myChair = SGModel.getMyChairID();
			if (myChair == null || myChair >= SGModel.getChairCount()) {
				Global.DialogManager.addTipDialog('观战玩家无法查看详细信息');
				return;
			}
			if (node.lastClick && Date.now()-node.lastClick < 500) { /* 防止重复点击 */ 
				return;
			}
			node.lastClick = Date.now();
			let logic = node.parent.getComponent('SGHead');
			let user = SGModel.getUserByChairID(logic.getChairID());
			// 坐标 JSON 现存于 userInfo.location (服务端 location 列); userInfo.address 是 0x 钱包地址, 不能用来取坐标
			let coordinates = null;
			try {
				coordinates = JSON.parse(user.userInfo.location);
			} catch(e) {}
			let params = {
				fromChairID: SGModel.getMyChairID(),
				toChairID: logic.getChairID(),
				avatar: user.userInfo.avatar,
				id: user.userInfo.uid,
				ip: user.userInfo.lastLoginIP,
				location: user.userInfo.location,
				x: coordinates? coordinates.x:'未知',
				y: coordinates? coordinates.y:'未知',
				gold: user.userInfo.score,
				name: user.userInfo.nickname,
			};
			Global.DialogManager.createDialog('Chat/HeadDetail', params);
		}, this);
	},

	messageCallbackHandler: function(router, msg) {
		// 注意: GET_ROOM_SCENE_INFO_PUSH 即使 gameInited=false 也要放行。
		// 这条消息会触发 SGModel.setEntryRoomData, 才会把 gameInited 置 true,
		// 如果外层统一 return, 房间信息组件(房号/局数/准备按钮/返回大厅按钮)永远不初始化.
		if (router === 'RoomMessagePush' && msg.type === RoomProto.GET_ROOM_SCENE_INFO_PUSH) {
			this.gameInit();
			return;
		}
		if (!SGModel.getGameInited()) { return; }
		if (router === 'RoomMessagePush') {
			if(msg.type === RoomProto.USER_LEAVE_ROOM_RESPONSE) {
				if(msg.data.chairID === SGModel.getMyChairID()) {
					Global.DialogManager.removeLoadingCircle();
				}
			}
			else if(msg.type === RoomProto.OTHER_USER_ENTRY_ROOM_PUSH) {
				this.showHeadNode(msg.data.roomUserInfo.chairID);
			}
			else if(msg.type === RoomProto.USER_LEAVE_ROOM_PUSH) {
				// 用 uid 判断是否是自己离房。chairID 在未初始化 / 离房兜底 push 时可能为 -1 或 null
				var isMyLeave = false;
				try {
					var infoUid = msg.data.roomUserInfo.userInfo.uid;
					isMyLeave = (infoUid === Global.UserModel.uid) ||
						(msg.data.roomUserInfo.chairID != null && SGModel.getMyChairID && msg.data.roomUserInfo.chairID == SGModel.getMyChairID());
				} catch(e) {}
				if(isMyLeave) {
					this.enterHall();
				} else {
					this.hideHeadNode(msg.data.roomUserInfo.chairID);
				}
			}
			else if(msg.type === RoomProto.USER_READY_PUSH) {
				this.userReadyPush(msg.data.chairID);
			}
			else if(msg.type === RoomProto.GAME_END_PUSH) {
			}
			else if(msg.type === RoomProto.ROOM_DISMISS_PUSH) {
			}
			else if(msg.type === RoomProto.ASK_FOR_DISMISS_PUSH) {
				if (!Global.DialogManager.isDialogExit('Game/DismissNode')) {
					msg.data.myChairID = SGModel.getMyChairID();
					Global.DialogManager.createDialog('Game/DismissNode', msg.data, function (dialog) {
						Global.DialogManager.removeLoadingCircle();
					});
				}
			}
			else if(msg.type === RoomProto.USER_CHANGE_SEAT_PUSH) {
				let user = SGModel.getUserByChairID(SGModel.getMyChairID());
				if (SGModel.getGameStatus() == SGProto.gameStatus.NONE && !(user.userStatus&RoomProto.userStatusEnum.READY) && SGModel.getMyChairID() < SGModel.getChairCount()) {
					this.readyButton.active = true;
				}
				else {
					this.readyButton.active = false;
				}
				this.updatePangguan();
			}
			else if(msg.type === RoomProto.USER_CHAT_PUSH) {
				this.onChat(msg.data.fromChairID, msg.data.toChairID, msg.data.msg);
			}
		}
		else if(router === 'GameMessagePush') {
			if(msg.type === SGProto.GAME_BUREAU_PUSH) {
				this.bureauLabel.string = '局数：'+SGModel.getCurBureau()+'/'+SGModel.getMaxBureau();
				this._updateEntryButtons();
			}
			else if(msg.type === SGProto.GAME_STATUS_PUSH) {
				if (msg.data.gameStatus == SGProto.gameStatus.SHOW_CARDS) {
					this.showCardsButton.active = SGModel.getIsPlayingByChairID(SGModel.getMyChairID());
					/* 搓牌仅全暗玩法有意义: 明牌玩法(明2暗1/明1暗2)他人牌已可见, 禁用 */
					this._setNodeActive('cuopai', SGModel.getIsPlayingByChairID(SGModel.getMyChairID()) && SGModel.getGameRule().cuopai && SGModel.isQuanAnPlay());
				}
				else {
					this.showCardsButton.active = false;
					this._setNodeActive('cuopai', false);
				}
				this.updatePangguan();
				this.updateTrustButton();
				this._updateRobBankButtons();
				let user = SGModel.getUserByChairID(SGModel.getMyChairID());
				if (SGModel.getGameStatus() == SGProto.gameStatus.NONE && !(user.userStatus&RoomProto.userStatusEnum.READY) && SGModel.getMyChairID() < SGModel.getChairCount() && SGModel.getCurBureau() < SGModel.getMaxBureau()) {
					if (SGModel.getGameStatus() == SGProto.gameStatus.NONE && !(user.userStatus&RoomProto.userStatusEnum.READY) && SGModel.getMyChairID() < SGModel.getChairCount()) {
						this.readyButton.active = true;
					}
				}
			}
			else if(msg.type === SGProto.GAME_SHOW_CARDS_PUSH) {
				if (msg.data.chairID == SGModel.getMyChairID()) {
					if (msg.data.cuopai) {
						/* 搓牌后: 保留"亮牌"按钮供玩家正式亮牌, 搓牌按钮隐藏(已搓过) */
						this.showCardsButton.active = true;
						this._setNodeActive('cuopai', false);
					}
					else {
						this.showCardsButton.active = false;
						this._setNodeActive('cuopai', false);
					}
				}
			}
			else if(msg.type === SGProto.GAME_END_PUSH) {
				this._closeReview();
				/* 服务端 409 推送的 result 为 EndPlayerSummary 数组(可能为空数组/null) */
				if (msg.data.result && msg.data.result.length > 0) {
					msg.data.enterHall = this.enterHall.bind(this);
					Global.DialogManager.createDialog('Game/Sangong/SGResult', msg.data, function (dialog) {
						Global.DialogManager.removeLoadingCircle();
					});
				}
				else {
					this.enterHall();
				}
			}
			else if(msg.type === SGProto.GAME_TRUST_PUSH) {
				if (msg.data.chairID == SGModel.getMyChairID()) {
					this.updateTrustButton();
					this._updateRobBankButtons();
				}
			}
			else if(msg.type === SGProto.GAME_REVIEW_PUSH) {
				if (this._enterHallTriggered) { return; }
				// ========== 修复: 回看数据防御 + 友好提示 ==========
				// 旧代码: if (msg.data.list.length != 0) → msg.data 或 msg.data.list 为 undefined/null 时会 TypeError,
				//   且空数据提示 "没有数据" 过于笼统, 改为和 GameRecordDetailDialog 回放一致的"暂无牌面回顾数据"
				// 同时兼容 list 是扁平1维(老战绩包 1 局) 场景, 与 SGReview.onLoad 的 list 兜底保持一致: 扁平套 [list]
				try {
					let list = (msg && msg.data && msg.data.list != null) ? msg.data.list : null;
					let arr = Array.isArray(list) ? list : [];
					// 兼容: list 内每项是对象 1维(1局玩家)则套成 [[...]], 和 SGReview 期望 list[局][玩家] 对齐
					if (arr.length > 0 && !Array.isArray(arr[0])) {
						arr = [arr];
					}
					if (arr.length > 0) {
						Global.DialogManager.createDialog('Game/Sangong/SGReview', {list: arr});
					} else {
						Global.DialogManager.addTipDialog('暂无牌面回顾数据');
					}
				} catch(e) {
					console.warn('[SGMainDialog GAME_REVIEW_PUSH] err:', e && e.message ? e.message : e);
					Global.DialogManager.addTipDialog('暂无牌面回顾数据');
				}
			}
			else if(msg.type === SGProto.GAME_ROB_BANK_PUSH || msg.type === SGProto.GAME_BANKER_PUSH) {
				this._updateRobBankButtons();
			}
			else if(msg.type === SGProto.GAME_RESULT_PUSH) {
				let cuopaiRoot = cc.find('CuopaiNode', this.node);
				if (cuopaiRoot) {
					for (let node of cuopaiRoot.children) {
						node.destroy();
					}
				}
			}
		}
		else if(router === 'ReConnectSuccess' || (router == 'GAME_EVENT' && msg == cc.game.EVENT_SHOW)) {
			this._doReconnect();
		} 
		else if(router == 'UpdateGameBg') {
			this.updateBgSprite();
		}
	},

	/* 断线重连 / 手动刷新共用. 不受 gameInited 限制(刷新本来就是用来恢复未初始化状态的) */
	_doReconnect: function () {
		console.log('断线重连=====================');
		if(Global.UserModel.isInRoom()) {
			Global.API.hall.joinRoomRequest(SGModel.getRoomID(), () => {
				SGModel.setGameInited(false);
				roomAPI.roomMessageNotify(RoomProto.getUserReconnectNotifyData());
				roomAPI.roomMessageNotify(RoomProto.getRoomSceneInfoNotify());
				/* 看门狗: 4 秒内场景信息没回来(gameInited 仍为 false)就补发一次, 避免界面永久卡在未初始化 */
				this.unschedule(this._reconnectWatchdog);
				this.scheduleOnce(this._reconnectWatchdog, 4);
			}, () => {
				this.enterHall();
			});
		} else {
			this.enterHall();
		}
	},

	_reconnectWatchdog: function () {
		if (!SGModel.getGameInited()) {
			console.warn('[SGMainDialog] scene info not received in 4s, resend');
			roomAPI.roomMessageNotify(RoomProto.getRoomSceneInfoNotify());
		}
	},

	updateBgSprite: function () {
		let bgUrl = cc.sys.localStorage.getItem('gameBg');
		console.log('bgUrl', bgUrl);
		let title = (!bgUrl || bgUrl == 'gameBg1')? 'Game/Sangong/sangongdiwen':'Game/Sangong/sangongdiwen1';
		bgUrl = (!bgUrl || bgUrl == 'gameBg1')? 'Game/Common/beijinglan':'Game/Common/beijinglv';
		/* 空防御: prefab 若无 background/diwen 子节点, cc.find 返回 null, 直接 .getComponent 会 TypeError 中断进房流程 */
		let diwenNode = cc.find('background/diwen', this.node);
		if (diwenNode) {
			Global.CCHelper.updateSpriteFrame(title, diwenNode.getComponent(cc.Sprite));
		}
		let bgNode = cc.find('background', this.node);
		if (bgNode) {
			Global.CCHelper.updateSpriteFrame(bgUrl, bgNode.getComponent(cc.Sprite));
		}
	},

	/*
	 * 显示玩家头像
	 */
	showHeadNode: function (chairID) {
		/* this.getHeadNodeByChairID(chairID).active = true; */
	},

	/*
	 * 隐藏玩家头像
	 */
	hideHeadNode: function (chairID) {
		/* this.getHeadNodeByChairID(chairID).active = true; */
		if(chairID === SGModel.getMyChairID()) {
			this.enterHall();
		}
	},

	/*
	 * 根据chairid获取头像节点
	 * @param chairID 椅子id
	 */
	getHeadNodeByChairID: function (chairID) {
		for (let node of this.headNodeArray) {
			if (!node || !node.isValid) { continue; }
			let head = node.getComponent('SGHead');
			if (head && head.getChairID() == chairID) {
				return node;
			}
		}
		return null;
	},

	/*
	 * 根据chairid获取手牌节点
	 * @param chairID 椅子id
	 */
	getCardsNodeByChairID: function (chairID) {
		let chairCount = SGModel.getChairCount();
		let index = (chairID+chairCount-SGModel.getMyChairID())%chairCount;
		return this.cardsNodeArray[index];
	},

	/*
	 * 玩家准备推送
	 */
	/* 入场按钮(copy/invite/backhall)统一显隐: 未开局且无人准备时显示, 任何人点准备后即隐藏 */
	_updateEntryButtons: function () {
		let show = (SGModel.getCurBureau() == 0) && !SGModel.hasAnyUserReady();
		this._setNodeActive('copy', show);
		this._setNodeActive('invite', show);
		this._setNodeActive('backhall', show);
	},

	userReadyPush: function (chairID) {
		if (chairID == SGModel.getMyChairID()) {
			this.readyButton.active = false;
		}
		/* 任何人准备后隐藏 copy/invite/backhall */
		this._updateEntryButtons();
	},

	/* ================= 抢庄倒计时: 每个玩家选「抢庄」/「不抢」 ================= */
	/* 按钮由代码动态创建(无需改预制体), 位置/大小/倍数在这里调 */
	_robBankCfg: function () {
		return {
			pos:      cc.v2(0, -30), /* 相对主场景节点中心, 太靠上/下改这里 */
			width:    150,
			height:   64,
			gap:      40,
			robScale: 1,             /* 「抢庄」发给服务端的 robScale; 「不抢」固定发 0 (若服务端约定不同在此改) */
		};
	},

	_createRobBankBtn: function (text, color, x, scale) {
		let cfg = this._robBankCfg();
		let n = new cc.Node(scale > 0 ? 'RobButton' : 'NotRobButton');
		n.setContentSize(cfg.width, cfg.height);
		n.setPosition(x, 0);
		let g = n.addComponent(cc.Graphics);
		g.fillColor = color;
		g.roundRect(-cfg.width / 2, -cfg.height / 2, cfg.width, cfg.height, cfg.height / 2);
		g.fill();
		let ln = new cc.Node('Label');
		ln.color = cc.Color.WHITE;
		let lb = ln.addComponent(cc.Label);
		lb.string = text;
		lb.fontSize = 30;
		lb.lineHeight = 36;
		ln.parent = n;
		let btn = n.addComponent(cc.Button);
		btn.transition = cc.Button.Transition.SCALE;
		btn.zoomScale = 0.92;
		n.on('click', () => { this.onRobBankClick(null, scale); }, this);
		return n;
	},

	_ensureRobBankNode: function () {
		if (this._robBankNode && this._robBankNode.isValid) { return this._robBankNode; }
		let cfg = this._robBankCfg();
		let root = new cc.Node('RobBankButtons');
		root.setPosition(cfg.pos);
		let half = (cfg.width + cfg.gap) / 2;
		this._createRobBankBtn('抢庄', new cc.Color(230, 120, 20), -half, cfg.robScale).parent = root;
		this._createRobBankBtn('不抢', new cc.Color(90, 100, 120), half, 0).parent = root;
		root.parent = this.node;
		root.zIndex = 100;
		this._robBankNode = root;
		return root;
	},

	/* 统一收口: 抢庄阶段且我还没选 → 显示; 其余情况(已选/阶段结束/托管/观战) → 隐藏 */
	_updateRobBankButtons: function () {
		try {
			let show = SGModel.getGameInited() && SGModel.canRobBank();
			if (show) {
				let myChair = SGModel.getMyChairID();
				if (SGModel.getTrustByChairID(myChair)) { show = false; } /* 托管中由服务端代选 */
			}
			if (show) {
				this._ensureRobBankNode().active = true;
			}
			else if (this._robBankNode && this._robBankNode.isValid) {
				this._robBankNode.active = false;
			}
		} catch (e) {
			console.error('[SGMainDialog._updateRobBankButtons] err', e);
		}
	},

	onRobBankClick: function (event, scale) {
		if (!SGModel.getGameInited() || !SGModel.canRobBank()) { return; }
		Global.AudioManager.playCommonSoundClickButton();
		Global.NetworkManager.notify(GameMessageRouter, SGProto.gameRobBankNotify(Number(scale) || 0));
		/* 点完立即隐藏, 防止重复点击; 服务端 GAME_ROB_BANK_PUSH 回来后模型会记下我的选择 */
		if (this._robBankNode && this._robBankNode.isValid) { this._robBankNode.active = false; }
	},

	onReadyClick: function (event, param) {
		if(!SGModel.getGameInited()) { return; }
        Global.AudioManager.playCommonSoundClickButton();
		Global.NetworkManager.notify(RoomMessageRouter, RoomProto.userReadyNotify(true));
		this.readyButton.active = false;
	},

	onShowCardsClick: function (event, param) {
		if(!SGModel.getGameInited()) { return; }
        Global.AudioManager.playCommonSoundClickButton();
		if (param == 0) {
			/* 直接亮牌: cuopai=false 全场可见 */
			Global.NetworkManager.notify(GameMessageRouter, SGProto.gameShowCardsNotify(false));
		}
		else {
			let params = {
				card: SGModel.getHandCardsByChairID(SGModel.getMyChairID())[2],
				cb: () => {
					/* 搓牌: cuopai=true 仅自己可见, 之后仍需点"亮牌" */
					Global.NetworkManager.notify(GameMessageRouter, SGProto.gameShowCardsNotify(true));
				},
			};
			let node = cc.instantiate(this.cuopaiPrefab);
			node.parent = cc.find('CuopaiNode', this.node);
			node.y = 20;
			node.getComponent('CuopaiNode').init(params.card, params.cb);
			this._setNodeActive('cuopai', false);
		}
		this.showCardsButton.active = false;
	},

	onExitClick: function (event, param) {
		if(!SGModel.getGameInited()) { return; }
        Global.AudioManager.playCommonSoundClickButton();
		if (param != 'backhall') {
			this.onSwitchClick();
		}
		let user = SGModel.getUserByChairID(SGModel.getMyChairID());
		if (!SGModel.getGameStarted() || (user.userStatus&RoomProto.userStatusEnum.DISMISS) == 0 || user.chairID >= SGModel.getChairCount()) {
			Global.DialogManager.addPopDialog('确认退出游戏?', function() {
				Global.NetworkManager.notify(RoomMessageRouter, RoomProto.userLeaveRoomNotify());
				Global.DialogManager.addLoadingCircle();
			}, function() {});
		}
		else {
			Global.DialogManager.addPopDialog('是否确定发出解散申请？', function() {
				Global.NetworkManager.notify(RoomMessageRouter, RoomProto.getAskForDismissNotifyData(true));
				Global.DialogManager.addLoadingCircle();
			}, function() {});
		}
	},

	onDestroy: function () {
		SGModel.onDestroy();
		Global.MessageCallback.removeListener('RoomMessagePush', this);
		Global.MessageCallback.removeListener('GameMessagePush', this);
		Global.MessageCallback.removeListener('ReConnectSuccess', this);
        Global.MessageCallback.removeListener('GAME_EVENT', this);
        Global.MessageCallback.removeListener('UpdateGameBg', this);
	},

	/* 关闭牌面回顾弹窗 (返回大厅 / 结算前必须先关, 否则 SGReview 会残留在大厅上) */
	_closeReview: function () {
		try {
			if (Global.DialogManager.isDialogExit('Game/Sangong/SGReview')) {
				Global.DialogManager.destroyDialog('Game/Sangong/SGReview');
			}
		} catch (e) {}
	},

	enterHall: function () {
		// ========== 幂等守卫: 任何来源 (返回大厅按钮 / USER_LEAVE_ROOM_PUSH / 失败兜底) 重入只走一次 ==========
		// - 典型时序: SGResult.back 发 userLeaveRoomNotify → 自己主动 enterHall() → 服务端 USER_LEAVE_ROOM_PUSH 又触发一次 → 重复建 HallDialog
		// - 跨场景返回大厅时, onDestroy 会清空所有监听器, 即便再进入新房间, 新 SGMainDialog 实例也是未设置本标记的
		if (this._enterHallTriggered) {
			console.log('[SGMainDialog.enterHall] skip duplicate enterHall (already triggered)');
			return;
		}
		this._enterHallTriggered = true;
		this._closeReview();
		// 注意: 此处不能用 !SGModel.getGameInited() 做 return 守卫.
		// - USER_LEAVE_ROOM_PUSH 到来时, SGModel 可能已经调用 onDestroy() 或被其他逻辑改了 gameInited
		// - onExitClick 用户主动点返回大厅后, 也可能因顺序问题卡在 gameInited=false, 永远停留在 loading 圈
		let isUnionCreate = false;
		var roomCreatorInfo = null;
		try {
			roomCreatorInfo = SGModel && SGModel.getRoomCreator && SGModel.getRoomCreator();
			isUnionCreate = !!(roomCreatorInfo && roomCreatorInfo.creatorType == Global.Enum.roomCreatorType.UNION_CREATE);
		} catch(e) {}
		// 先移除 loading 圈, 防止 destroy 自身失败后界面继续卡死
            Global.DialogManager.removeLoadingCircle();
            /* 统一退房: 服务端 409 总结算后不解散房间, 返回大厅前必须显式离开
             * ====== 312 UserAlreadyInRoom 根因修复 (迹象法幂等离房) ======
             * - 致命旧缺陷: 仅 `isInRoom()=true` (即 !!UserModel.roomID>0) 时才发 leaveNotify
             *   → SGResult.back / SGModel.USER_LEAVE_ROOM_PUSH 等路径可能已先清 roomID=0, 导致 isInRoom=false
             *   → leaveNotify 漏发 → 服务端 ws session 的 session.roomId 永远不被 Put("", 见 room.go:594)
             *   → CreateRoom/JoinRoom 读 session.Get("roomId")!=空 → 返 biz.UserAlreadyInRoom=312
             * - 修复: 3 迹象任一成立就强制幂等发 userLeaveRoomNotify (与 SZMainDialog 同款防御):
             *   1. SGModel.gameInited 仍为 true (仍在游戏中, 未退)
             *   2. Global.UserModel.isInRoom()=true (客户端认为在房间)
             *   3. SGModel.getRoomID()/roomID 或 UserModel.roomID 仍非空 (任一字段残留都算)
             * - 兜底: notify 后 80ms 再补 1 次(幂等, 不崩, 服务端 ok=false 分支也会清 session.roomId) */
            var needSendLeaveNotify = false;
            var signs = {gameInited:false, userIn:false, hasRoomID:false};
            try {
                signs.gameInited = !!(SGModel && typeof SGModel.getGameInited === 'function' && SGModel.getGameInited());
                signs.userIn    = !!(Global && Global.UserModel && typeof Global.UserModel.isInRoom === 'function' && Global.UserModel.isInRoom());
                var sgRid = null; try { sgRid = SGModel ? (SGModel.roomID || (SGModel.getRoomID && SGModel.getRoomID()) || null) : null; } catch(_) {}
                var umRid = null; try { umRid = (Global && Global.UserModel) ? (Global.UserModel.roomID || null) : null; } catch(_) {}
                signs.hasRoomID = (!!sgRid && (String(sgRid).length>0 && String(sgRid)!=='0'))
                               || (!!umRid && (Number(umRid)>0 || (typeof umRid==='string' && umRid.length>0 && umRid!=='0')));
                needSendLeaveNotify = signs.gameInited || signs.userIn || signs.hasRoomID;
            } catch(e) {
                console.warn('[SGMainDialog.enterHall] parse leaveNotify signs err; fallback force send to avoid 312:', e && e.message ? e.message : e);
                needSendLeaveNotify = true;
            }
            console.log('[SGMainDialog.enterHall] needSendLeaveNotify=' + needSendLeaveNotify
                + ' (signs: gameInited=' + signs.gameInited + ' userIn=' + signs.userIn + ' hasRoomID=' + signs.hasRoomID + ')');
            var doSendLeave = function() {
                try {
                    if (RoomProto && RoomProto.userLeaveRoomNotify && Global && Global.NetworkManager) {
                        Global.NetworkManager.notify(RoomMessageRouter, RoomProto.userLeaveRoomNotify());
                        console.log('[SGMainDialog.enterHall] userLeaveRoomNotify sent');
                    }
                } catch(e) { console.warn('[SGMainDialog.enterHall] send userLeaveRoomNotify err:', e && e.message ? e.message : e); }
            };
            if (needSendLeaveNotify) { doSendLeave(); try { this.scheduleOnce(doSendLeave, 0.08); } catch(_) {} }

            // ========== 修复: 返回大厅前清理 UserModel.roomID ==========
            // - 根因: 10局结算后返回大厅, UserModel.roomID 仍保留旧房间号(>0)
            //   → HallDialog.onLoad 里 checkJoinRoom() 误判"在房间中", 自动 joinRoomRequest(旧房间) → 报错"房间不存在/已解散"
            //   → 之后再 createRoomRequest 服务端也可能判 roomID>0 拒绝 → 必须强刷才能正常
            // - 在此统一清理: 所有走 enterHall 主路径的(回大厅按钮/USER_LEAVE_ROOM_PUSH/自己退出)都必定清 roomID
            // - 保留 setProperties 调用链路: 同时走 UpdateUserInfoUI 通知更新头像栏等UI (缺省传空对象避免副作用)
            try {
                if (Global.UserModel) {
                    Global.UserModel.roomID = 0;
                    try { Global.UserModel.setProperties({roomID: 0}); } catch(e) {}
                }
            } catch(e) {
                console.warn('[SGMainDialog.enterHall] clear UserModel.roomID err:', e && e.message ? e.message : e);
            }

            try { console.log('[SGMainDialog.enterHall] destroy SGMainDialog'); Global.DialogManager.destroyDialog('Game/Sangong/SGMainDialog'); } catch(e) { console.warn('[SGMainDialog.enterHall] destroy SGMainDialog err:', e && e.message ? e.message : e); }
		if (isUnionCreate) {
			var unionID = null;
			try { unionID = roomCreatorInfo && roomCreatorInfo.unionID; } catch(e) {}
			Global.DialogManager.createDialog("UI/Union/UnionMain/UnionMainDialog", {unionID: unionID});
		}
		else {
			console.log('[SGMainDialog.enterHall] createDialog HallDialog'); Global.DialogManager.createDialog('UI/Hall/HallDialog', null, function () {
				console.log('[SGMainDialog.enterHall] HallDialog created');
				Global.DialogManager.removeLoadingCircle();
			});
		}
	},

	onSwitchClick: function () {
		/* 展开/收起只是 UI 开关, 不依赖 gameInited(否则刷新/重连期间按钮会整体失灵) */
        Global.AudioManager.playCommonSoundClickButton();

		// ========== 防御: Setting 树内任一 find 缺节点都 return, 避免 TypeError 让展开/收起功能永久卡住 ==========
		let disSpriteNode = cc.find('Setting/bg/DismissButton/Sprite', this.node);
		if (disSpriteNode) {
			let sprite = disSpriteNode.getComponent(cc.Sprite);
			if (sprite) {
				let user = null;
				try { user = SGModel.getUserByChairID(SGModel.getMyChairID()); } catch(e) {}
				let canDismiss = false;
				try {
					canDismiss = !SGModel.getGameStarted() || (user && (user.userStatus&RoomProto.userStatusEnum.DISMISS) == 0) || (user && user.chairID >= SGModel.getChairCount());
				} catch(e) { canDismiss = false; }
				try {
					Global.CCHelper.updateSpriteFrame(canDismiss ? 'Game/Glob/leaveroom' : 'Game/Glob/dismiss', sprite);
				} catch(_) {}
			}
		}
		let bg = cc.find('Setting/bg', this.node);
		let layout = cc.find('Setting/Layout', this.node);
		let url = 'Game/Glob/button1';
		let btnBgNode = cc.find('Setting/Button/Background', this.node);
		/* 当前状态: 优先 bg, 缺 bg 时看 layout (旧代码 bg 为 null 时恒为"展开", 永远收不起来) */
		let curActive = bg ? bg.active : (layout ? layout.active : false);
		let newActive = !curActive; /* 目标: true=展开 false=收起 */
		// 旧代码只切换 Setting/bg.active: 但若 Layout 不是 bg 的子节点(常见 prefab 结构), Layout 里的按钮(刷新/回看/设置/托管/解散)不会显隐, 展开看起来"没生效"
		// 修复: bg 和 Layout 同步 active 状态, 且任一节点为 null 都不报错
		try {
			if (bg) { bg.active = newActive; }
			if (layout) { layout.active = newActive; }
		} catch(_) {}
		if (!newActive) {
			// 收起: 更新齿轮背景图为 button1 (默认态)
			if (btnBgNode) {
				let s = btnBgNode.getComponent(cc.Sprite);
				if (s) { try { Global.CCHelper.updateSpriteFrame(url, s); } catch(_) {} }
			}
		}
		else {
			// 展开: 更新齿轮背景图为 button2 (展开态)
			url = 'Game/Glob/button2';
			if (btnBgNode) {
				let s = btnBgNode.getComponent(cc.Sprite);
				if (s) { try { Global.CCHelper.updateSpriteFrame(url, s); } catch(_) {} }
			}
			// 展开时按房规同步刷新: 回看按钮 / 托管按钮 / 聊天按钮 的显隐, 避免 prefab 里手动开关与房规不符
			// try {
			// 	let sgRule = SGModel.getGameRule() || {};
			// 	let hk = cc.find('Setting/Layout/HuikanButton', this.node);
			// 	if (hk) { hk.active = (sgRule.isReview !== false); }
			// 	/* 托管按钮走统一逻辑(含房规/状态判断), 不再直接按 canTrust 强行显示 */
			// 	this.updateTrustButton();
			// } catch(e) {
			// 	console.warn('[SGMainDialog.onSwitchClick] refresh by rule err:', e && e.message ? e.message : e);
			// }
		}
	},

	onSettingClick: function () {
		if(!SGModel.getGameInited()) { return; }
        Global.AudioManager.playCommonSoundClickButton();
		Global.DialogManager.createDialog("UI/Setting/SettingDialog");
		this.onSwitchClick();
	},

	onRuleClick: function () {
		if(!SGModel.getGameInited()) { return; }
        Global.AudioManager.playCommonSoundClickButton();
		let node = cc.find('Sprite/bg1/RuleButton', this.node);
		if (node.lastClick && Date.now()-node.lastClick < 500) { /* 防止重复点击 */ 
			return;
		}
		node.lastClick = Date.now();
		Global.DialogManager.createDialog('Game/RuleNode', this.getRule());
	},

	getRule: function () {
		let gameRule = SGModel.getGameRule();
		let rule = {
			'玩法：': ['', '全暗', '明1暗2', '明2暗1'][gameRule.sendCardType],
			'模式：': ['', '抢庄', '大吃小', '霸王庄', '轮庄', '三公坐庄', '牌大坐庄'][gameRule.gameFrameType],
			'翻倍：': ['', '8点2倍9点3倍三公4倍豹子5倍', '平赔'][gameRule.scaleType],
			/* 搓牌仅全暗玩法有效: 明牌玩法下按钮已禁用, 文案同步不显示, 避免房规与实际不符 */
			'高级：': (gameRule.cuopai && SGModel.isQuanAnPlay()? '允许搓牌':'') + (gameRule.canTrust? ' 允许托管':'') + (gameRule.canEnter? ' 中途进人':'') + (gameRule.canWatch? ' 允许观战':'') + (gameRule.canTrust? '托管':'不托管'),
		};
		return rule;
	},

	onTrustClick: function () {
		if(!SGModel.getGameInited()) { return; }
		Global.AudioManager.playCommonSoundClickButton();
		Global.NetworkManager.notify(GameMessageRouter, SGProto.gameTrushNotify(true));
	},

	onCancelTuoguan: function () {
		if(!SGModel.getGameInited()) { return; }
		Global.AudioManager.playCommonSoundClickButton();
		Global.NetworkManager.notify(GameMessageRouter, SGProto.gameTrushNotify(false));
	},

	/* 取第一个有值的字段(兼容不同字段名), 都没有返回 undefined */
	_pickRule: function (rule, names) {
		for (let i = 0; i < names.length; ++i) {
			let v = rule[names[i]];
			if (v !== undefined && v !== null && v !== '') { return v; }
		}
		return undefined;
	},

	/* 邀请好友 / 复制房间信息 统一文案:
	 * 三公｜房号453895｜10局｜2-6人｜抢庄三公｜平倍｜全暗｜分数1/2/3/4[｜下注上限N] */
	getShareText: function () {
		let rule = SGModel.getGameRule() || {};
		let parts = ['三公', '房号' + SGModel.getRoomID(), SGModel.getMaxBureau() + '局'];

		let maxP = Number(this._pickRule(rule, ['maxPlayerCount', 'maxPlayer'])) || 0;
		let minP = Number(this._pickRule(rule, ['minPlayerCount', 'minPlayer'])) || 0;
		if (maxP > 0) { parts.push((minP > 0 && minP !== maxP ? minP + '-' + maxP : maxP) + '人'); }

		let mode = ['', '抢庄三公', '大吃小', '霸王庄', '轮庄', '三公坐庄', '牌大坐庄'][rule.gameFrameType];
		let scale = ['', '翻倍', '平倍'][rule.scaleType];
		let send = ['', '全暗', '明1暗2', '明2暗1'][rule.sendCardType];
		if (mode) { parts.push(mode); }
		if (scale) { parts.push(scale); }
		if (send) { parts.push(send); }

		let score = this._pickRule(rule, ['scoreList', 'scores', 'baseScores', 'baseScore', 'diFen']);
		if (Array.isArray(score)) { score = score.join('/'); }
		if (score !== undefined) { parts.push('分数' + score); }

		/* 填了下注上限才带 */
		let limit = this._pickRule(rule, ['betLimit', 'maxBet', 'betMax', 'xiazhuLimit']);
		if (limit !== undefined && Number(limit) > 0) { parts.push('下注上限' + limit); }

		return parts.join('｜');
	},

	onCopyRoomID: function () {
		if(!SGModel.getGameInited()) { return; }
		Global.AudioManager.playCommonSoundClickButton();
		let str = this.getShareText();
		console.log(str);
		Global.PlatformHelper.copyText(str);
	},

	onInviteFriend: function () {
		if(!SGModel.getGameInited()) { return; }
		Global.AudioManager.playCommonSoundClickButton();
		// 邀请好友: 在原生平台调用微信分享, 在 Web 平台回退到复制邀请文案
		let description = this.getShareText();
		let url = Global.ConfigModel.downloadUrl || (Global.Constant.gateServerAddress + '/download');
		let title = '三公';
		let imgPath = Global.ConfigModel.iconUrl || (Global.Constant.gateServerAddress + '/icon.png');
		if (cc.sys.isNative) {
			Global.PlatformHelper.wxShareUrl(url, imgPath, title, description, 0);
		} else {
			Global.PlatformHelper.copyText(description);
			Global.DialogManager.addTipDialog('邀请信息已复制到剪贴板，快去粘贴给好友吧！');
		}
	},

	onReview: function () {
		if(!SGModel.getGameInited()) { return; }
		if (this._enterHallTriggered) { return; }
		Global.AudioManager.playCommonSoundClickButton();
		Global.NetworkManager.notify(GameMessageRouter, SGProto.gameReviewNotify());
	},

	onChat: function(fromChairID, toChairID, msg) {
		if(!SGModel.getGameInited()) { return; }
		if (fromChairID == toChairID) {
			let url = 'Chat/vipEmoj/bailaoye/';
			let audio = 'Chat/ChatAnimSound/bailaoye_nan';
			let begin = 1, end = 11;
			if (msg == 22) {
				url = 'Chat/vipEmoj/caishen/';
				audio = 'Chat/ChatAnimSound/caishen_nan';
				begin = 1; end = 22;
			}
			else if (msg == 23) {
				url = 'Chat/vipEmoj/dajidali/';
				audio = 'Chat/ChatAnimSound/dajidali_nan';
				begin = 1; end = 23;
			}
			else if (msg == 24) {
				url = 'Chat/vipEmoj/haoqiyo/';
				audio = 'Chat/ChatAnimSound/haoqiyo_nan';
				begin = 1; end = 12;
			}
			else if (msg == 25) {
				url = 'Chat/vipEmoj/shengqile/';
				audio = 'Chat/ChatAnimSound/shengqile_nan';
				begin = 1; end = 8;
			}
			Global.AudioManager.playSound(audio);

			let node = new cc.Node();
			let sprite = node.addComponent(cc.Sprite);
			let animation = node.addComponent(cc.Animation);
			let urls = [];
			for (let i = begin; i <= end; ++i) {
				urls.push(url+i);
			}
			cc.loader.loadResArray(urls, cc.SpriteFrame, (err, frames) => {
				if (err) {
					console.log(urls, 'load error');
					return;
				}
				/* 界面已销毁(回大厅/刷新)时不再挂节点, 避免异常和残留 */
				if (!cc.isValid(this.node)) { node.destroy(); return; }
				let clip = cc.AnimationClip.createWithSpriteFrames(frames, frames.length);
				clip.name = 'emotion';
				clip.speed = 0.5;
				animation.addClip(clip);
				node.parent = this.node;
				animation.play('emotion');
				/* 实际播放时长 = duration / speed; 旧代码 duration+1 恰好等于播放时长, 末尾帧会被截掉 */
				node.runAction(cc.sequence(
					cc.delayTime(clip.duration / clip.speed + 0.5),
					cc.removeSelf()
				));
			});
		}
		else {
			/* 头像节点找不到(观战/座位未渲染/已销毁)时直接放弃, 旧代码这里会 TypeError */
			let fromHead = this.getHeadNodeByChairID(fromChairID);
			let toHead = this.getHeadNodeByChairID(toChairID);
			if (!fromHead || !toHead || !this.chatAnim) {
				console.warn('[SGMainDialog.onChat] head not found, from=' + fromChairID + ' to=' + toChairID);
				return;
			}
			let node = cc.instantiate(this.chatAnim);
			node.parent = this.node;
			let logic = node.getComponent('ChatAnimal');
			logic.playAnimal(msg);
			let startPos = fromHead.getPosition();
			let endPos = toHead.getPosition();
			node.setPosition(startPos);
			node.runAction(cc.moveTo(0.5, endPos));
		}
	},

	onVoice: function () {
		if(!SGModel.getGameInited()) { return; }
		Global.AudioManager.playCommonSoundClickButton();
		console.log('onVoice');
	},

	onRefrush: function (event) {
		/* 注意: 这里不能再用 gameInited 拦截. 刷新就是为了恢复"未初始化/显示异常"状态, 此时 gameInited 往往为 false. */
		if (event && event.target) {
			if (event.target.lastClick && Date.now()-event.target.lastClick < 10*1000) {
				Global.DialogManager.addTipDialog('请勿频繁操作');
				return;
			}
			event.target.lastClick = Date.now();
		}
		Global.AudioManager.playCommonSoundClickButton();
		try { Global.DialogManager.addTipDialog('刷新界面可以修复游戏显示问题'); } catch(_) {}
		// ========== 修复: console.clash 是拼写错误, clash 非标准 API 直接抛 TypeError, 导致后续刷新重连逻辑永远跑不到 ==========
		//   旧: console.clash("sangong-onRefrush", SGModel.getRoomData());  → TypeError
		//   新: console.log, 并额外兼容 clash 方法(若某些平台自定义了该方法则同时调用), 最后包 try/catch 防刷新逻辑本身出错
		try {
			if (typeof console.clash === 'function') { try { console.clash("sangong-onRefrush", SGModel.getRoomData ? SGModel.getRoomData() : null); } catch(_) {} }
			console.log('[SGMainDialog.onRefrush] trigger ReConnectSuccess refresh, roomID=', SGModel.getRoomID ? SGModel.getRoomID() : null);
		} catch(e) {
			console.warn('[SGMainDialog.onRefrush] log err:', e && e.message ? e.message : e);
		}
		try {
			this._doReconnect();
		} catch(e) {
			console.warn('[SGMainDialog.onRefrush] refresh failed:', e && e.message ? e.message : e);
			// 刷新失败兜底: 直接通知 GET_ROOM_SCENE_INFO_PUSH 重画 UI
			try {
				roomAPI.roomMessageNotify(RoomProto.getRoomSceneInfoNotify());
			} catch(_) {}
		}
	},

	setHeadAndCard: function () {
		let chairCount = SGModel.getGameRule().maxPlayerCount;
		let headPosArray = [cc.v2(-586, -293), cc.v2(606, -40), cc.v2(561, 141), cc.v2(199, 261), cc.v2(-37, 303), cc.v2(-261, 262), cc.v2(-568, 141), cc.v2(-605, -37)];
		let cardPosArray = [cc.v2(41, -279), cc.v2(416, -88), cc.v2(373, 92), cc.v2(166, 112), cc.v2(-42, 154), cc.v2(-275, 116), cc.v2(-470, 92), cc.v2(-508, -85)];
		let choosedArray = [1, 2, 3, 4, 5, 6, 7, 8];
		if (chairCount == 6) {
			headPosArray = [cc.v2(-586, -293), cc.v2(606, -14), cc.v2(310, 248), cc.v2(-37, 303), cc.v2(-359, 249), cc.v2(-605, -11)];
			cardPosArray = [cc.v2(41, -279), cc.v2(416, -62), cc.v2(277, 99), cc.v2(-42, 154), cc.v2(-355, 103), cc.v2(-508, -59)];
			choosedArray = [1, 2, 4, 5, 6, 8];
		}
		else if (chairCount == 10) {
			headPosArray = [cc.v2(-586, -293), cc.v2(606, -99), cc.v2(606, 29), cc.v2(561, 161), cc.v2(199, 261), cc.v2(-37, 303), cc.v2(-261, 262), cc.v2(-568, 165), cc.v2(-605, 32), cc.v2(-605, -100)];
			cardPosArray = [cc.v2(41, -279), cc.v2(416, -147), cc.v2(416, -19), cc.v2(373, 112), cc.v2(166, 112), cc.v2(-42, 154), cc.v2(-257, 116), cc.v2(-470, 116), cc.v2(-508, -16), cc.v2(-508, -148)];
			choosedArray = [1, 9, 2, 3, 4, 5, 6, 7, 8, 10];
		}
		headPosArray = this.fitIphone(headPosArray);
		cardPosArray = this.fitIphone(cardPosArray);
		for (let i = 0; i < chairCount; ++i) {
			let headNode = this.node.getChildByName('Head'+choosedArray[i]);
			let cardsNode = this.node.getChildByName('Cards'+choosedArray[i]);
			if (i > 0) {
				headNode.setPosition(headPosArray[i]);
				cardsNode.setPosition(cardPosArray[i]);
			}
			this.headNodeArray.push(headNode);
			headNode.getComponent('SGHead').setIndex(i);
			this.addHeadClickEvent(headNode.getChildByName('msgbg'));
			this.cardsNodeArray.push(cardsNode);
			cardsNode.getComponent('SGCards').setIndex(i);
		}
		for (let i = 1; i <= 10; ++i) {
			if (choosedArray.indexOf(i) == -1) {
				let headNode = this.node.getChildByName('Head'+i);
				let cardsNode = this.node.getChildByName('Cards'+i);
				if (headNode) { headNode.destroy(); }
				if (cardsNode) { cardsNode.destroy(); }
			}
		}
	},

	// 苹果iphonex位置特殊处理
	fitIphone: function (array) {
		let designWidth = 1920;
		let designHeight = 1080;
		let visibleWidth = cc.visibleRect.width;
		let visibleHeight = cc.visibleRect.height;
		if (cc.visibleRect.width/cc.visibleRect.height > 1.8) {
			if (array.length == 6) {
				array[0] = cc.v2(-visibleWidth/2+array[0].x+designWidth/2, -visibleHeight/2+array[0].y+designHeight/2); // 左下 
				array[1] = cc.v2(visibleWidth/2-designWidth/2+array[1].x, array[1].y); // 右 
				array[2] = cc.v2(visibleWidth/2-designWidth/2+array[2].x, visibleHeight/2-designHeight/2+array[2].y); // 右上 
				array[3] = cc.v2(array[3].x, visibleHeight/2-designHeight/2+array[3].y); // 上 
				array[4] = cc.v2(-visibleWidth/2+array[4].x+designWidth/2, visibleHeight/2-designHeight/2+array[4].y); // 左上 
				array[5] = cc.v2(-visibleWidth/2+array[5].x+designWidth/2, array[5].y); // 左 
			}
			else if(array.length == 8) {
				array[0] = cc.v2(-visibleWidth/2+array[0].x+designWidth/2, -visibleHeight/2+array[0].y+designHeight/2); // 左下 
				array[1] = cc.v2(visibleWidth/2-designWidth/2+array[1].x, -visibleHeight/2+array[1].y+designHeight/2); // 右下
				array[2] = cc.v2(visibleWidth/2-designWidth/2+array[2].x, visibleHeight/2-designHeight/2+array[2].y); // 右上 
				array[3] = cc.v2(visibleWidth/2-designWidth/2+array[3].x, visibleHeight/2-designHeight/2+array[3].y); // 右上 
				array[4] = cc.v2(array[4].x, visibleHeight/2-designHeight/2+array[4].y); // 上 
				array[5] = cc.v2(-visibleWidth/2+array[5].x+designWidth/2, visibleHeight/2-designHeight/2+array[5].y); // 左上 
				array[6] = cc.v2(-visibleWidth/2+array[6].x+designWidth/2, visibleHeight/2-designHeight/2+array[6].y); // 左上 
				array[7] = cc.v2(-visibleWidth/2+array[7].x+designWidth/2, -visibleHeight/2+array[7].y+designHeight/2); // 左下
			}
			else if(array.length == 10) {
				array[0] = cc.v2(-visibleWidth/2+array[0].x+designWidth/2, -visibleHeight/2+array[0].y+designHeight/2); // 左下 
				array[1] = cc.v2(visibleWidth/2-designWidth/2+array[1].x, -visibleHeight/2+array[1].y+designHeight/2); // 右下
				array[2] = cc.v2(visibleWidth/2-designWidth/2+array[2].x, visibleHeight/2-designHeight/2+array[2].y); // 右上 
				array[3] = cc.v2(visibleWidth/2-designWidth/2+array[3].x, visibleHeight/2-designHeight/2+array[3].y); // 右上 
				array[4] = cc.v2(visibleWidth/2-designWidth/2+array[4].x, visibleHeight/2-designHeight/2+array[4].y); // 右上 
				array[5] = cc.v2(array[5].x, visibleHeight/2-designHeight/2+array[5].y); // 上 
				array[6] = cc.v2(-visibleWidth/2+array[6].x+designWidth/2, visibleHeight/2-designHeight/2+array[6].y); // 左上 
				array[7] = cc.v2(-visibleWidth/2+array[7].x+designWidth/2, visibleHeight/2-designHeight/2+array[7].y); // 左上 
				array[8] = cc.v2(-visibleWidth/2+array[8].x+designWidth/2, visibleHeight/2-designHeight/2+array[8].y); // 左上 
				array[9] = cc.v2(-visibleWidth/2+array[9].x+designWidth/2, -visibleHeight/2+array[9].y+designHeight/2); // 左下
			}
		}
		return array;
	},
});
