cc.Class({
    extends: cc.Component,

    properties: {
        versionLabel: cc.Label,
        switchNode: cc.Node,
        serverName: cc.Label,
        lowFrameToggle: cc.Toggle,
        switchAccount: cc.Node,
        accountNickname: cc.Label,
        accountAvatar: cc.Sprite
    },

    onLoad: function () {
        this.versionLabel.string = Global.Constant.version;
        this.switchNode.active = Global.Constant.debug;
        this.lowFrameToggle.node.active = Global.Constant.debug;
        this.switchAccount.active = Global.Constant.switchAccountEnable;

        if (!!this.switchNode.active){
            let serverIndex = cc.sys.localStorage.getItem("SERVER_INDEX");
            serverIndex = parseInt(serverIndex || "0");
            this.updateServer(serverIndex);
        }

        Global.AudioManager.stopBgMusic();

        Global.MessageCallback.addListener('PlatformLogin', this);
    },

    onDestroy: function () {
        Global.MessageCallback.removeListener('PlatformLogin', this);
    },

    messageCallbackHandler: function(router, msg) {
        switch (router) {
            case 'PlatformLogin':
                if (Global.Enum.loginPlatform.WEI_XIN){
                    let accountData={
                        account: msg.userInfo.openid,
                        password: msg.userInfo.openid,
                        loginPlatform: Global.Enum.loginPlatform.WEI_XIN
                    };
                    let userInfo = {
                        nickname: msg.userInfo.nickname,
                        avatar: msg.userInfo.headimgurl,
                        sex: (parseInt(msg.userInfo.sex) + 1) % 2
                    };
                    Global.DialogManager.addLoadingCircle();
                    Global.LoginHelper.register(accountData, userInfo, function () {
                        accountData.nickname = Global.UserModel.nickname;
                        cc.sys.localStorage.setItem('accountDataArr', JSON.stringify([accountData]));
                        this.enterGame();
                    }.bind(this), function (data) {
                        let err = data.code;
                        if (err === Global.Code.ACCOUNT_OR_PASSWORD_ERROR){
                            Global.DialogManager.addPopDialog("帐号或密码错误，是否清除当前帐号", function () {
                                cc.sys.localStorage.setItem('accountDataArr', "");
                            }.bind(this), function () {});
                        }else{
                            Global.DialogManager.addPopDialog("登录失败，请检查网络后重试");
                        }
                    });
                }
                break;
        }
    },
    
    onBtnClk: function (event, param) {
        Global.AudioManager.playCommonSoundClickButton();
        switch (param) {
            case 'quickStart':
                this.quickLogin();
                break;
            case 'visitorLogin':
                Global.DialogManager.addLoadingCircle();
                let accountData = {
                    account: Global.Utils.randomString(16),
                    password: Global.Utils.randomString(16),
                    loginPlatform: Global.Enum.loginPlatform.ACCOUNT
                };
                Global.LoginHelper.register(accountData, null, function () {
                    accountData.nickname = Global.UserModel.nickname;
                    cc.sys.localStorage.setItem('accountDataArr', JSON.stringify([accountData]));
                    this.enterGame();
                }.bind(this), function (data) {
                    let err = data.code;
                    if (err === Global.Code.ACCOUNT_OR_PASSWORD_ERROR){
                        Global.DialogManager.addPopDialog("帐号或密码错误，是否清除当前帐号", function () {
                            cc.sys.localStorage.setItem('accountDataArr', "");
                        }.bind(this), function () {});
                    }else{
                        Global.DialogManager.addPopDialog("登录失败，请检查网络后重试");
                    }
                });
                break;
            case 'phone':
                Global.DialogManager.createDialog("UI/Account/LoginPhoneDialog");
                break;
            case 'wxLogin':
                if (!Global.Constant.simulationWXLogin){
					Global.PlatformHelper.wxLogin();
				} else{
                    // 拿实际微信号进行测试
                    let openid = "odJXljjrQuMkyvyRT8GnNMoh_1cE"; // 余
                    //let openid = "odJXljsjFWRCAETfU2qx3VGr_1QE"; // 政
                    //let openid = "odJXljpyudl629nQB501vUwscQQ4";
                    //let openid = "odJXljk41SpdEsd1xoVBpbb9vu74";
                    //let openid = "ceshi1";
                    let userInfo = null;
                    if (Global.Constant.switchAccountEnable){
                        if (!Global.wxAccountInfo){
                            Global.DialogManager.addTipDialog("请先选择微信账号");
                            return;
                        }
                        openid = hex_md5(Global.wxAccountInfo.avatar);
                        userInfo = {
                            nickname: Global.wxAccountInfo.nickname,
                            avatar: Global.wxAccountInfo.avatar,
                            sex: 1,
                            lastLoginIP: Global.Utils.getRandomNum(10, 200) + "." + Global.Utils.getRandomNum(10, 200) + "." + Global.Utils.getRandomNum(10, 200) + "." + Global.Utils.getRandomNum(10, 200)
                        }
                    } else if (Global.Constant.wxRandomAccount){
                        openid = Global.Utils.randomString(16);
                    }
                    let accountData={
                        account: openid,
                        password: openid,
                        loginPlatform: Global.Enum.loginPlatform.WEI_XIN
                    };
                    Global.LoginHelper.register(accountData, userInfo, function () {
                        accountData.nickname = Global.UserModel.nickname;
                        cc.sys.localStorage.setItem('accountDataArr', JSON.stringify([accountData]));
                        this.enterGame();
                    }.bind(this), function (data) {
                        let err = data.code;
                        if (err === Global.Code.ACCOUNT_OR_PASSWORD_ERROR){
                            Global.DialogManager.addPopDialog("帐号或密码错误，是否清除当前帐号", function () {
                                cc.sys.localStorage.setItem('accountDataArr', "");
                            }.bind(this), function () {});
                        }else{
                            Global.DialogManager.addPopDialog("登录失败，请检查网络后重试");
                        }
                    });
                }
                break;
            case "switchServer":
                this.updateServer(this.serverIndex + 1);
                break;
            case 'lowFrame':
                cc.game.setFrameRate(this.lowFrameToggle.isChecked?12:30);
                break;
            case 'switchAccount':
                Global.DialogManager.createDialog("UI/Login/WxAccountListDialog", {cb: this.updateAccountInfo.bind(this)});
                break;

            case 'walletAddress':
                this.onWalletAddressLogin();
                break;
        }
    },

    /**
     * 钱包地址签名登录
     * 流程：
     *  1. Web3WalletManager.connectWallet() 获取地址
     *  2. 请求 /walletChallenge 获取 nonce 和 message
     *  3. Web3WalletManager.signChallenge(message) 获取 signature
     *  4. 请求 /walletLogin 服务端验签 + 新老用户写入
     *  5. 登录连接器 / 进入大厅
     */
    onWalletAddressLogin: function () {
        if (typeof Global.Web3WalletManager === 'undefined' || !Global.Web3WalletManager) {
            const walletModule = require('Web3WalletManager');
            Global.Web3WalletManager = walletModule.Web3WalletManager.getInstance();
        }
        if (!Global.Web3WalletManager.isWalletAvailable()) {
            Global.DialogManager.addPopDialog("未检测到浏览器钱包扩展，请安装 MetaMask/TokenPocket 等钱包扩展后再试");
            return;
        }
        const self = this;
        Global.DialogManager.addLoadingCircle();

        const hideLoadingAndPop = function (msg) {
            Global.DialogManager.removeLoadingCircle();
            Global.DialogManager.addPopDialog(msg || "登录失败，请稍后重试");
        };

        // 1. 连接钱包
        Global.Web3WalletManager.connectWallet().then(function (address) {
            cc.log('[LoginDialog] 钱包连接成功, address=' + address);
            // 2. 获取 challenge
            Global.API.account.walletChallenge(address,
                function (resp) {
                    const msgData = resp && resp.msg ? resp.msg : {};
                    const nonce = msgData.nonce || '';
                    const challenge = msgData.message || '';
                    if (!nonce || !challenge) {
                        hideLoadingAndPop("获取签名失败");
                        return;
                    }
                    // 3. 签名
                    Global.Web3WalletManager.signChallenge(challenge).then(function (signature) {
                        cc.log('[LoginDialog] 钱包签名成功, len=' + signature.length);
                        // 4. walletLogin
                        Global.LoginHelper.walletLogin(address, signature, nonce, function (data) {
                            Global.DialogManager.removeLoadingCircle();
                            // 保存帐号到本地（可选，便于 quickLogin 复用，但钱包地址本身不代表能 password 登录，这里仅作为缓存）
                            const accountDataArr = [{account: address, password: signature, nickname: address, loginPlatform: Global.Enum.loginPlatform.ACCOUNT}];
                            cc.sys.localStorage.setItem('accountDataArr', JSON.stringify(accountDataArr));
                            self.enterGame();
                        }, function (err) {
                            let msg = "登录失败，请检查网络后重试";
                            if (err && err.code === Global.Code.WALLET_CHALLENGE_EXPIRED) {
                                msg = "钱包签名已过期，请重新点击钱包登录";
                            } else if (err && err.code === Global.Code.WALLET_SIGNATURE_MISMATCH) {
                                msg = "钱包签名校验失败，请重新签名";
                            }
                            hideLoadingAndPop(msg);
                        });
                    }).catch(function (signErr) {
                        cc.warn('[LoginDialog] 钱包签名失败:', signErr && signErr.message ? signErr.message : signErr);
                        hideLoadingAndPop("钱包签名被取消或失败，请重试");
                    });
                },
                function (fail) {
                    hideLoadingAndPop("获取签名失败，请检查网络");
                }
            );
        }).catch(function (err) {
            cc.warn('[LoginDialog] 连接钱包失败:', err && err.message ? err.message : err);
            hideLoadingAndPop("钱包连接失败或已取消，请重试");
        });
    },

    enterGame: function () {
        Global.DialogManager.createDialog('UI/Hall/HallDialog', {lastDialog: "login"}, function () {
            Global.DialogManager.destroyDialog(this);
        }.bind(this));
    },

    quickLogin: function () {
        Global.DialogManager.addLoadingCircle();
        Global.LoginHelper.quickLogin(null, true, function (err) {
            Global.DialogManager.removeLoadingCircle();
            if (!!err) {
                if (err === Global.Code.ACCOUNT_OR_PASSWORD_ERROR) {
                    Global.DialogManager.addPopDialog("帐号或密码错误，是否清除当前帐号", function () {
                        cc.sys.localStorage.setItem('accountDataArr', "");
                    }.bind(this), function () {});
                }else{
                    Global.DialogManager.addPopDialog("登录失败，请检查网络后重试");
                }
            }else{
                this.enterGame();
            }
        }.bind(this));
    },
    
    updateServer: function (serverIndex) {
        this.serverIndex = serverIndex % Global.Constant.serverAddressArr.length;
        let serverInfo = Global.Constant.serverAddressArr[this.serverIndex];
        if (!serverInfo){
            console.warn("not find server index:", this.serverIndex);
            return;
        }
        cc.sys.localStorage.setItem("SERVER_INDEX", this.serverIndex.toString());
        this.serverName.string = serverInfo.name;
        Global.Constant.gateServerAddress = serverInfo.gateServerAddress;
        // 同步更新 WS 地址配置
        if (serverInfo.wsServerAddress) {
            Global.Constant.wsServerAddress = serverInfo.wsServerAddress;
        }
        if (serverInfo.useConstantWS !== undefined) {
            Global.Constant.useConstantWS = serverInfo.useConstantWS;
        }
    },

    /**
     * 隐藏 MainScene 下的 logo 节点
     */
    _hideMainSceneLogo: function () {
        let scene = cc.director.getScene();
        if (!scene) return;
        let findAndHide = function (node) {
            if (!node) return;
            if (node.name === "logo") {
                node.active = false;
                cc.log('[LoginDialog] logo hidden');
            }
            if (node.children) {
                for (let i = 0; i < node.children.length; i++) {
                    findAndHide(node.children[i]);
                }
            }
        };
        findAndHide(scene);
    },
    
    updateAccountInfo: function () {
        if (!Global.wxAccountInfo){
            this.accountAvatar.spriteFrame = null;
            this.accountNickname.string = "未选择";
        } else{
            Global.CCHelper.updateSpriteFrame(Global.wxAccountInfo.avatar, this.accountAvatar);
            this.accountNickname.string = Global.wxAccountInfo.nickname;
        }
    }
});
