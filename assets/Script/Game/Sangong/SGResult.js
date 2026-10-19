let roomAPI           = require('../../API/RoomAPI');
var RoomProto         = require('../../API/RoomProto');
var RoomMessageRouter = 'game.gameHandler.roomMessageNotify';
var SGModel           = require('./SGModel');
var enumeration       = require('../../Constant/enumeration');

cc.Class({
	extends: cc.Component,
	properties: {
	},

	// ========== 本地工具: 对 cc.find 返回 null 做硬保护, 避免 null.getComponent() TypeError 打断整个循环 ==========
	_safeFind: function (path, root) {
		try { return cc.find(path, root); } catch (e) { return null; }
	},
	_setLabelSafe: function (node, str) {
		if (!node) { return; }
		let comp = node.getComponent(cc.Label);
		if (!comp) { comp = node.getComponent(cc.RichText); }
		if (comp) { comp.string = '' + str; }
	},
	_setActiveSafe: function (node, active) {
		if (node) {
			try { node.active = !!active; } catch (e) {}
		}
	},
	// 兼容多字段读取分数(服务端 proto 为 EndPlayerSummary.Score json:"score", 兼容上层换字段时兜底 0, 避免得分空白)
	_readScore: function (item) {
		if (!item) { return 0; }
		const candidates = ['score', 'totalScore', 'settleScore', 'gold', 'changeGold', 'winScore', 'Score'];
		for (let k = 0; k < candidates.length; ++k) {
			let v = item[candidates[k]];
			if (typeof v === 'number' && !isNaN(v)) { return v; }
			if (v === 0) { return 0; }
			let n = parseInt(v, 10);
			if (typeof n === 'number' && !isNaN(n)) { return n; }
		}
		return 0;
	},
	_readNickname: function (item) {
		if (!item) { return ''; }
		return item.nickname || item.Nickname || item.name || '';
	},
	_readUid: function (item) {
		if (!item) { return ''; }
		return (item.uid != null ? item.uid : (item.Uid != null ? item.Uid : (item.id != null ? item.id : '')));
	},
	_readAvatar: function (item) {
		if (!item) { return ''; }
		return item.avatar || item.Avatar || item.head || '';
	},

	onLoad: function () {
		try {
			this.itemNode = this._safeFind('Item', this.node);
			this.content  = this._safeFind('ScrollView/view/content', this.node);
			this.createrNode = this._safeFind('Creater', this.node);
			let btnCont = this._safeFind('ButtonContinue', this.node);
			let data = this.dialogParameters || {};
			this.init(data.result, data.winMost, data.loseMost, data.creater);
			try {
				let unionOK = SGModel.isUnionCreate();
				let curOK   = SGModel.getCurBureau() == SGModel.getMaxBureau();
				let chair   = SGModel.getMyChairID();
				let chairOK = (chair != null) && (chair >= 0) && (chair < SGModel.getChairCount());
				this._setActiveSafe(btnCont, !!(unionOK && curOK && chairOK));
			} catch (e) {
				this._setActiveSafe(btnCont, false);
			}
			try {
				if (data.hongBaoList && data.hongBaoList[SGModel.getMyChairID()] >= 0) {
					Global.DialogManager.createDialog("Game/GameHongBaoDialog", {
						score: data.hongBaoList[SGModel.getMyChairID()],
						hongBaoList: data.hongBaoList,
					});
				}
			} catch (e) {
				console.warn('[SGResult.onLoad] hongBao err:', e && e.message ? e.message : e);
			}
		} catch (err) {
			console.warn('[SGResult.onLoad] err:', err && err.message ? err.message : err);
		}
	},

	init: function (data, winMost, loseMost, creater) {
		try { console.log('[SGResult] 总结算数据: ' + Global._safeStringify(data)); } catch(e) {}
		if (!this.itemNode) {
			console.warn('[SGResult.init] Item 模板节点为空, 无法渲染玩家列表');
			return;
		}
		if (!this.content) {
			console.warn('[SGResult.init] ScrollView/view/content 节点为空, 无法挂载玩家条目');
			return;
		}
		if (!Array.isArray(data)) {
			console.warn('[SGResult.init] result 非数组, 降级为空列表; raw=' + (typeof data));
			data = [];
		}
		for (let i = 0; i < data.length; ++i) {
			let item = data[i] || {};
			let node = null;
			try { node = cc.instantiate(this.itemNode); } catch (e) { node = null; }
			if (!node) { continue; }

			let nameNode = this._safeFind('name', node);
			let idNode   = this._safeFind('id', node);
			let headNode = this._safeFind('head', node);
			let winNode  = this._safeFind('win', node);
			let loseNode = this._safeFind('lose', node);
			let winMostNode  = this._safeFind('winmost', node);
			let loseMostNode = this._safeFind('losemost', node);

			this._setLabelSafe(nameNode, this._readNickname(item));
			this._setLabelSafe(idNode,   'ID:' + this._readUid(item));

			// ======= 得分: 多字段兼容 + 正/负/0 都必须显示, 不得空白 =======
			let score = this._readScore(item);
			if (score > 0) {
				this._setLabelSafe(winNode, '+' + score);
				this._setLabelSafe(loseNode, '');
				this._setActiveSafe(winNode,  true);
				this._setActiveSafe(loseNode, false);
			} else if (score < 0) {
				this._setLabelSafe(loseNode, '' + score);
				this._setLabelSafe(winNode,  '');
				this._setActiveSafe(loseNode, true);
				this._setActiveSafe(winNode,  false);
			} else {
				// score === 0 / undefined → 统一按负标签位置显示 "0", 保证"得分:"后必然有值不空白
				this._setLabelSafe(loseNode, '0');
				this._setLabelSafe(winNode,  '');
				this._setActiveSafe(loseNode, true);
				this._setActiveSafe(winNode,  false);
			}

			try {
				let spr = headNode ? headNode.getComponent(cc.Sprite) : null;
				if (spr) { Global.CCHelper.updateSpriteFrame(this._readAvatar(item), spr); }
			} catch (e) { /* 头像加载失败不打断其他字段 */ }

			// ======= 最大赢/输家高亮 =======
			try {
				let uid = this._readUid(item);
				if (winMost != null && loseMost != null && ('' + winMost) === ('' + loseMost)) {
					this._setActiveSafe(winMostNode,  false);
					this._setActiveSafe(loseMostNode, false);
				} else {
					this._setActiveSafe(winMostNode,  ('' + uid) === ('' + winMost));
					this._setActiveSafe(loseMostNode, ('' + uid) === ('' + loseMost));
				}
			} catch (e) {
				this._setActiveSafe(winMostNode,  false);
				this._setActiveSafe(loseMostNode, false);
			}

			node.parent = this.content;
			this._setActiveSafe(node, true);
		}

		// ======= 底部房主信息 (Creater 节点) =======
		if (creater) {
			let cName = this._safeFind('name', this.createrNode);
			let cId   = this._safeFind('id',   this.createrNode);
			let cHead = this._safeFind('head', this.createrNode);
			this._setLabelSafe(cName, this._readNickname(creater));
			this._setLabelSafe(cId,   this._readUid(creater));
			try {
				let spr = cHead ? cHead.getComponent(cc.Sprite) : null;
				if (spr) { Global.CCHelper.updateSpriteFrame(this._readAvatar(creater), spr); }
			} catch (e) { /* ignore */ }
			this._setActiveSafe(this.createrNode, true);
		} else {
			this._setActiveSafe(this.createrNode, false);
		}
	},

	onButtonClick: function (event, param) {
		try { Global.AudioManager.playCommonSoundClickButton(); } catch(e) {}
		if (param == 'back') {
			// ======= 防重复点击: 防止网络慢时连点触发多次回大厅 =======
			if (this._backTriggered) { return; }
			this._backTriggered = true;
			try {
				// 1. 先显式发"退房通知"给服务端:
				//    - 409 总结算后房间仍在 (服务端不解散房间), 必须显式 leave, 否则 HallDialog 重进房间/公会时仍被视为"在房内"
				//    - 公会房主已解散 (UNION_OWNER_DISMISS) 的情况, 继续发 leave 通常无害, 服务端对"不在房间"的 leave 会 ack, 这里统一走一次保证本地状态干净
				try {
					// 始终发送 leave, 不再用本地 isInRoom() 判断: 原写法在 UserModel 缺失 / isInRoom 不是函数 / 本地 roomID 已被清零时,
					// 都会被误判为"已离开"而跳过, 但服务端房间仍在 (总结算后不解散). leave 对"不在房间"是幂等的, 多发无害.
					try { console.log('[SGResult.back] send leave, local roomID=' + (Global.UserModel ? Global.UserModel.roomID : 'n/a')); } catch(_e) {}
					Global.NetworkManager.notify(RoomMessageRouter, RoomProto.userLeaveRoomNotify());
				} catch (e) {
					console.warn('[SGResult.back] userLeaveRoomNotify err:', e && e.message ? e.message : e);
				}

				// 2. 关闭总结算弹窗本身 (先关, 避免"视觉上没关"被当成无反应)
				try { Global.DialogManager.destroyDialog('Game/Sangong/SGResult'); } catch(e) {}

				// 3. 统一返回大厅:
				//    - enterHall = SGMainDialog.enterHall.bind(this), 内部会:
				//        a. 再兜底发一次 leaveRoom (HallDialog)
				//        b. destroyDialog('Game/Sangong/SGMainDialog') 清理房间 UI
				//        c. 按 isUnionCreate 决定 createDialog(UI/Union/UnionMain/UnionMainDialog) 或 UI/Hall/HallDialog
				//    - 所以这里 **不要提前 SGModel.onDestroy()**, enterHall 内部需要 SGModel.getRoomCreator() 判联合, 提前 destroy 会让 isUnionCreate=false 走错分支.
				//    - SGModel.onDestroy() 会在 SGMainDialog.onDestroy() 里被再次调用 (幂等), 这里调用只为 SGModel._listeners / GameMessagePush 监听器提前释放, 必须放在 enterHall 之后.
				let ok = false;
				try {
					console.log('[SGResult.back] typeof enterHall = ' + typeof (this.dialogParameters && this.dialogParameters.enterHall));
					if (this.dialogParameters && typeof this.dialogParameters.enterHall === 'function') {
						// 与"正常退出"一致: 发 leave 后等服务端 USER_LEAVE_ROOM_PUSH, 由 SGMainDialog 的推送处理调用 enterHall.
						// 原来是发完 leave 立刻同步 enterHall, 服务端尚未处理完离房, 大厅加载时可能被旧房间拉回.
						// 超时兜底 1.5s: 推送没来 (如服务端只回 RESPONSE) 也会主动 enterHall; enterHall 自带幂等守卫, 重复调用无害.
						var _enterHall = this.dialogParameters.enterHall;
						try { Global.DialogManager.addLoadingCircle(); } catch(_e) {}
						setTimeout(function () {
							console.log('[SGResult.back] wait timeout -> enterHall');
							try { _enterHall(); } catch (e) { console.warn('[SGResult.back] deferred enterHall err:', e && e.message ? e.message : e); }
						}, 1500);
						ok = true;
					}
				} catch (e) {
					console.warn('[SGResult.back] dialogParameters.enterHall err:', e && e.message ? e.message : e);
					ok = false;
				}

				// 4. fallback: dialogParameters.enterHall 丢失/报错时, 直接用 DialogManager 保底开 HallDialog, 并清理 SGMainDialog
				if (!ok) {
					// ===== fallback 分支也必须清 UserModel.roomID: 否则同 enterHall 主路径的根因, 下次创房会报错 =====
					try {
						if (Global.UserModel) {
							Global.UserModel.roomID = 0;
							try { Global.UserModel.setProperties({roomID: 0}); } catch(_e) {}
						}
					} catch(_e) {
						console.warn('[SGResult.back] fallback clear UserModel.roomID err:', _e && _e.message ? _e.message : _e);
					}
					try { Global.DialogManager.destroyDialog('Game/Sangong/SGMainDialog'); } catch(e) {}
					try {
						Global.DialogManager.removeLoadingCircle();
					} catch(e) {}
					try {
						var roomCreatorInfo = null;
						var isUnionCreate = false;
						try {
							if (SGModel && typeof SGModel.getRoomCreator === 'function') {
								roomCreatorInfo = SGModel.getRoomCreator();
							}
							isUnionCreate = !!(roomCreatorInfo && roomCreatorInfo.creatorType == enumeration.roomCreatorType.UNION_CREATE);
						} catch(e) {}
						if (isUnionCreate) {
							var unionID = null;
							try { unionID = roomCreatorInfo && roomCreatorInfo.unionID; } catch(e) {}
							// 联合创建: 返回公会主界面, 同时销毁除公会外的所有残留弹窗 (游戏/结算等)
							Global.DialogManager.createDialog('UI/Union/UnionMain/UnionMainDialog', {unionID: unionID}, function () {
								try { Global.DialogManager.destroyAllDialog(['UI/Union/UnionMain/UnionMainDialog']); } catch(_){}
							});
						} else {
							// 普通房间: 返回 HallDialog 同时销毁除 HallDialog 外的所有残留弹窗 (游戏/结算等)
							Global.DialogManager.createDialog('UI/Hall/HallDialog', null, function () {
								try { Global.DialogManager.destroyAllDialog(['UI/Hall/HallDialog']); } catch(_){}
							});
						}
					} catch (e2) {
						console.warn('[SGResult.back] fallback createHall err:', e2 && e2.message ? e2.message : e2);
					}
				}

				// 5. 不在这里提前 SGModel.onDestroy(): SGMainDialog.onDestroy() 本来就会调用 (幂等).
				//    enterHall 内部若有异步步骤 (等 leave 响应 / createDialog 回调), 同步 destroy 会清掉它依赖的状态和监听, 导致走不到大厅.
			} catch (outerErr) {
				console.warn('[SGResult.back] outer err:', outerErr && outerErr.message ? outerErr.message : outerErr);
				// 最差保底: 不管报错直接开 HallDialog, 保证玩家一定能看到大厅
				//   → 最差保底也清 roomID, 避免下一次创房仍然失败
				try {
					if (Global.UserModel) {
						Global.UserModel.roomID = 0;
						try { Global.UserModel.setProperties({roomID: 0}); } catch(_e) {}
					}
				} catch(_e) {}
				try {
					Global.DialogManager.removeLoadingCircle();
					Global.DialogManager.destroyDialog('Game/Sangong/SGMainDialog');
					Global.DialogManager.createDialog('UI/Hall/HallDialog');
				} catch(_){}
			}
		}
		else if(param == 'share') {
			try {
				let imgPath = Global.CCHelper.capScreen(this.node);
				Global.PlatformHelper.wxShareImg(imgPath, 0);
			} catch(e) { console.warn('[SGResult.share] err:', e && e.message ? e.message : e); }
		}
		else if(param == 'continue') {
			if (this._backTriggered) { return; }
			try { Global.DialogManager.destroyDialog('Game/Sangong/SGResult'); } catch(e) {}
			try { roomAPI.roomMessageNotify(RoomProto.getRoomSceneInfoNotify()); } catch(e) {
				console.warn('[SGResult.continue] err:', e && e.message ? e.message : e);
			}
		}
	},

	onDestroy: function () {
	},
});

