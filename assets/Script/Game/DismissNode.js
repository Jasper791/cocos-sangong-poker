var RoomProto         = require('../API/RoomProto');
var RoomMessageRouter = 'game.gameHandler.roomMessageNotify';

cc.Class({
	extends: cc.Component,
	properties: {
	},

	onLoad: function () {
		this._closed = false;
		Global.MessageCallback.addListener('RoomMessagePush', this);
		this.refrush(this.dialogParameters);
	},

	// 统一的关闭入口：幂等，只会执行一次，避免 update / 推送 / 拒绝 重复调用 destroyDialog
	closeSelf: function () {
		if (this._closed) {
			return;
		}
		this._closed = true;
		try {
			Global.DialogManager.destroyDialog('Game/DismissNode');
		} catch (e) {
			cc.warn('[DismissNode] destroyDialog failed:', e);
			// 兜底：DialogManager 找不到时，直接销毁自身节点
			if (this.node && this.node.isValid) {
				this.node.destroy();
			}
		}
	},

	refrush: function (data) {
		if (this._closed) {
			return;
		}
		console.log('data', data);
		this.tm = data.tm;
		let item = cc.find('item1', this.node);
		let layout = cc.find('Layout', this.node);
		for (let node of layout.children) {
			node.destroy();
		}
		for (let i = 0; i < data.nameArr.length; ++i) {
			if (data.nameArr[i] == null || !data.nameArr[i]) {
				continue;
			}
			let node = cc.instantiate(item);
			node.parent = layout;
			node.active = true;
			node.y = 0;

			cc.find('name', node).getComponent(cc.Label).string = data.nameArr[i] || '';
			if (data.chairIDArr[i] == null) {
				cc.find('jiesan', node).active = false;
			}
			else if (data.chairIDArr[i] == true) {
				cc.find('jiesan', node).active = true;
			}
			else {
				// 有人拒绝解散，关闭弹窗
				cc.find('jiesan', node).active = false;
				this.closeSelf();
				return;
			}
			cc.find('online', node).getComponent(cc.Label).string = data.onlineArr[i]? '在线':'离线';
			Global.CCHelper.updateSpriteFrame(data.avatarArr[i], cc.find('head', node).getComponent(cc.Sprite));
		}
		if (data.chairIDArr[this.dialogParameters.myChairID] == true) {
			cc.find('jujue', this.node).active = false;
			cc.find('tongyi', this.node).active = false;
		}
		this.scheduleOnce(() => {
			if (this._closed) {
				return;
			}
			if (layout.width >= 500) {
				cc.find('bg', this.node).width = layout.width+100;
			}
		}, 0);
	},

	messageCallbackHandler: function(router, msg) {
		if (this._closed) {
			return;
		}
		if (router === 'RoomMessagePush') {
			if(msg.type === RoomProto.ASK_FOR_DISMISS_PUSH) {
				this.refrush(msg.data);
			}
			else if(msg.type === RoomProto.ROOM_DISMISS_PUSH) {
				this.closeSelf();
			}
		}
	},

	onButtonClick: function (event, param) {
		if (this._closed) {
			return;
		}
		if (param == 'tongyi') {
			Global.NetworkManager.notify(RoomMessageRouter, RoomProto.getAskForDismissNotifyData(true));
		}
		else if (param == 'jujue') {
			Global.NetworkManager.notify(RoomMessageRouter, RoomProto.getAskForDismissNotifyData(false));
		}
	},

	onDestroy: function () {
		this._closed = true;
		Global.MessageCallback.removeListener('RoomMessagePush', this);
	},

	update: function (dt) {
		if (this._closed) {
			return;
		}
		this.tm -= dt;
		let label = cc.find('second', this.node).getComponent(cc.Label);
		label.string = Math.max(0, Math.floor(this.tm)) + '秒';
		if (this.tm < 0) {
			this.closeSelf();
		}
	},
});
