cc.Class({
    extends: cc.Component,

    properties: {
        editBox: {
            default: null,
            type: cc.EditBox
        },

        // 如果修复后仍有重影（个别浏览器引擎没有隐藏 Label），勾选此项：
        // 编辑期间把 Label 透明度设为 0，编辑结束后恢复
        hideLabelWhileEditing: {
            default: false,
            tooltip: '编辑期间隐藏 TEXT_LABEL，避免与原生 input 重影'
        }
    },

    start () {
        if (!this.editBox) {
            this.editBox = this.getComponent(cc.EditBox);
        }
        if (!this.editBox) return;

        // 确保 textLabel 已绑定（只做绑定，不改显示状态）
        if (!this.editBox.textLabel) {
            const textNode = this.node.getChildByName('TEXT_LABEL');
            if (textNode) {
                this.editBox.textLabel = textNode.getComponent(cc.Label);
            }
        }

        if (this.hideLabelWhileEditing) {
            this.editBox.node.on('editing-did-began', this.onFocus, this);
        }
        this.editBox.node.on('editing-did-ended', this.onBlur, this);
    },

    onDestroy () {
        if (this.editBox && this.editBox.node && this.editBox.node.isValid) {
            this.editBox.node.off('editing-did-began', this.onFocus, this);
            this.editBox.node.off('editing-did-ended', this.onBlur, this);
        }
    },

    onFocus () {
        const label = this.editBox && this.editBox.textLabel;
        if (label) {
            label.node.opacity = 0;
        }
    },

    onBlur () {
        // 编辑结束后再恢复显示，此时 HTML input 已移除，不会重影
        this.scheduleOnce(() => {
            const label = this.editBox && this.editBox.textLabel;
            if (!label || !label.node.isValid) return;
            label.string = this.editBox.string;
            label.node.active = true;
            label.node.opacity = 255;
            label.enabled = true;
        }, 0);
    }
});
