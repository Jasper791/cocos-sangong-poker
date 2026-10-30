cc.Class({
    extends: cc.Component,

    properties: {
        progressMusic: cc.ProgressBar,
        sliderMusic: cc.Slider,
        progressSound: cc.ProgressBar,
        sliderSound: cc.Slider,

        hallMusicNode: cc.Node,
        unionBgNode: cc.Node,
        gameMusicNode: cc.Node,
        cardBgNode: cc.Node,
        gameBgNode: cc.Node,
        dismissBtn: cc.Button
    },

    // use this for initialization
    onLoad: function () {
        // 防止代码设置 isChecked 时触发 Toggle 回调
        this.selectMask = true;
        try {
            this._initVolume();

            let type = "game";
            if (!!this.dialogParameters) {
                type = this.dialogParameters.type || "game";
            }

            if (type === 'union') {
                this._setActive(this.unionBgNode, true);
                this._checkToggle(this.unionBgNode, 'unionBg', 'unionBg', 2);

                this._setActive(this.hallMusicNode, true);
                this._checkToggle(this.hallMusicNode, 'hallMusic', 'hallMusic', 2);
            } else if (type === 'game') {
                this._setActive(this.gameMusicNode, true);
                this._checkToggle(this.gameMusicNode, 'gameMusic', 'gameMusic', 2);

                this._setActive(this.cardBgNode, true);
                this._checkToggle(this.cardBgNode, 'cardBg', 'cardBg', 4);
                if (Global.DialogManager.isDialogExit('Game/Majiang/MJMainDialog')) {
                    this._setActive(this.cardBgNode, false);
                }

                this._setActive(this.gameBgNode, true);
                this._checkToggle(this.gameBgNode, 'gameBg', 'gameBg', 2);

                if (this.dismissBtn) {
                    this.dismissBtn.node.active = true;
                }
            } else if (type === 'hall') {
                this._setActive(this.hallMusicNode, true);
                this._checkToggle(this.hallMusicNode, 'hallMusic', 'hallMusic', 2);
            }
        } catch (e) {
            cc.error('[SettingDialog] onLoad error:', e);
        } finally {
            // 无论是否出错，都保证按钮可用
            this.selectMask = false;
        }
    },

    // 初始化音量显示
    _initVolume: function () {
        let musicVolume = parseFloat(cc.sys.localStorage.getItem('MusicVolume'));
        let soundVolume = parseFloat(cc.sys.localStorage.getItem('SoundVolume'));
        if (isNaN(musicVolume)) musicVolume = 1;
        if (isNaN(soundVolume)) soundVolume = 1;

        if (this.progressMusic) this.progressMusic.progress = musicVolume;
        if (this.sliderMusic) this.sliderMusic.progress = musicVolume;
        if (this.progressSound) this.progressSound.progress = soundVolume;
        if (this.sliderSound) this.sliderSound.progress = soundVolume;
    },

    // 安全设置节点显隐（节点未绑定时不报错）
    _setActive: function (node, active) {
        if (node) {
            node.active = active;
        } else {
            cc.warn('[SettingDialog] 节点未在预制体中绑定');
        }
    },

    // 根据本地存储勾选对应的 Toggle，默认勾选第 1 个
    // key: localStorage 键名；prefix: 值的前缀（如 'cardBg'）；count: 选项数量
    _checkToggle: function (parentNode, key, prefix, count) {
        if (!parentNode) return;
        let value = cc.sys.localStorage.getItem(key);
        let index = 1;
        for (let i = 1; i <= count; i++) {
            if (value === prefix + i) {
                index = i;
                break;
            }
        }
        let container = parentNode.getChildByName("ToggleContainer");
        if (!container) {
            cc.warn('[SettingDialog] 未找到 ToggleContainer: ' + parentNode.name);
            return;
        }
        let toggleNode = container.getChildByName("toggle" + index);
        if (!toggleNode) {
            cc.warn('[SettingDialog] 未找到 toggle' + index + ': ' + parentNode.name);
            return;
        }
        let toggle = toggleNode.getComponent(cc.Toggle);
        if (toggle) {
            toggle.isChecked = true;
        }
    },

    onBtnClk: function (event, param) {
        // 关闭按钮不受 selectMask 限制
        if (param === 'close') {
            Global.DialogManager.destroyDialog(this);
            Global.AudioManager.playCommonSoundClickButton();
            return;
        }

        if (this.selectMask) return;

        switch (param) {
            case 'music_slider':
                this.progressMusic.progress = event.progress;
                Global.AudioManager.setMusicVolume(this.progressMusic.progress);
                if (this.callback) {
                    this.callback();
                }
                break;
            case 'sound_slider':
                this.progressSound.progress = event.progress;
                Global.AudioManager.setSoundVolume(this.progressSound.progress);
                if (this.callback) {
                    this.callback();
                }
                break;
            case 'hallMusic1':
                Global.AudioManager.playCommonSoundClickButton();
                Global.AudioManager.startPlayBgMusic("UI/Hall/Sound/hall_bg_music1");
                cc.sys.localStorage.setItem('hallMusic', "hallMusic1");
                break;
            case 'hallMusic2':
                Global.AudioManager.playCommonSoundClickButton();
                Global.AudioManager.startPlayBgMusic("UI/Hall/Sound/hall_bg_music2");
                cc.sys.localStorage.setItem('hallMusic', "hallMusic2");
                break;
            case 'gameMusic1':
                Global.AudioManager.playCommonSoundClickButton();
                Global.AudioManager.startPlayBgMusic("Game/Common/Audio/game_bg_1");
                cc.sys.localStorage.setItem('gameMusic', "gameMusic1");
                break;
            case 'gameMusic2':
                Global.AudioManager.playCommonSoundClickButton();
                Global.AudioManager.startPlayBgMusic("Game/Common/Audio/game_bg_2");
                cc.sys.localStorage.setItem('gameMusic', "gameMusic2");
                break;
            case 'unionBg1':
            case 'unionBg2':
                Global.AudioManager.playCommonSoundClickButton();
                cc.sys.localStorage.setItem('unionBg', param);
                Global.MessageCallback.emitMessage("UpdateUnionBg");
                break;
            case 'gameBg1':
            case 'gameBg2':
                Global.AudioManager.playCommonSoundClickButton();
                cc.sys.localStorage.setItem('gameBg', param);
                Global.MessageCallback.emitMessage("UpdateGameBg");
                break;
            case 'cardBg1':
            case 'cardBg2':
            case 'cardBg3':
            case 'cardBg4':
                Global.AudioManager.playCommonSoundClickButton();
                cc.sys.localStorage.setItem('cardBg', param);
                Global.MessageCallback.emitMessage("UpdateGameCardBg");
                break;
            case 'exit':
                Global.DialogManager.addPopDialog("是否退出游戏", function () {
                    cc.game.end();
                }, function () { });
                break;
            case 'dismiss':
                Global.DialogManager.addPopDialog("是否解散房间", function () {
                    Global.DialogManager.destroyDialog(this);
                    Global.MessageCallback.emitMessage('SettingRequestExitGame', { skipConfirm: true });
                }.bind(this), function () { });
                break;
        }
    }
});
