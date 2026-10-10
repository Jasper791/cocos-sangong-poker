/**
 * ChangeAvatarDialog - 修改玩家头像弹窗
 * 显示 10 个预设头像供玩家选择
 */
const HeadImgLoader = require('../../Utils/HeadImgLoader');

cc.Class({
    extends: cc.Component,

    properties: {
        avatarScrollView: cc.ScrollView,
        avatarContent: cc.Node,
        selectedHighlight: cc.Node,
        confirmBtn: cc.Node,
        cancelBtn: cc.Node
    },

    onLoad: function () {
        this._avatarList = [];
        this._selectedIndex = 0;
        this._avatarSpriteNodes = [];

        this._avatarList = HeadImgLoader.getAllLocalAvatars().filter(function (p) {
            return p.indexOf('Common/avatar/') === 0;
        });

        this._selectedIndex = -1;
        this._avatarSpriteNodes = [];

        this._buildAvatarList();

        // 检查当前头像, 自动选中
        let currentAvatar = Global.UserModel.avatar;
        for (let i = 0; i < this._avatarList.length; i++) {
            if (this._avatarList[i] === currentAvatar) {
                this._selectAvatar(i, false);
                break;
            }
        }
        if (this._selectedIndex < 0 && this._avatarList.length > 0) {
            this._selectAvatar(0, false);
        }
    },

    _buildAvatarList: function () {
        if (!this.avatarContent) return;

        // 清空旧内容
        this.avatarContent.removeAllChildren();

        let avatarSize = 80;
        let spacing = 15;
        let cols = 5;
        let rows = Math.ceil(this._avatarList.length / cols);
        let contentWidth = cols * (avatarSize + spacing) - spacing;
        let contentHeight = rows * (avatarSize + spacing) - spacing;
        this.avatarContent.setContentSize(contentWidth, contentHeight);

        for (let i = 0; i < this._avatarList.length; i++) {
            let avatarPath = this._avatarList[i];
            let col = i % cols;
            let row = Math.floor(i / cols);

            // 创建头像节点
            let avatarNode = new cc.Node('avatar_' + i);
            avatarNode.setAnchorPoint(0, 1);
            avatarNode.setContentSize(avatarSize, avatarSize);
            avatarNode.setPosition(col * (avatarSize + spacing), -row * (avatarSize + spacing));

            let sprite = avatarNode.addComponent(cc.Sprite);
            sprite.sizeMode = cc.Sprite.SizeMode.CUSTOM;

            // 加载头像
            HeadImgLoader.loadAndShow(sprite, avatarPath);

            // 添加选中高亮
            let highlight = new cc.Node('highlight');
            highlight.setContentSize(avatarSize + 8, avatarSize + 8);
            let highlightSprite = highlight.addComponent(cc.Sprite);
            highlightSprite.spriteFrame = null;
            highlightSprite.sizeMode = cc.Sprite.SizeMode.CUSTOM;
            highlight.active = false;
            avatarNode.addChild(highlight);
            highlight.setPosition(0, 0);

            // 点击事件
            let self = this;
            avatarNode.on(cc.Node.EventType.TOUCH_END, function () {
                self._selectAvatar(i, true);
            });

            this.avatarContent.addChild(avatarNode);
            this._avatarSpriteNodes.push({ node: avatarNode, highlight: highlight, sprite: sprite });
        }
    },

    _selectAvatar: function (index, playEffect) {
        if (index < 0 || index >= this._avatarList.length) return;

        // 隐藏其他高亮
        for (let i = 0; i < this._avatarSpriteNodes.length; i++) {
            if (this._avatarSpriteNodes[i].highlight) {
                this._avatarSpriteNodes[i].highlight.active = false;
            }
        }

        this._selectedIndex = index;

        // 显示选中高亮
        if (this._avatarSpriteNodes[index] && this._avatarSpriteNodes[index].highlight) {
            this._avatarSpriteNodes[index].highlight.active = true;
        }

        if (playEffect) {
            Global.AudioManager && Global.AudioManager.playCommonSoundClickButton
                ? Global.AudioManager.playCommonSoundClickButton()
                : null;
        }
    },

    onConfirmClick: function () {
        if (this._selectedIndex < 0) {
            Global.DialogManager.addTipDialog('请选择一个头像');
            return;
        }

        let selectedAvatar = this._avatarList[this._selectedIndex];
        let self = this;

        // 发送更新头像请求
        Global.API.hall.updateAvatarRequest(selectedAvatar, function (msg) {
            // 更新本地 UserModel
            Global.UserModel.avatar = selectedAvatar;
            // 通知 UI 刷新
            Global.MessageCallback.emitMessage('UpdateUserInfoUI');
            Global.DialogManager.addTipDialog('头像更新成功');
            Global.DialogManager.destroyDialog(self);
        }, function (err) {
            Global.DialogManager.addTipDialog('头像更新失败');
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
