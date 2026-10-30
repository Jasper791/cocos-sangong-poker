var model       = module.exports;
var SGProto     = require('./SGProto');
var SGLogic     = require('./SGLogic');
var RoomProto   = require('../../API/RoomProto');
var enumeration = require('../../Constant/enumeration');

model.init = function() {
	console.log("SGModel init");
	Global.MessageCallback.addListener('RoomMessagePush', this);
	Global.MessageCallback.addListener('GameMessagePush', this);
};

model.getMyUid = function () {
	return this.myUid;
};

model.setEntryRoomData = function(msg) {
	/* 游戏数据,随时可恢复场景 */
	this.gameInited      = true;
	this.roomUserInfoArr = msg.roomUserInfoArr;
	this.gameRule        = msg.gameRule;
	/* 同步三公规则开关到算法层 (豹子强化/同点比花色, 与服务端 logic.go 一致) */
	SGLogic.setRule(this.gameRule);
	this.roomID          = msg.roomID;
	this.roomCreatorInfo = msg.roomCreatorInfo;

	this.gameStatus      = msg.gameData.gameStatus;
	this.gameStarted     = msg.gameData.gameStarted;
	this.tick            = msg.gameData.tick;
	this.bankerChairID   = msg.gameData.bankerChairID;
	this.pourScores      = msg.gameData.pourScores;
	/* 服务端 GameData 字段名为 robScales, 兼容旧字段 robBankScales */
	this.robBankScales   = msg.gameData.robScales || msg.gameData.robBankScales;
	this.handCards       = msg.gameData.handCards;
	this.curBureau       = msg.gameData.curBureau;
	this.maxBureau       = msg.gameData.maxBureau;
	this.chairCount      = msg.gameData.chairCount;
	this.showCards       = msg.gameData.showCards;
	this.userTrustArray  = msg.gameData.userTrustArray;
	this.result          = msg.gameData.result;
	this.curScores       = msg.gameData.curScores;
	this.askForExitArr   = null;
	this.myUid           = Global.UserModel.uid;
};

model.getRoomData = function () {
	var msg = {
		gameInited: true,
		roomUserInfoArr: this.roomUserInfoArr,
		gameRule: this.gameRule,
		roomID: this.roomID,
		roomCreatorInfo: this.roomCreatorInfo,
		gameData: {
			gameStatus: this.gameStatus,
			gameStarted: this.gameStarted,
			tick: this.tick,
			bankerChairID: this.bankerChairID,
			pourScores: this.pourScores,
			robBankScales: this.robBankScales,
			handCards: this.handCards,
			curBureau: this.curBureau,
			maxBureau: this.maxBureau,
			chairCount: this.chairCount,
			showCards: this.showCards,
			userTrustArray: this.userTrustArray,
			result: this.result,
			curScores: this.curScores,
			askForExitArr: this.askForExitArr,
			myUid: Global.UserModel.uid,
		},
	};
	return msg;
};

model.getGameInited = function () {
	return this.gameInited;
};

model.setGameInited = function (value) {
	this.gameInited = value;
};

model.getRoomCreatorChairID = function () {
	let creatorUid = this.roomCreatorInfo && this.roomCreatorInfo.uid;
	if (creatorUid == null) { return null; }
	let creatorUidStr = String(creatorUid);
	for (let user of this.roomUserInfoArr) {
		if (!user || !user.userInfo) { continue; }
		if (String(user.userInfo.uid) === creatorUidStr) {
			return user.chairID;
		}
	}
	return null;
};

model.getGameType = function () {
	return this.gameRule.gameFrameType;
};

model.getGameStarted = function () {
	return this.gameStarted;
};

model.getRoomID = function() {
	return this.roomID;
};

model.getCurBureau = function() {
	return this.curBureau;
};

model.getMaxBureau = function() {
	return this.maxBureau;
};

