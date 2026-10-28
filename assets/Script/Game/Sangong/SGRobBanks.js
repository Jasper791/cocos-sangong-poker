/*
 * 抢庄
 * author: sfmy
 *
 * 修复: 进入抢庄环节只有倒计时、没有抢庄按钮面板.
 *  1) 显示条件不再依赖 userStatus 的 READY/PLAYING 位(客户端只靠 USER_READY_PUSH 本地置位, 容易丢),
 *     改为 "已入座(非旁观)且自己还没抢过" 即显示.
 *  2) 收到 GAME_BANKER_PUSH(庄家已定)时一并隐藏面板.
 *  3) 保留调试日志(DEBUG=true), 排查完可改为 false.
 *
 * 注意: 本组件所在节点在场景/预制体里必须是"激活"状态 —— Cocos 的 onLoad 要等节点首次激活才执行,
 *       若节点默认隐藏, 本脚本不会运行, 也就不会注册消息监听. onLoad 里会主动把节点置为隐藏.
 */
var SGModel           = require('./SGModel');
var SGProto           = require('./SGProto');
var RoomProto         = require('../../API/RoomProto');
var HallApi           = require('../../API/HallAPI');
var RoomAPI           = require('../../API/RoomAPI');
var RoomMessageRouter = 'game.gameHandler.roomMessageNotify';
var GameMessageRouter = 'game.gameHandler.gameMessageNotify';

var DEBUG = true;

cc.Class({
	extends: cc.Component,
	properties: {
	},

	onLoad: function () {
		if (DEBUG) { console.log('[SGRob] onLoad node=' + this.node.name); }
		this.node.active = false;
		Global.MessageCallback.addListener('RoomMessagePush', this);
		Global.MessageCallback.addListener('GameMessagePush', this);
		Global.MessageCallback.addListener('ReConnectSuccess', this);
	},

	/* 我是否应当看到抢庄面板: 已入座(非旁观) 且 自己还没抢过 */
	_canRob: function () {
		try {
			let my = SGModel.getMyChairID();
			if (my == null || my >= SGModel.getChairCount()) { return false; } /* 旁观者不显示 */
			if (!SGModel.getUserByChairID(my)) { return false; }
			if (SGModel.getRobScaleByChairID(my) != null) { return false; }    /* 已抢过(含重连恢复) */
			return true;
		} catch (e) {
			console.error('[SGRob] _canRob err', e);
			return false;
		}
	},

	/* 重连/刷新场景后根据当前状态恢复面板 */
	gameInit: function () {
		this.node.active = (SGModel.getGameStatus() == SGProto.gameStatus.ROB_BANK) && this._canRob();
		if (DEBUG) { console.log('[SGRob] gameInit status=' + SGModel.getGameStatus() + ' show=' + this.node.active); }
	},

	messageCallbackHandler: function(router, msg) {
		if (DEBUG && router === 'GameMessagePush' && msg.type === SGProto.GAME_STATUS_PUSH) {
			let my = SGModel.getMyChairID();
			let u = SGModel.getUserByChairID(my);
			console.log('[SGRob] status=' + msg.data.gameStatus + ' inited=' + SGModel.getGameInited() +
				' my=' + my + ' userStatus=' + (u && u.userStatus) +
				' playing=' + SGModel.getIsPlayingByChairID(my) + ' canRob=' + this._canRob());
		}
		if (!SGModel.getGameInited()) { return; }
		if (router === 'RoomMessagePush') {
			if (msg.type === RoomProto.GET_ROOM_SCENE_INFO_PUSH) {
				this.gameInit();
			}
		}
		else if (router === 'GameMessagePush') {
			if (msg.type === SGProto.GAME_STATUS_PUSH) {
				if (msg.data.gameStatus == SGProto.gameStatus.ROB_BANK) {
					this.node.active = this._canRob();
				}
				else {
					this.node.active = false;
				}
			}
			else if (msg.type === SGProto.GAME_ROB_BANK_PUSH) {
				if (msg.data.chairID == SGModel.getMyChairID()) {
					this.node.active = false;
				}
				/* 注意: 三公工程无 Game/Niuniu/NNAudio 抢庄语音资源, 不播放(避免加载报错) */
			}
			else if (msg.type === SGProto.GAME_BANKER_PUSH) {
				/* 庄家已定, 抢庄阶段结束 */
				this.node.active = false;
			}
		}
	},

	onButtonClick: function (event, param) {
		Global.AudioManager.playCommonSoundClickButton();
		let scale = parseInt(param);
		let sendData = SGProto.gameRobBankNotify(scale);
		Global.NetworkManager.notify(GameMessageRouter, sendData);
		this.node.active = false;
	},

	onDestroy: function () {
		Global.MessageCallback.removeListener('RoomMessagePush', this);
		Global.MessageCallback.removeListener('GameMessagePush', this);
		Global.MessageCallback.removeListener('ReConnectSuccess', this);
	},
});
