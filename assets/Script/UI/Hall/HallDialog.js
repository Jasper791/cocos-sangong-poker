cc.Class({
    extends: cc.Component,

    properties: {
        nicknameText: cc.Label,
        headIcon: cc.Sprite,
        headFrame: cc.Sprite,
        scoreText: cc.Label,

        uidLabel: cc.Label,

        inviteBtn: cc.Node,

        maskNode: cc.Node,

        broadcastNode: cc.Node,
        broadcastWidget: cc.Prefab
    },

    /**
     * 隐藏 MainScene 下的 logo 节点
     * 进入大厅时调用，确保 logo 不会遮挡大厅界面
     */
    _hideMainSceneLogo: function () {
        let scene = cc.director.getScene();
        if (!scene) return;
        // 递归查找名为 "logo" 的节点并隐藏
        let findAndHide = function (node) {
            if (!node) return;
            if (node.name === "logo") {
                node.active = false;
                cc.log('[HallDialog] logo hidden');
            }
            if (node.children) {
                for (let i = 0; i < node.children.length; i++) {
                    findAndHide(node.children[i]);
                }
            }
        };
        findAndHide(scene);
    },

    /**
     * 切换 MainScene 下的 bg 节点图片为 common_bg
     */
    _changeMainSceneBg: function () {
        cc.log('[HallDialog] _changeMainSceneBg start');
        let bgNode = cc.find("MainScene/bg");
        cc.log('[HallDialog] bgNode:', bgNode ? 'found' : 'not found');
        if (bgNode) {
            let sprite = bgNode.getComponent(cc.Sprite);
            cc.log('[HallDialog] sprite:', sprite ? 'found' : 'not found');
            if (sprite) {
                cc.loader.loadRes("Common/common_bg", cc.SpriteFrame, function (err, spriteFrame) {
                    cc.log('[HallDialog] loadRes callback, err:', err);
                    if (err) {
                        cc.error('[HallDialog] load common_bg err:', err);
                        return;
                    }
                    if (spriteFrame && bgNode.isValid) {
                        sprite.spriteFrame = spriteFrame;
                        cc.log('[HallDialog] bg changed to common_bg SUCCESS');
                    } else {
                        cc.error('[HallDialog] spriteFrame invalid or bgNode destroyed');
                    }
                });
            }
        }
    },

    onLoad: function () {
        cc.log('[HallDialog] onLoad start');
        // 关键：进入大厅后停止尺寸检测，避免场景切换时尺寸调整干扰
        try {
            if (Global && Global.ScreenAdapter && typeof Global.ScreenAdapter.stopSizeMonitor === 'function') {
                Global.ScreenAdapter.stopSizeMonitor();
            }
        } catch (e) { cc.warn('[HallDialog] stopSizeMonitor failed:', e); }

        // 隐藏 MainScene 下的 logo 节点
        this._hideMainSceneLogo();

        // 切换 MainScene 的 bg 节点图片为 common_bg
        cc.log('[HallDialog] switching bg to common_bg...');
        var scene = cc.director.getScene();
        cc.log('[HallDialog] scene:', scene ? 'found' : 'null');
        if (scene) {
            // 在场景中递归查找 bg 节点
            var findBg = function (node) {
                if (!node) return null;
                if (node.name === 'bg') {
                    var sp = node.getComponent(cc.Sprite);
                    if (sp) return { node: node, sprite: sp };
                }
                for (var i = 0; i < node.children.length; i++) {
                    var result = findBg(node.children[i]);
                    if (result) return result;
                }
                return null;
            };
            var bgInfo = findBg(scene);
            cc.log('[HallDialog] bgInfo:', bgInfo ? 'found' : 'NOT FOUND');
            if (bgInfo) {
                cc.loader.loadRes("Common/common_bg", cc.SpriteFrame, function (err, spriteFrame) {
                    cc.log('[HallDialog] loadRes done, err:', err, 'frame:', spriteFrame ? 'OK' : 'null');
                    if (!err && spriteFrame && bgInfo.node.isValid) {
                        bgInfo.sprite.spriteFrame = spriteFrame;
                        cc.log('[HallDialog] >>> bg changed to common_bg SUCCESS <<<');
                    }
                });
            }
        }

        // 兜底：从房间返回大厅时，若解散弹窗(DismissNode)还残留，先关闭，避免压在大厅上导致 UI 异常
        try { Global.DialogManager.destroyDialog('Game/DismissNode'); } catch (e) { }

        // 适配兜底：无论 Widget / Canvas / dialogNode 出现什么尺寸偏差，
        // 第一帧都把根容器、bg_top、底部栏强制对齐到可视区。
        try { this._forceFitLayout(); } catch (e) { cc.warn('[HallDialog] onLoad _forceFitLayout failed:', e); }
        // 下一帧再跑两次：避免 Widget 在 lateUpdate 阶段又回写一次旧尺寸
        try {
            let self = this;
            setTimeout(function () { try { self._forceFitLayout(); } catch (e) { } }, 0);
            setTimeout(function () { try { self._forceFitLayout(); } catch (e) { } }, 50);
        } catch (e) { }

        //界面数据更新，填充
        Global.MessageCallback.addListener('SelfEntryRoomPush', this);
        Global.MessageCallback.addListener('UpdateUserInfoUI', this);
        Global.MessageCallback.addListener('ReConnectSuccess', this);

        // 广播组件暂时不加载，需要时再启用
        // let node = cc.instantiate(this.broadcastWidget);
        // node.parent = this.broadcastNode;

        // 播放背景音乐
        let hallMusic = cc.sys.localStorage.getItem("hallMusic");
        Global.AudioManager.startPlayBgMusic("UI/Hall/Sound/" + (hallMusic === "hallMusic2" ? "hall_bg_music2" : "hall_bg_music1"));

        this.checkJoinRoom();
        this.updatePlayerInfo();

        // 每次登录时重新获取定位信息
        if (!!this.dialogParameters && this.dialogParameters.lastDialog === 'login') {
            Global.PlatformHelper.getLocation(function (err, result) {
                if (!!err) {
                    Global.API.hall.updateUserCoordinatesRequest("", "");
                } else {
                    Global.API.hall.updateUserCoordinatesRequest(result.coordinates || "", result.location || "");
                }
            });
        }

        this.maskNode.runAction(cc.repeatForever(cc.sequence([cc.moveTo(2, cc.v2(200, -300)), cc.delayTime(2), cc.callFunc(function () {
            this.maskNode.x = -200;
            this.maskNode.y = 300;
        }.bind(this))])));

        // 防御性: 直接在 headIcon 节点运行时绑定 click, 绕过 prefab ClickEvent 的 _componentId 解析
        // (Cocos 重新导入/缓存过期时, ClickEvent._componentId 可能解析不到 HallDialog 脚本类, 导致点击无反应)
        // 改为代码层显式绑定 click → onBtnClk('head'), 不依赖 prefab 序列化的 ClickEvent
        if (this.headIcon && this.headIcon.node) {
            let headBtn = this.headIcon.node.getComponent(cc.Button);
            if (!headBtn) {
                headBtn = this.headIcon.node.addComponent(cc.Button);
                headBtn.transition = cc.Button.Transition.NONE;
            }
            // 避免重复绑定 (onLoad 可能因场景重入被调用多次)
            if (!this._headClickBound) {
                this._headClickBound = true;
                this.headIcon.node.on('click', function () {
                    Global.AudioManager.playCommonSoundClickButton();
                    Global.DialogManager.createDialog('UI/UserInfo/UserInfoDialog');
                }, this);
            }
        }
    },

    start: function () {
        try { this._forceFitLayout(); } catch (e) { cc.warn('[HallDialog] start _forceFitLayout failed:', e); }
    },

     // 每次大厅显示(首次创建、从游戏/其他界面返回)都向服务端拉一次最新房卡余额,
    // 避免创建房间/结算扣卡后, 本地 UserModel.roomCard 仍是旧值
    onEnable: function () {
        this.refreshRoomCardBalance();
    },

    onDestroy: function () {
        Global.MessageCallback.removeListener('SelfEntryRoomPush', this);
        Global.MessageCallback.removeListener('UpdateUserInfoUI', this);
        Global.MessageCallback.removeListener('ReConnectSuccess', this);
    },

    /**
     * 运行时强制适配一次：
     * 1) 根节点 contentSize = 可视尺寸；
     * 2) bg_top 贴顶（y = 根高/2 - bg_top 自身高/2）且左右贴边；
     * 3) 底部栏 贴底（y = -(根高/2 - 底部栏自身高/2)）且左右贴边；
     * 4) center（卡片父）位置重置到 (0,0)（中心），避免父容器尺寸变化后旧坐标漂移。
     *
     * 关键步骤：先把 bg_top / userInfo / bottomBar / center 四个子节点上的
     * cc.Widget.enabled 设为 false——因为 prefab 序列化时这些节点的 Widget
     * alignMode=1 (ALWAYS)，会在每帧 lateUpdate 再次按旧的 _alignFlags 重写坐标，
     * 导致我们手动 setPosition 之后下一帧就被 Widget 拉回去（比如底部栏 _alignFlags=44
     * 是 VerticalCenter，会每帧把 y 拉回 0 叠在卡片上，导致底部栏看起来消失）。
     *
     * 注意：访问全局模块必须用 Global.xxx，ScreenAdapter 本身不是全局变量，
     * 项目里统一挂在 Global.ScreenAdapter（MainScene.initGlobal 里赋值）。
     */
    _forceFitLayout: function () {
        var _disableWidget = function (n) {
            if (!n) return;
            try {
                if (typeof n.getComponent !== 'function') return;
                let w = n.getComponent(cc.Widget);
                if (w && typeof w.enabled !== 'undefined') { w.enabled = false; }
                // 也兼容旧的 _enabled 直接赋值
                if (w && typeof w._enabled !== 'undefined') { w._enabled = false; }
            } catch (e) { }
        };

        let root = this.node;
        if (!root) return;

        // 获取当前可视尺寸
        let targetW = 1920;
        let targetH = 1080;
        try {
            if (cc && cc.director && typeof cc.director.getVisibleSize === 'function') {
                let vs = cc.director.getVisibleSize();
                if (vs && vs.width > 0 && vs.height > 0) {
                    targetW = vs.width;
                    targetH = vs.height;
                }
            }
        } catch (e) { cc.warn('[HallDialog] read target size failed:', e); }

        // 0) 先禁用子节点的 Widget，避免它们每帧重写我们的坐标和尺寸
        let bgTop = (root.children && root.children[1]) ? root.children[1] : null;
        let userInfo = (root.children && root.children[2]) ? root.children[2] : null;
        let centerBox = (root.children && root.children[3]) ? root.children[3] : null;
        let bottomBar = (root.children && root.children[4]) ? root.children[4] : null;
        _disableWidget(bgTop);
        _disableWidget(userInfo);
        _disableWidget(centerBox);
        _disableWidget(bottomBar);

        // 1) 根容器尺寸（HallDialog 根的 Widget 保留启用，保证父 dialogNode 尺寸变化时根仍能自动铺满）
        try {
            if (typeof root.setContentSize === 'function') { root.setContentSize(targetW, targetH); }
            else { root.width = targetW; root.height = targetH; }
        } catch (e) { }

        let halfW = targetW * 0.5;
        let halfH = targetH * 0.5;
        let applied = { bgTopH: 0, bottomBarH: 0 };

        // 2) bg_top：本地锚默认(0.5,0.5)，y = halfH - bgTop.height/2
        if (bgTop) {
            let bh = (typeof bgTop.height === 'number') ? bgTop.height : 73;
            applied.bgTopH = bh;
            try {
                if (typeof bgTop.setContentSize === 'function') bgTop.setContentSize(targetW, bh);
                else { bgTop.width = targetW; bgTop.height = bh; }
                if (typeof bgTop.setPosition === 'function') bgTop.setPosition(0, halfH - bh * 0.5);
                else { bgTop.x = 0; bgTop.y = halfH - bh * 0.5; }
            } catch (e) { }
            // 强制 userInfo（顶栏内容区：头像+金币+ID+邀请按钮）
            if (userInfo) {
                let uh = (typeof userInfo.height === 'number') ? userInfo.height : 73;
                try {
                    if (typeof userInfo.setPosition === 'function') {
                        // x: 保持原先写死在 children[2] 上的 x（-800 左右靠左），如果读不到就设为 -halfW + 300 保证不偏出左边界
                        let ux = (typeof userInfo.x === 'number') ? userInfo.x : (-halfW + 300);
                        userInfo.setPosition(ux, halfH - uh * 0.5);
                    } else {
                        userInfo.y = halfH - uh * 0.5;
                    }
                } catch (e) { }
            }
        }

        // 3) bottomBar：本地锚默认(0.5,0.5)，y = -(halfH - barHeight/2)
        if (bottomBar) {
            let bh = (typeof bottomBar.height === 'number') ? bottomBar.height : 150;
            applied.bottomBarH = bh;
            try {
                if (typeof bottomBar.setContentSize === 'function') bottomBar.setContentSize(targetW, bh);
                else { bottomBar.width = targetW; bottomBar.height = bh; }
                if (typeof bottomBar.setPosition === 'function') bottomBar.setPosition(0, -(halfH - bh * 0.5));
                else { bottomBar.x = 0; bottomBar.y = -(halfH - bh * 0.5); }
                try { bottomBar.active = true; } catch (e) { }
            } catch (e) { }
        }

        // 4) center（卡片父）：放在根节点中心 (0,0)，避免父容器尺寸变化时它的坐标 (249,-21)
        //    在“放大后再缩小”的适配流程中偏移到非对称位置，导致卡片整体偏右下。
        if (centerBox) {
            try {
                if (typeof centerBox.setPosition === 'function') centerBox.setPosition(0, 0);
                else { centerBox.x = 0; centerBox.y = 0; }
                try { centerBox.active = true; } catch (e) { }
            } catch (e) { }
        }

        cc.log('[HallDialog] _forceFitLayout applied: size=' + targetW + 'x' + targetH);
    },

    /**
    * 向服务端拉取最新房卡余额
    * @param {boolean} isManual 是否为玩家手动点击刷新（手动时给出结果提示）
    */
    refreshRoomCardBalance: function (isManual) {
        Global.API.hall.getRoomCardBalanceRequest(function (res) {
            if (!cc.isValid(this)) { return; } // 响应回来时大厅可能已被销毁
            let balance = Global.UserModel.parseRoomCardBalance(res);
            if (isNaN(balance)) {
                console.warn('[HALL] 房卡余额响应无法解析:', res);
                if (isManual === true) { Global.DialogManager.addTipDialog("刷新失败，请稍后重试"); }
                return;
            }
            if (Number(Global.UserModel.roomCard) !== balance) {
                Global.UserModel.setProperties({ roomCard: balance });
                this.updatePlayerInfo();
                if (isManual === true) { Global.DialogManager.addTipDialog("房卡已更新：" + balance); }
            } else if (isManual === true) {
                Global.DialogManager.addTipDialog("房卡余额已是最新");
            }
        }.bind(this));
    },


    // 手动刷新（带 2 秒冷却，防止连点刷接口）
    _doManualRefresh: function () {
        if (this._refreshing) {
            Global.DialogManager.addTipDialog("刷新太频繁，请稍后再试");
            return;
        }
        this._refreshing = true;
        this.scheduleOnce(function () { this._refreshing = false; }, 2);
        this.refreshRoomCardBalance(true);
    },

    messageCallbackHandler: function (router, data) {
        switch (router) {
            case 'SelfEntryRoomPush':
                Global.GameHelper.enterGame(data.gameType, function (err, gameInfo) {
                    if (!err) {
                        Global.DialogManager.destroyAllDialog([gameInfo.gameDialog]);
                    }
                }.bind(this));
                break;
            case 'UpdateUserInfoUI':
            case 'ReConnectSuccess':
                this.updatePlayerInfo();
                break;
        }
    },

    updatePlayerInfo: function () {
        //大厅
        this.nicknameText.string = Global.UserModel.convertNickname(Global.UserModel.nickname);
        this.scoreText.string = Global.UserModel.roomCard;
        // 使用 HeadImgLoader 加载头像 (支持本地路径和远程 URL, 含兜底)
        Global.CCHelper.updateAvatarFrame(Global.UserModel.avatar, this.headIcon);
        this.uidLabel.string = "ID:" + Global.UserModel.uid;

        this.inviteBtn.active = Global.UserModel.inviteMsg.length > 0;
    },

    checkJoinRoom: function () {
        //玩家在房间
        let roomID = Global.UserModel.roomID;
        if (!!roomID) {
            // ========== 防御性清理: roomID 格式异常(负数/NaN/0/非数字)时不要发无效请求, 直接清 roomID 避免污染后续创房 ==========
            let invalid = false;
            try {
                let n = Number(roomID);
                if (isNaN(n) || !isFinite(n) || n <= 0) { invalid = true; }
            } catch (e) { invalid = true; }
            if (invalid) {
                try {
                    Global.UserModel.roomID = 0;
                    try { Global.UserModel.setProperties({ roomID: 0 }); } catch (_e) { }
                } catch (_e) { }
                return;
            }
            Global.DialogManager.addLoadingCircle(1);
            Global.API.hall.joinRoomRequest(roomID, function () { }, function (errCodeOrData) {
                // ========== 修复: 自动 join 旧房间失败(已解散/不存在)时, 必须清 UserModel.roomID ==========
                // - 如果 roomID 残留没清, 用户接下来点"创建房间"会先被服务端判 isInRoom 拒绝, 或触发第二次 joinRoom 重试报错
                // - 场景: 10局打完返回大厅, roomID 未清理, HallDialog.onLoad 就会命中这里 (enterHall 修好后这里更多是双保险, 防止其它离房路径没清 roomID)
                Global.DialogManager.removeLoadingCircle();
                try {
                    if (Global.UserModel) {
                        Global.UserModel.roomID = 0;
                        try { Global.UserModel.setProperties({ roomID: 0 }); } catch (_e) { }
                    }
                } catch (e) {
                    console.warn('[HallDialog.checkJoinRoom] clear residual roomID err:', e && e.message ? e.message : e);
                }
                // 错误提示仅在错误码非"房间不存在/已解散/不在房间"时弹，避免每次 HallDialog 开都弹扰人
                //   (这些静默失败的错误一般就是房间已过期，roomID 已清掉即可，不打扰用户)
                try {
                    let silentCodes = { '1002': true, '1003': true, '1004': true, '1005': true, '1006': true, '1007': true, '1008': true, '1009': true };
                    let codeVal = (typeof errCodeOrData === 'number') ? errCodeOrData :
                        ((errCodeOrData && typeof errCodeOrData === 'object' && errCodeOrData.code != null) ? errCodeOrData.code : null);
                    if (codeVal != null && !silentCodes[String(codeVal)]) {
                        if (Global.Code && Global.Code[codeVal]) {
                            Global.DialogManager.addTipDialog('' + Global.Code[codeVal]);
                        } else {
                            Global.DialogManager.addTipDialog('游戏错误，错误码：' + codeVal);
                        }
                    }
                } catch (_) { }
            });
        }
    },

    onBtnClk: function (event, param) {
        Global.AudioManager.playCommonSoundClickButton();
        switch (param) {
            case 'head':
                Global.DialogManager.createDialog('UI/UserInfo/UserInfoDialog');
                break;
            case 'shop':
            case 'addGold':
                Global.DialogManager.addTipDialog("暂未开启，敬请期待");
                break;
            case 'createRoom':
                Global.DialogManager.createDialog('UI/Room/CreateRoomDialog');
                break;
            case 'joinRoom':
                Global.DialogManager.createDialog('UI/Room/JoinRoomDialog');
                break;
            case 'exchangeCard':
                Global.DialogManager.createDialog('UI/Card/ExchangeCardDialog');
                break;
            case 'friends':
                Global.DialogManager.createDialog("UI/Union/UnionList/UnionListDialog");
                break;
            case 'union':
                Global.DialogManager.createDialog("UI/Union/UnionList/UnionListDialog");
                break;
            case 'settings':
                Global.DialogManager.createDialog("UI/Setting/SettingDialog", { type: "hall" });
                break;
            case 'realname':
                Global.DialogManager.createDialog("UI/UserInfo/AuthDialog");
                break;
            case 'email':
                Global.DialogManager.createDialog('UI/Mail/MailDialog');
                break;
            case 'share':
                Global.DialogManager.createDialog('UI/Share/ShareDialog');
                break;
            case 'notice':
                Global.DialogManager.createDialog('UI/Active/ActiveDialog');
                break;
            case 'inviteMsg':
                let msg = Global.UserModel.inviteMsg[0];
                if (!msg) return;
                Global.DialogManager.addPopDialog(msg.nickname + "邀请你加入" + msg.unionName + "亲友圈", function () {
                    Global.API.hall.operationInviteJoinUnionRequest(msg.uid, msg.unionID, true);
                }.bind(this), function () {
                    Global.API.hall.operationInviteJoinUnionRequest(msg.uid, msg.unionID, false);
                }.bind(this));
                break;
            case 'record':
                Global.DialogManager.createDialog('UI/Record/GameRecordDialog');
                break;
            case 'exchangeRecord':
                Global.DialogManager.createDialog('UI/Card/ExchangeRecordDialog');
                break;

            case 'refreshCard':
                this._doManualRefresh();
                break;
        }
    }
});