model.messageCallbackHandler = function(router, msg) {
	if(router === 'RoomMessagePush') {
		if(msg.type === RoomProto.GET_ROOM_SCENE_INFO_PUSH) {
			this.setEntryRoomData(msg.data);
		}
		else if(msg.type === RoomProto.OTHER_USER_ENTRY_ROOM_PUSH) {
			if(!this.gameInited) { return; }
			this.addUser(msg.data.roomUserInfo);
		}
		else if(msg.type === RoomProto.USER_LEAVE_ROOM_PUSH) {
			if(!this.gameInited) { return; }
			this.delUser(msg.data.roomUserInfo.chairID);
			if(msg.data.roomUserInfo.chairID === this.getMyChairID()) {
				// ===== 我自己离房: 立即清 UserModel.roomID, 避免 SGMainDialog.enterHall 因幂等守卫跳过而 roomID 残留 =====
				//   (典型: SGResult.back 主动 enterHall() 设置了 _enterHallTriggered, 随后服务端 USER_LEAVE_ROOM_PUSH 又到达触发 enterHall(), 被幂等守卫跳过, roomID 清理代码在 enterHall 里也会被跳过)
				try {
					if (Global && Global.UserModel) {
						Global.UserModel.roomID = 0;
						try { if (typeof Global.UserModel.setProperties === 'function') { Global.UserModel.setProperties({roomID: 0}); } } catch(_e) {}
					}
				} catch(_e) {
					console.warn('[SGModel USER_LEAVE_ROOM_PUSH] clear self roomID err:', _e && _e.message ? _e.message : _e);
				}
				this.onDestroy();
			}
		}
		else if(msg.type === RoomProto.USER_READY_PUSH) {
			if(!this.gameInited) { return; }
			this.userReady(msg.data.chairID);
		}
		else if(msg.type === RoomProto.ROOM_DISMISS_PUSH) {
			if(!this.gameInited) { return; }
			this.askForExitArr = null;
			this.roomDismissReason = msg.data.reason;
			if (msg.data.reason != enumeration.gameRoomDismissReason.BUREAU_FINISHED) {
				this.onDestroy();
			}
		}
		else if(msg.type === RoomProto.ASK_FOR_DISMISS_PUSH) {
			if(!this.gameInited) { return; }
			this.askForExitArr = msg.data.chairIDArr;
			if (msg.data.chairIDArr.indexOf(false) != -1) {
				this.askForExitArr = null;
			}
		}
		else if(msg.type === RoomProto.USER_CHANGE_SEAT_PUSH) {
			if(!this.gameInited) { return; }
			let targetUidStr = msg.data ? String(msg.data.uid) : null;
			if (targetUidStr == null) { return; }
			for (let user of this.roomUserInfoArr) {
				if (user && user.userInfo && String(user.userInfo.uid) === targetUidStr) {
					user.chairID = msg.data.toChairID;
				}
			}
		}
		else if(msg.type === RoomProto.ROOM_USER_INFO_CHANGE_PUSH) {
			if(!this.gameInited) { return; }
			let changeUidStr = msg.data && msg.data.changeInfo ? String(msg.data.changeInfo.uid) : null;
			if (changeUidStr == null) { return; }
			for (let i = 0; i < this.roomUserInfoArr.length; ++i) {
				let user = this.roomUserInfoArr[i];
				if (user && user.userInfo && String(user.userInfo.uid) === changeUidStr) {
					for (let key in msg.data.changeInfo) {
						user.userInfo[key] = msg.data.changeInfo[key];
					}
				}
			}
		}
		else if(msg.type === RoomProto.USER_OFF_LINE_PUSH) {
			if(!this.gameInited) { return; }
			let user = this.getUserByChairID(msg.data.chairID);
			if (user) {
				user.userStatus |= RoomProto.userStatusEnum.OFFLINE;
			}
		}
		else if(msg.type === RoomProto.USER_RECONNECT_PUSH) {
			// ========== 修复: 收到 412 重连推送清掉本地 OFFLINE 位, 与服务端状态保持一致 ==========
			if(!this.gameInited) { return; }
			let userR = this.getUserByChairID(msg.data.chairID);
			if (userR) {
				userR.userStatus &= ~RoomProto.userStatusEnum.OFFLINE;
			}
		}
	}
	else if(router === 'GameMessagePush') {
		if(!this.gameInited) { return; }
		if(msg.type === SGProto.GAME_BUREAU_PUSH) {
			this.curBureau = msg.data.curBureau;
		}
		else if(msg.type === SGProto.GAME_ROB_BANK_PUSH) {
			this.robBank(msg.data.chairID, msg.data.robScale);
		}
		else if(msg.type === SGProto.GAME_POUR_SCORE_PUSH) {
			this.pourScore(msg.data.chairID, msg.data.score);
		}
		else if(msg.type === SGProto.GAME_SHOW_CARDS_PUSH) {
			this.handCards[msg.data.chairID] = msg.data.cards;
			/* 搓牌(cuopai=true)仅自己可见, 不算亮牌, 不改变 showCards 状态 */
			if (!msg.data.cuopai) {
				this.showCards[msg.data.chairID] = 1;
			}
		}
		else if(msg.type === SGProto.RESOUT_CARD_PUSH) {
			this.answerResoutCardPush(msg.data.chairID, msg.data.cardArr);
		}
		else if(msg.type === SGProto.GAME_RESULT_PUSH) {
			this.result = msg.data.result.winScores;
			/* 服务端 GameResult 无 curScores 字段, 用 winScores 兜底, 避免 undefined */
			this.curScores = msg.data.result.winScores || [];
			this.tick = 0;
		}
		else if(msg.type === SGProto.GAME_TRUST_PUSH) {
			/* 托管状态以服务端推送为准, 保证托管提示和取消按钮及时同步 */
			if (msg.data && msg.data.chairID != null) {
				if (!Array.isArray(this.userTrustArray)) { this.userTrustArray = []; }
				this.userTrustArray[msg.data.chairID] = !!msg.data.trust;
			}
		}
		else if(msg.type === SGProto.GAME_STATUS_PUSH) {
			this.tick = msg.data.tick;
			this.gameStatus = msg.data.gameStatus;
			this.gameStarted = true;
			if (this.gameStatus == SGProto.gameStatus.NONE) {
				for (let user of this.roomUserInfoArr) {
					user.userStatus &= ~RoomProto.userStatusEnum.READY;
				}
				this.result = null;
				this.handCards = [null, null, null, null, null, null, null, null, null, null];
				this.robBankScales = [-1, -1, -1, -1, -1, -1, -1, -1, -1, -1];
				this.pourScores = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
				this.showCards = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
				let gameType = this.getGameType();
				if (gameType == SGProto.gameType.QIANGZHUANG || gameType == SGProto.gameType.DACHIXIAOZHUANG || gameType == SGProto.gameType.PAIDAZHUANG) {
					this.bankerChairID = null;
				}
			}
		}
		else if(msg.type === SGProto.GAME_BANKER_PUSH) {
			this.bankerChairID = msg.data.bankerChairID;
			this.robBankScales[this.bankerChairID] = msg.data.robScale;
		}
		else if(msg.type === SGProto.GAME_SEND_CARDS_PUSH) {
			this.handCards = msg.data.handCards;
		}
	}
};

