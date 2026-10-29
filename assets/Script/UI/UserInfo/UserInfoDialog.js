cc.Class({
    extends: cc.Component,

    properties: {
        avatar: cc.Sprite,
        nicknameText: cc.Label,
        idText: cc.Label,
        goldNumText: cc.Label,
        sexLabel: cc.Label,
        phoneLabel: cc.Label,
        addressLabel: cc.Label
    },

    // LIFE-CYCLE CALLBACKS:

    // onLoad () {},

    updatePlayerInfo: function () {
        this.avatar.node.active = false;
        // 使用 HeadImgLoader 加载头像 (支持本地路径和远程 URL, 含兜底回退)
        Global.CCHelper.updateAvatarFrame(Global.UserModel.avatar, this.avatar, function () {
            if (this.avatar && this.avatar.node) {
                this.avatar.node.active = true;
            }
        }.bind(this));

        this.nicknameText.string = Global.UserModel.nickname || '玩家';
        this.idText.string = Global.UserModel.uid;
        this.goldNumText.string = Global.UserModel.roomCard || 0;

        if(Global.UserModel.sex === 0){
            this.sexLabel.string = "男";
        } else{
            this.sexLabel.string = "女";
        }

           function maskWalletAddress(
            address,
            start,
            end
        ) {
            if (!address) return '';

            if (address.length <= start + end) {
                return address;
            }

            return `${address.slice(0, start)}...${address.slice(-end)}`;
        }

        this.phoneLabel.string = Global.UserModel.mobilePhone;
        this.addressLabel.string = maskWalletAddress(Global.UserModel.account,4,6);;
    },

    start () {
        this.updatePlayerInfo();
        Global.MessageCallback.addListener('UpdateUserInfoUI', this);
    },

    onDestroy () {
        Global.MessageCallback.removeListener('UpdateUserInfoUI', this);
    },

    messageCallbackHandler: function(router, msg) {
        switch (router) {
            case 'UpdateUserInfoUI':
                this.updatePlayerInfo();
                break;
        }
    },

    onBtnClk: function (event, param) {
        Global.AudioManager.playCommonSoundClickButton();
        switch (param) {
            case 'close':
                Global.DialogManager.destroyDialog(this);
                break;
            case 'changeAvatar':
                Global.DialogManager.createDialog('UserInfo/ChangeAvatarDialog');
                break;
            case 'changeNickname':
                Global.DialogManager.createDialog('UserInfo/ChangeNicknameDialog');
                break;
            case 'settings':
                Global.DialogManager.createDialog('Settings/SettingDialog');
                break;
            case 'addGold':
                Global.DialogManager.addTipDialog("暂未开启");
                break;
            case 'logout':
                Global.NetworkLogic.disconnect(false);
                Global.DialogManager.destroyAllDialog();
                Global.DialogManager.createDialog('UI/Login/LoginDialog', {logoutEvent: true});
                break;
            case 'bindPhone':
                Global.DialogManager.createDialog("UI/UserInfo/BindPhoneDialog");
                break;

        }
    },

    // update (dt) {},
});
