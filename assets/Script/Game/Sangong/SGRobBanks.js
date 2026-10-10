/*
 * 抢庄
 * author: sfmy
 */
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
		this.node.active = false;
		Global.MessageCallback.addListener('RoomMessagePush', this);
		Global.MessageCallback.addListener('GameMessagePush', this);
		Global.MessageCallback.addListener('ReConnectSuccess', this);
	},

	gameInit: function () {
		if (SGModel.getGameStatus() == SGProto.gameStatus.ROB_BANK && SGModel.getRobScaleByChairID(SGModel.getMyChairID()) == null && SGModel.getIsPlayingByChairID(SGModel.getMyChairID())) {
			this.node.active = true;
		}
		else {
			this.node.active = false;
		}
	},

	messageCallbackHandler: function(router, msg) {
		if (!SGModel.getGameInited()) { return; }
		if (router === 'RoomMessagePush') {
			if(msg.type === RoomProto.GET_ROOM_SCENE_INFO_PUSH) {
				this.gameInit();
			}
		}
		else if(router === 'GameMessagePush') {
			if(msg.type === SGProto.GAME_STATUS_PUSH) {
				if (msg.data.gameStatus == SGProto.gameStatus.ROB_BANK) {
					this.node.active = SGModel.getIsPlayingByChairID(SGModel.getMyChairID());
				}
				else {
					this.node.active = false;
				}
			}
			else if(msg.type === SGProto.GAME_ROB_BANK_PUSH) {
				if (msg.data.chairID == SGModel.getMyChairID()) {
					this.node.active = false;
				}
				/* 注意: 三公工程无 Game/Niuniu/NNAudio 抢庄语音资源, 不播放(避免加载报错) */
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