model.robBank = function (chairID, scale) {
	this.robBankScales[chairID] = scale;
};

model.pourScore = function(chairID, score) {
	this.pourScores[chairID] = score;
};

model.userReady = function(chairID){
	let user = this.getUserByChairID(chairID);
	if(user) {
		user.userStatus |= RoomProto.userStatusEnum.READY;
		user.userStatus |= RoomProto.userStatusEnum.DISMISS;
	}
};

model.getGameRule = function() {
	return this.gameRule;
};

/* 玩法是否全暗(sendCardType=QUANAN): 明2暗1/明1暗2 下他人牌已可见, 搓牌无意义应禁用 */
model.isQuanAnPlay = function() {
	let rule = this.getGameRule();
	return !!rule && rule.sendCardType === SGProto.sendCardType.QUANAN;
};
model.getGameStatus = function() {
	return this.gameStatus;
};

/* 是否已有玩家点了准备(用于隐藏 copy/invite/backhall 等入场按钮) */
model.hasAnyUserReady = function () {
	let chairCount = this.getChairCount();
	for (let i = 0; i < this.roomUserInfoArr.length; ++i) {
		let user = this.roomUserInfoArr[i];
		if (user && i < chairCount && (user.userStatus & RoomProto.userStatusEnum.READY)) {
			return true;
		}
	}
	return false;
};

model.getTick = function () {
	return this.tick;
};

model.subTick = function (dt) {
	this.tick -= dt;
};

