let SGLogic = require('./SGLogic');
let SGProto = require('./SGProto');

cc.Class({
	extends: cc.Component,
	properties: {
		itemNode: cc.Node,
		layout: cc.Node,
		bureau: cc.Label,
	},

	// 本地工具: 统一 cc.find 空防御, 避免节点丢失时 "Cannot read property 'getComponent' of null"
	_safeFind: function (name, root) {
		try { return cc.find(name, root); } catch (e) { return null; }
	},
	_setLabelSafe: function (node, str) {
		if (!node) { return; }
		var comp = node.getComponent(cc.Label);
		if (!comp) { comp = node.getComponent(cc.RichText); }
		if (comp) { comp.string = '' + (str == null ? '' : str); }
	},
	_setActiveSafe: function (node, active) {
		if (node) {
			try { node.active = !!active; } catch (e) {}
		}
	},
	_updateSpriteSafe: function (url, spr) {
		if (!spr || url == null) { return; }
		try { Global.CCHelper.updateSpriteFrame('' + url, spr); } catch(e) {}
	},

	onLoad: function () {
		this.curIndex = 0;
		var params = this.dialogParameters || {};
		this.list = Array.isArray(params.list) ? params.list : [];
		// 若服务端把扁平 BureauReview 数组 (单局) 直接塞进 list: 包一层避免 refrushLayout 里 for... 报错
		if (this.list.length > 0 && !Array.isArray(this.list[0])) { this.list = [this.list]; }
		try { console.log('[SGReview] onLoad bureaus=' + this.list.length); } catch(e) {}
		this.refrushLayout();
	},

	refrushLayout: function () {
		try {
			if (!this.list || this.list.length === 0) {
				// 无数据: 清空 layout, 避免 "bureau 1 of 0" 错误
				try {
					if (this.bureau) { this.bureau.string = '0'; }
					if (this.layout) {
						for (var j = this.layout.children.length - 1; j >= 0; --j) {
							try { this.layout.children[j].destroy(); } catch(_){}
						}
					}
				} catch(_){}
				try { Global.DialogManager.addPopDialog('暂无牌面回顾数据'); } catch(_){}
				return;
			}
			if (this.curIndex < 0) { this.curIndex = 0; }
			if (this.curIndex >= this.list.length) { this.curIndex = this.list.length - 1; }
			if (this.bureau) { this.bureau.string = '' + (this.curIndex + 1); }
			let dataArray = this.list[this.curIndex] || [];
			if (this.layout) {
				for (let i = this.layout.children.length - 1; i >= 0; --i) {
					try { this.layout.children[i].destroy(); } catch(_){}
				}
			}
			for (let i = 0; i < dataArray.length; ++i) {
				let data = dataArray[i] || {};
				let node = null;
				try { node = cc.instantiate(this.itemNode); } catch(e) { node = null; }
				if (!node) { continue; }
				node.active = true;
				try {
					let bg1 = this._safeFind('bg1', node);
					let bg2 = this._safeFind('bg2', node);
					this._setActiveSafe(bg1, (i%2 == 0));
					this._setActiveSafe(bg2, (i%2 == 1));

					var cards = Array.isArray(data.cards) ? data.cards : [];
					for (let c = 0; c < cards.length; ++c) {
						let cardNode = this._safeFind('card'+(c+1), node);
						if (!cardNode) { continue; }
						var spr = cardNode.getComponent(cc.Sprite);
						this._updateSpriteSafe('Game/Cards/'+cards[c], spr);
					}
					var typeNode = this._safeFind('cardtype', node);
					var typeSpr = typeNode ? typeNode.getComponent(cc.Sprite) : null;
					if (typeSpr) {
						try {
							var typeUrl = this.getTypeUrl(cards);
							this._updateSpriteSafe(typeUrl, typeSpr);
						} catch(err) {
							console.warn('[SGReview] getTypeUrl err:', err && err.message ? err.message : err);
						}
					}
					var stateNode = this._safeFind('state', node);
					var stateSpr = stateNode ? stateNode.getComponent(cc.Sprite) : null;
					var stateUrl = 'Game/Sangong/'+(!!data.rob ? 'qiangzhuang1':'buqiang1');
					this._updateSpriteSafe(stateUrl, stateSpr);

					var pourNode = this._safeFind('pour', node);
					var pourVal = (data.pourScore != null && !isNaN(Number(data.pourScore))) ? Number(data.pourScore) : 0;
					this._setLabelSafe(pourNode, pourVal);

					var winScore = 0;
					if (data.winScore != null && !isNaN(Number(data.winScore))) { winScore = Number(data.winScore); }
					else if (data.score != null && !isNaN(Number(data.score))) { winScore = Number(data.score); }
					var winNode  = this._safeFind('win',  node);
					var loseNode = this._safeFind('lose', node);
					if (winScore > 0) {
						this._setActiveSafe(winNode, true);
						this._setActiveSafe(loseNode, false);
						this._setLabelSafe(winNode, '+' + parseInt(winScore, 10));
						this._setLabelSafe(loseNode, '');
					} else {
						this._setActiveSafe(loseNode, true);
						this._setActiveSafe(winNode, false);
						this._setLabelSafe(loseNode, '' + parseInt(winScore, 10));
						this._setLabelSafe(winNode, '');
					}
					var avatarNode = this._safeFind('avatar', node);
					var avatarSpr = avatarNode ? avatarNode.getComponent(cc.Sprite) : null;
					this._updateSpriteSafe(data.avatar || '', avatarSpr);

					var nameNode = this._safeFind('name', node);
					this._setLabelSafe(nameNode, data.nickname || data.name || data.Nickname || '');

					var bankerNode = this._safeFind('banker', node);
					this._setActiveSafe(bankerNode, !!data.isBanker);
				} catch (rowErr) {
					console.warn('[SGReview] row render err idx='+i+' :', rowErr && rowErr.message ? rowErr.message : rowErr);
				}
				try { node.parent = this.layout; } catch(e) {
					console.warn('[SGReview] node.parent attach err:', e && e.message ? e.message : e);
				}
			}
		} catch (outer) {
			console.warn('[SGReview] refrushLayout outer err:', outer && outer.message ? outer.message : outer);
		}
	},

	onLeftClick: function () {
		try {
			if (!this.list || this.list.length === 0) { return; }
			--this.curIndex;
			if (this.curIndex < 0) {
				this.curIndex = this.list.length - 1;
			}
			this.refrushLayout();
		} catch(e) { console.warn('[SGReview] onLeft err:', e && e.message ? e.message : e); }
	},

	onRightClick: function () {
		try {
			if (!this.list || this.list.length === 0) { return; }
			++this.curIndex;
			if (this.curIndex >= this.list.length) {
				this.curIndex = 0;
			}
			this.refrushLayout();
		} catch(e) { console.warn('[SGReview] onRight err:', e && e.message ? e.message : e); }
	},

	onClose: function () {
		try { Global.DialogManager.destroyDialog('Game/Sangong/SGReview'); } catch(e) {}
	},

	getTypeUrl: function (cards) {
		if (!Array.isArray(cards) || cards.length === 0) {
			// 无手牌: 返回一个兜底图 (dangonglingdian), 避免 cc 精灵空帧
			return 'Game/Sangong/dangonglingdian';
		}
		let type = SGLogic.getCardsType(cards);
		let url = 'Game/Sangong/';
		if (type == SGProto.cardsType.BAOZI) {
			url += 'baozi';
		}
		else if (type == SGProto.cardsType.SANGONG) {
			url += 'sangong';
		}
		else {
			let gong = SGLogic.getGongCount(cards);
			let num = 0;
			for (let card of cards) {
				num = (num+SGLogic.getCardValue(card))%10;
			}
			url += ['', 'dangong', 'shuanggong'][Math.min(Math.max(gong, 0), 2)] || 'dangong';
			var numNames = ['lingdian', 'yidian', 'erdian', 'sandian', 'sidian', 'wudian', 'liudian', 'qidian', 'badian', 'jiudian'];
			url += (numNames[Math.min(Math.max(num, 0), 9)] || 'lingdian');
		}
		return url;
	},
});
