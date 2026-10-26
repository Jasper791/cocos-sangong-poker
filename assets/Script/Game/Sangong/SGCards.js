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
		this.cardsNode = cc.find('cards', this.node);
		this.cardTypeNode = cc.find('typebg', this.node);
		this.cardsNodeArray = [];
		this.cardsNodePosArray = [];
		if (this.cardsNode) {
			for (let i = 1; i <= 5; i+=2) {
				let node = this.cardsNode.getChildByName('card'+i);
				if (node) {
					this.cardsNodeArray.push(node);
					this.cardsNodePosArray.push(node.getPosition());
				}
			}
			this.cardsNode.active = false;
		}
		if (this.cardTypeNode) {
			this.cardTypeNode.active = false; 
			this.cardTypeNodePos = this.cardTypeNode.getPosition();
		}

		Global.MessageCallback.addListener('RoomMessagePush', this);
		Global.MessageCallback.addListener('GameMessagePush', this);
		Global.MessageCallback.addListener('ReConnectSuccess', this);
		Global.MessageCallback.addListener('UpdateGameCardBg', this);
	},

	setIndex: function (index) {
		this.index = index;
	},

	getChairID: function () {
		let myChair = SGModel.getMyChairID();
		if (myChair == null || myChair >= SGModel.getChairCount()) {
			return this.index;
		}
		else {
			return (myChair + this.index) % SGModel.getChairCount();
		}
	},

	/* 清空本座位的手牌与牌型显示 (一局结束/下一局发牌/重连回到准备阶段时调用) */
	clearCards: function () {
		if (this.cardsNode) {
			for (let node of this.cardsNodeArray) { node.stopAllActions(); }
			this.cardsNode.active = false;
		}
		if (this.cardTypeNode) {
			this.cardTypeNode.stopAllActions();
			this.cardTypeNode.active = false;
		}
	},

	gameInit () {
		if (typeof(this.index) != 'number') { return; }
		this.clearCards();
		/* 未开局(上一局已结束/等待准备)时不再重绘上一局残留的手牌 */
		if (SGModel.getGameStatus() == SGProto.gameStatus.NONE) { return; }
		let cards = SGModel.getHandCardsByChairID(this.getChairID());
		if (cards) {
			for (let i = 0; i < this.cardsNodeArray.length; ++i) {
				this.cardsNodeArray[i].setPosition(this.cardsNodePosArray[i]);
				this.cardsNodeArray[i].setScale(1);
			}
			this.node.active = true;
			this.sendCards();
			let canShowType = true;
			for (let i = 0; i < cards.length; ++i) {
				if (cards[i] == 0) { canShowType = false; }
			}
			if (canShowType && SGModel.getShowCards(this.getChairID())) {
				this.showType();
			}
		}
	},

	messageCallbackHandler: function(router, msg) {
		if (!SGModel.getGameInited()) { return; }
		if (router === 'RoomMessagePush') {
			if(msg.type === RoomProto.GET_ROOM_SCENE_INFO_PUSH) {
				this.gameInit();
			}
			else if(msg.type === RoomProto.USER_LEAVE_ROOM_RESPONSE) {
				if(msg.data.chairID == this.getChairID()) {
					this.node.active = false;
				}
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
				this.gameInit();
			}
			else if(msg.type === RoomProto.USER_READY_PUSH) {
				if (this.node.active && msg.data.chairID == SGModel.getMyChairID()) {
					this.clearCards();
				}
			}
		}
		else if(router === 'GameMessagePush') {
			if(msg.type === SGProto.GAME_SHOW_CARDS_PUSH) {
				if (this.getChairID() == msg.data.chairID) {
					if (msg.data.cuopai) {
						/* 搓牌: 服务端仅推给本人, 显示自己的真实手牌(不显示牌型) */
						this.sendCards();
					}
					else {
						this.showType(true);
						this.sendCards();
					}
				}
			}
			else if(msg.type === SGProto.GAME_SEND_CARDS_PUSH) {
				this.sendCards(true);
			}
			else if(msg.type === SGProto.GAME_STATUS_PUSH) {
				if (msg.data.gameStatus == SGProto.gameStatus.SEND_CARDS ||
					msg.data.gameStatus == SGProto.gameStatus.NONE) {
					/* 发牌前 / 一局结束回到未开局: 清空上一局的牌和牌型 */
					this.clearCards();
				}
			}
		} 
		else if(router === 'UpdateGameCardBg') {
			this.sendCards(); 
		}
	},

	getCard0Url: function () {
		let cardbg = cc.sys.localStorage.getItem('cardBg');
		let url = 'Game/Common/card_back_0';
		if (cardbg == 'cardBg1') {
			url = 'Game/Common/card_back_0';
		}
		else if (cardbg == 'cardBg2') {
			url = 'Game/Common/card_back_1';
		}
		else if (cardbg == 'cardBg3') {
			url = 'Game/Common/card_back_2';
		}
		else if (cardbg == 'cardBg4') {
			url = 'Game/Common/card_back_3';
		}
		return url;
	},

	sendCards: function (animal) {
		let cards = SGModel.getHandCardsByChairID(this.getChairID());
		if (!cards) { return; }
		for (let i = 0; i < this.cardsNodeArray.length; ++i) {
			let url = 'Game/Cards/'+cards[i];
			if (cards[i] == 0) { url = this.getCard0Url(); }
			Global.CCHelper.updateSpriteFrame(url, this.cardsNodeArray[i].getComponent(cc.Sprite));
			this.cardsNodeArray[i].stopAllActions();
			this.cardsNodeArray[i].setPosition(this.cardsNodePosArray[i]);
		}
		this.cardsNode.active = true;
		this.node.active = true;
		if (animal) {
			let node_pos = this.node.getPosition();
			let audio_func = cc.callFunc(() => {
				Global.AudioManager.playSound('Game/Common/Audio/foldpai');
			});
			for (let i = 0; i < this.cardsNodeArray.length; ++i) {
				let card_node = this.cardsNodeArray[i];
				let card_node_pos = card_node.getPosition();
				card_node.setPosition(cc.v2(
					card_node_pos.x-node_pos.x,
					card_node_pos.y-node_pos.y
				));
				card_node.setScale(0);
				card_node.runAction(cc.sequence(
					cc.delayTime(0.1*i),
					cc.moveTo(0.2, this.cardsNodePosArray[i]),
					audio_func
				));
				card_node.runAction(cc.sequence(
					cc.delayTime(0.1*i),
					cc.scaleTo(0.2, 1)
				));
			}
		}
	},

	showTwoCards: function () {
		let cards = SGModel.getHandCardsByChairID(this.getChairID());
		if (!cards) { return; }
		for (let i = 0; i < this.cardsNodeArray.length-1; ++i) {
			Global.CCHelper.updateSpriteFrame('Game/Cards/'+cards[i], this.cardsNodeArray[i].getComponent(cc.Sprite));
		}
	},

	showType: function (animal) {
		let cards = SGModel.getHandCardsByChairID(this.getChairID());
		let user = SGModel.getUserByChairID(this.getChairID());
		let sex = (user.userInfo.sex == 0)? "":"nv/";
		if (!cards) { return; }
		if (this.getChairID() != SGModel.getMyChairID()) {
			this.sendCards();
		}
		this.cardTypeNode.active = true;
		let type = SGLogic.getCardsType(cards);
		let url = 'Game/Sangong/';
		let audio = '';
		if (type == SGProto.cardsType.BAOZI) {
			url += 'baozi';
			audio = `Game/Sangong/SGAudio/${sex}px_baoZi`;
		}
		else if (type == SGProto.cardsType.SANGONG) {
			url += 'sangong';
			audio = `Game/Sangong/SGAudio/${sex}px_sanGong`;
		}
		else {
			let gong = SGLogic.getGongCount(cards);
			let num = 0;
			for (let card of cards) {
				num = (num+SGLogic.getCardValue(card))%10;
			}
			url += ['', 'dangong', 'shuanggong'][gong];
			url += ['lingdian', 'yidian', 'erdian', 'sandian', 'sidian', 'wudian', 'liudian', 'qidian', 'badian', 'jiudian'][num];
			audio = `Game/Sangong/SGAudio/${sex}px_`+num;
		}
		let typeNode = this.cardTypeNode.getChildByName('type');
		Global.CCHelper.updateSpriteFrame(url, typeNode.getComponent(cc.Sprite), () => {
			this.cardTypeNode.width = typeNode.width*typeNode.scaleX+(this.getChairID()==SGModel.getMyChairID()? 50:25);
			this.cardTypeNode.height = typeNode.height*typeNode.scaleY;
		});
		/* this.scheduleOnce(() => {
			this.cardTypeNode.width = typeNode.width*typeNode.scaleX+(this.getChairID()==SGModel.getMyChairID()? 50:25);
		}, 0); */
		this.cardTypeNode.stopAllActions();
		this.cardTypeNode.setPosition(this.cardTypeNodePos);
		if (animal) {
			let x = this.cardTypeNodePos.x;
			let y = this.cardTypeNodePos.y;
			let offx = (this.index == 0)? 125:50;
			this.cardTypeNode.x = x+offx;
			this.cardTypeNode.stopAllActions();
			this.cardTypeNode.runAction(cc.moveTo(0.2, cc.v2(x, y)).easing(cc.easeIn(3.0)));
			if (audio.length > 0) {
				Global.AudioManager.playSound(audio);
			}
		}
	},

	onDestroy: function () {
		Global.MessageCallback.removeListener('RoomMessagePush', this);
		Global.MessageCallback.removeListener('GameMessagePush', this);
		Global.MessageCallback.removeListener('ReConnectSuccess', this);
		Global.MessageCallback.removeListener('UpdateGameCardBg', this);
	},
});