model.setTick = function (tick) {
	this.tick = tick;
};

model.onDestroy = function() {
	console.log("SGModel onDestroy");
	Global.MessageCallback.removeListener('RoomMessagePush', this);
	Global.MessageCallback.removeListener('GameMessagePush', this);

	// ========== 修复: SGModel 是 module.exports 单例(模块级缓存), 不清字段会导致第二次进入新房间时旧状态污染 ==========
	// - gameInited 若仍为 true: 会让 USER_LEAVE_ROOM_PUSH / ROOM_DISMISS_PUSH / OTHER_USER_ENTRY_ROOM_PUSH 等旧推送的 !gameInited return 守卫失效
	//   (虽然监听器已移除, 但新 SGMainDialog.onLoad 会重新 SGModel.init 加回监听器, 此时旧 gameInited=true + 旧 chairCount/roomUserInfoArr 残留会导致新房间初始化时计算错误)
	// - chairCount/maxBureau/curBureau/bankerChairID/handCards 等都要回到 undefined / 空值, 与首次加载时一致
	// - roomCreatorInfo 不清的话, 新建的普通房间可能被误判为 isUnionCreate=true (旧值残留)
	try {
		this.gameInited      = false;
		this.myUid           = Global.UserModel ? Global.UserModel.uid : undefined;
		this.myChairID       = null;
		this.roomUserInfoArr = [];
		this.gameRule        = null;
		this.roomID          = null;
		this.roomCreatorInfo = null;

		this.gameStatus      = null;
		this.gameStarted     = false;
		this.tick            = 0;
		this.bankerChairID   = null;
		this.pourScores      = [];
		this.robBankScales   = [];
		this.handCards       = [];
		this.curBureau       = 0;
		this.maxBureau       = 0;
		this.chairCount      = 0;
		this.showCards       = [];
		this.userTrustArray  = [];
		this.result          = null;
		this.curScores       = [];
		this.askForExitArr   = null;
		this.roomDismissReason = null;
	} catch (e) {
		console.warn('[SGModel.onDestroy] reset fields err:', e && e.message ? e.message : e);
	}
};

model.getBankerChairID = function () {
	return this.bankerChairID;
};

model.getChairCount = function() {
	/* return this.chairCount; */
	return this.gameRule.maxPlayerCount;
};

model.getMyChairID = function() {
	let myUidStr = String(this.myUid);
	let found = false;
	for (let user of this.roomUserInfoArr) {
		if (user && user.userInfo && String(user.userInfo.uid) === myUidStr) {
			this.myChairID = user.chairID;
			found = true;
		}
	}
	if (!found) {
		this.myChairID = null;
	}
	return this.myChairID;
};

model.getUserByChairID = function(chairID) {
	for (let user of this.roomUserInfoArr) {
		if (user.chairID == chairID) {
			return user;
		}
	}
	return null;
};

model.addUser = function(user) {
	for(var i = 0; i < this.roomUserInfoArr.length; ++i) {
		if(this.roomUserInfoArr[i].chairID === user.chairID) {
			this.roomUserInfoArr.splice(i, 1);
		}
	}
	this.roomUserInfoArr.push(user);
};

model.delUser = function(chairID) {
	for (let i = 0; i < this.roomUserInfoArr.length; ++i) {
		if (this.roomUserInfoArr[i].chairID == chairID) {
			this.roomUserInfoArr.splice(i, 1);
			break;
		}
	}
};

model.getRobScaleByChairID = function (chairID) {
	return this.robBankScales ? this.robBankScales[chairID] : undefined;
};

/* 当前玩法是否需要抢庄 */
model.isRobBankGameType = function () {
	let t = this.getGameType();
	return t == SGProto.gameType.QIANGZHUANG ||
		t == SGProto.gameType.DACHIXIAOZHUANG ||
		t == SGProto.gameType.PAIDAZHUANG;
};

/* 是否处于抢庄倒计时阶段 */
model.isRobBankStage = function () {
	return this.gameStatus == SGProto.gameStatus.ROB_BANK && this.isRobBankGameType();
};

