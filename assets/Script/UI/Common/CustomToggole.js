// Learn cc.Class:
//  - https://docs.cocos.com/creator/2.4/manual/en/scripting/class.html
// Learn Attribute:
//  - https://docs.cocos.com/creator/2.4/manual/en/scripting/reference/attributes.html
// Learn life-cycle callbacks:
//  - https://docs.cocos.com/creator/2.4/manual/en/scripting/life-cycle-callbacks.html

cc.Class({
    extends: cc.Component,

    properties: {
        toggle: { default: null, type: cc.Node, tooltip: "子节点 toggle，不填则自动按名称查找" },
        checkmark: { default: null, type: cc.Node, tooltip: "勾选图标 toggle/checkmark" },
        label: { default: null, type: cc.Label, tooltip: "文字标签 Label" },

        isOn: { default: false, tooltip: "默认勾选状态" },
        onColor: { default: new cc.Color(255, 255, 255), type: cc.Color },
        offColor: { default: new cc.Color(120, 120, 120), type: cc.Color },

        spacing: { default: 10, tooltip: "图标与文字的间距" },
        paddingLeft: { default: 0, tooltip: "左内边距" },
        paddingRight: { default: 0, tooltip: "右内边距" }
    },

    onLoad () {
        if (!this.toggle) {
            this.toggle = this.node.getChildByName("toggle");
        }
        if (!this.checkmark && this.toggle) {
            this.checkmark = this.toggle.getChildByName("checkmark");
        }
        if (!this.label) {
            const labelNode = this.node.getChildByName("Label");
            if (labelNode) {
                this.label = labelNode.getComponent(cc.Label);
            }
        }

        this._setupLayout();

        // 整个根节点都可点击
        this.node.on(cc.Node.EventType.TOUCH_END, this.ToggleState, this);
    },

    start () {
        this.RefreshUI();
        this.RefreshLayout();
    },

    onDestroy () {
        this.node.off(cc.Node.EventType.TOUCH_END, this.ToggleState, this);
    },

    // 自动添加横向自适应布局
    _setupLayout () {
        let layout = this.node.getComponent(cc.Layout);
        if (!layout) {
            layout = this.node.addComponent(cc.Layout);
        }
        layout.type = cc.Layout.Type.HORIZONTAL;
        layout.resizeMode = cc.Layout.ResizeMode.CONTAINER; // 根节点宽度随子节点变化
        layout.horizontalDirection = cc.Layout.HorizontalDirection.LEFT_TO_RIGHT;
        layout.spacingX = this.spacing;
        layout.paddingLeft = this.paddingLeft;
        layout.paddingRight = this.paddingRight;
        this._layout = layout;
    },

    // 文字变化后调用，重新计算宽度/高度
    RefreshLayout () {
        if (this.label) {
            // 强制 Label 立即计算出文字尺寸
            this.label._forceUpdateRenderData(true);
        }
        if (this._layout) {
            this._layout.updateLayout();
        }
        // 高度取图标和文字的较大值，保证点击区域覆盖全部内容
        let h = 0;
        if (this.toggle) h = Math.max(h, this.toggle.height);
        if (this.label) h = Math.max(h, this.label.node.height);
        if (h > 0) this.node.height = h;
    },

    // 修改文字（外部请用这个）
    SetString (str) {
        if (this.label) {
            this.label.string = str;
            this.RefreshLayout();
        }
    },

    ToggleState () {
        this.isOn = !this.isOn;
        this.RefreshUI();
        if (typeof this.onStateChanged === "function") {
            this.onStateChanged(this.isOn);
        }
    },

    SetState (isOn) {
        this.isOn = isOn;
        this.RefreshUI();
    },

    RefreshUI () {
        if (this.checkmark) {
            this.checkmark.active = this.isOn;
        }
        // if (this.label) {
        //     this.label.node.color = this.isOn ? this.onColor : this.offColor;
        // }
    }
});
