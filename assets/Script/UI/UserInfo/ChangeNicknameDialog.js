/**
 * ChangeNicknameDialog - 修改玩家昵称弹窗
 * 玩家可以修改自己的昵称 (1-20 字符)
 */

cc.Class({
    extends: cc.Component,

    properties: {
        nicknameInput: cc.EditBox,
        confirmBtn: cc.Node,
        cancelBtn: cc.Node
    },

    onLoad: function () {
        if (this.nicknameInput) {
            this.nicknameInput.string = Global.UserModel.nickname || '';
        }
    },

    onConfirmClick: function () {
        let newNickname = '';
        if (this.nicknameInput) {
            newNickname = (this.nicknameInput.string || '').trim();
        }

        if (!newNickname) {
            Global.DialogManager.addTipDialog('昵称不能为空');
            return;
        }

        // 限制长度 20 字符
        let runes = [];
        for (let i = 0; i < newNickname.length; i++) {
            runes.push(newNickname[i]);
        }
        if (runes.length > 20) {
            Global.DialogManager.addTipDialog('昵称不能超过 20 个字符');
            return;
        }

        let self = this;
        Global.API.hall.updateNicknameRequest(newNickname, function (msg) {
            // 更新本地 UserModel
            Global.UserModel.nickname = newNickname;
            // 通知 UI 刷新
            Global.MessageCallback.emitMessage('UpdateUserInfoUI');
            Global.DialogManager.addTipDialog('昵称修改成功');
            Global.DialogManager.destroyDialog(self);
        }, function (err) {
            Global.DialogManager.addTipDialog('昵称修改失败');
        });
    },

    onCancelClick: function () {
        Global.AudioManager && Global.AudioManager.playCommonSoundClickButton
            ? Global.AudioManager.playCommonSoundClickButton()
            : null;
        Global.DialogManager.destroyDialog(this);
    },

    onBtnClk: function (event, param) {
        if (param === 'confirm') {
            this.onConfirmClick();
        } else if (param === 'cancel') {
            this.onCancelClick();
        }
    }
});