/* 该玩家是否已选择(抢/不抢). 服务端用 -1 表示未选, 0 = 不抢, >0 = 抢的倍数; null/undefined 也视为未选 */
model.hasRobbed = function (chairID) {
	let v = this.getRobScaleByChairID(chairID);
	return v !== null && v !== undefined && v >= 0;
};

/* 我现在能否点抢庄/不抢: 抢庄阶段 + 我是座位上的局内玩家 + 还没选 */
model.canRobBank = function () {
	let cid = this.getMyChairID();
	if (cid == null || cid >= this.getChairCount()) { return false; }
	return this.isRobBankStage() && this.getIsPlayingByChairID(cid) && !this.hasRobbed(cid);
};

model.getPourScoreByChairID = function (chairID) {
	return this.pourScores[chairID];
};

model.getHandCardsByChairID = function (chairID) {
	return this.handCards[chairID] || null;
};

model.getCanPourScores = function () {
	let canPourScores = this.gameRule.canPourScores.slice();
	for (let i = 0; i < canPourScores.length; ++i) {
		canPourScores[i] *= this.gameRule.baseScore;
	}
	if (this.isUnionCreate()) {
		let maxScore = this.getMaxCanPourScore();
		while (canPourScores.length > 0 && canPourScores[canPourScores.length-1] > maxScore) {
			canPourScores.pop();
		}
		if (canPourScores.length == 0) {
			canPourScores.push(1);
		}
	}
	return canPourScores;
};

model.getMaxCanPourScore = function () {
	let maxScore;
	if (this.isUnionCreate()) {
		let user = this.getUserByChairID(this.getMyChairID());
		let score = user.userInfo.score;
		let bankerScale = 1;
		/* 最大倍率: 豹子开启时为 BAOZI(5), 版本1基准(豹子不强化)时为 SANGONG(4) */
		let scale = (this.gameRule.scaleType == SGProto.scaleType.LITTLE)? 1:
			(SGLogic.isBaoziOn()? SGProto.cardsType.BAOZI : SGProto.cardsType.SANGONG);
		let bs = (this.bankerChairID != null && this.robBankScales) ? this.robBankScales[this.bankerChairID] : null;
		if (bs != null && bs > 0) {
			bankerScale = bs;
		}
		maxScore = Math.floor(score/scale/bankerScale);
		if (this.gameRule.maxCanPourGold && maxScore > this.gameRule.maxCanPourGold*this.gameRule.baseScore) {
			maxScore = this.gameRule.maxCanPourGold*this.gameRule.baseScore;
		}
	}
	else {
		maxScore = this.gameRule.maxCanPourGold*this.gameRule.baseScore;
	}
	return maxScore || 1;
};

model.getResult = function () {
	return this.result;
};

model.getHandCards = function () {
	return this.handCards;
};

model.getIsPlayingByChairID = function (chairID) {
	let user = this.getUserByChairID(chairID);
	if (user && ((user.userStatus&RoomProto.userStatusEnum.READY) > 0 || (user.userStatus&RoomProto.userStatusEnum.PLAYING) > 0)) {
		return true;
	}
	return false;
};

model.getShowCards = function (chairID) {
	return this.showCards[chairID] == 1;
};

model.getIsBigScale = function () {
	return this.gameRule.scaleType == SGProto.scaleType.BIG;
};

model.getTrustByChairID = function (chairID) {
	return this.userTrustArray[chairID];
};

model.getCurScore = function (chairID) {
	let user = this.getUserByChairID(chairID);
	if (!user || !user.userInfo) { return 0; }
	/* 服务端旧版进房快照 Score 未填充(恒0), 回退钱包金币 Gold */
	let base = (user.userInfo.score > 0) ? user.userInfo.score : (user.userInfo.gold || 0);
	if (this.isUnionCreate()) {
		return Math.floor(base - this.pourScores[chairID]);
	}
	else {
		return Math.floor(base);
	}
};

model.getRoomCreator = function () {
	return this.roomCreatorInfo;
};

model.isUnionCreate = function () {
	return (this.roomCreatorInfo && this.roomCreatorInfo.creatorType == Global.Enum.roomCreatorType.UNION_CREATE);
};

model.getRoomDismissReason = function () {
	return this.roomDismissReason;
};

model.isDismissing = function () {
	return !!this.askForExitArr;
};

