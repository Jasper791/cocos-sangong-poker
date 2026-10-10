var SGModel           = require('./SGModel');
var SGProto           = require('./SGProto');
var RoomProto         = require('../../API/RoomProto');
var RoomMessageRouter = 'game.gameHandler.roomMessageNotify';
var GameMessageRouter = 'game.gameHandler.gameMessageNotify';

cc.Class({
	extends: cc.Component,
	properties: {
		label: cc.Label,
	},

	onLoad: function () {
		this.node.active = false;
		console.log('[SGClock] onLoad, node=' + this.node.name);
		Global.MessageCallback.addListener('RoomMessagePush', this);
		Global.MessageCallback.addListener('GameMessagePush', this);
		Global.MessageCallback.addListener('ReConnectSuccess', this);
	},

	gameInit: function () {
		let tick = SGModel.getTick();
		this.node.active = (tick > 0);
		console.log('[SGClock] gameInit, tick=' + tick + ' -> active=' + this.node.active);
	},

	messageCallbackHandler: function(router, msg) {
		if (!SGModel.getGameInited()) { return; }
		if (router === 'RoomMessagePush') {
			if(msg.type === RoomProto.GET_ROOM_SCENE_INFO_PUSH) {
				this.gameInit();
			}
		}
		if(router === 'GameMessagePush') {
			if(msg.type === SGProto.GAME_STATUS_PUSH) {
				/* 兜底: 若消息分发时序导致 SGModel.tick 未更新, 直接用推送数据复位 */
				let pushTick = (msg.data && msg.data.tick) || 0;
				if (SGModel.getTick() <= 0 && pushTick > 0) { SGModel.setTick(pushTick); }
				this.node.active = (SGModel.getTick() > 0);
				console.log('[SGClock] GAME_STATUS_PUSH status=' + msg.data.gameStatus + ' tick=' + SGModel.getTick() + ' -> active=' + this.node.active);
			}
		}
	},

	onDestroy: function () {
		Global.MessageCallback.removeListener('RoomMessagePush', this);
		Global.MessageCallback.removeListener('GameMessagePush', this);
		Global.MessageCallback.removeListener('ReConnectSuccess', this);
	},

	update: function (dt) {
		if (SGModel.isDismissing()) { return; }
		let tick = Math.floor(SGModel.getTick());
		if (tick > 0) {
			this.node.active = true;
			if (this.label) {
				this.label.string = ((tick <= 9)? '0'+tick:tick);
			}
			SGModel.subTick(dt);
			let curTick = Math.floor(SGModel.getTick());
			if (curTick <= 3 && tick != curTick) {
				Global.AudioManager.playSound('Game/Common/Audio/daojishi1');
			}
		}
		else {
			this.node.active = false;
			this.unschedule(this.clock);
		}
	},
});
