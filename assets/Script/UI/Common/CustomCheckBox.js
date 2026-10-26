// 自定义 CheckBox (多选框)
// 节点层级:
//   customCheckBox (this.node, 挂本脚本)
//     ├─ Toggle
//     │    ├─ Background
//     │    └─ checkmark
//     └─ Label
//
// 特性:
//   1. 整个根节点都可点击 (点图标、点文字、点空白处都能切换)
//   2. 根节点宽度随 图标 + 文字 自适应 (自动挂 cc.Layout)
//   3. 可像 cc.Toggle 一样在编辑器里配置 checkEvents, 回调里可以直接用 event.isChecked
//   4. 与 CustomToggole 的方法命名保持一致: ToggleState / SetState / SetString / RefreshUI

cc.Class({
    extends: cc.Component,

    properties: {
        // === 子节点引用 (可不填, 脚本自动按名查找) ===
        toggle: {
            default: null,
            type: cc.Node,
            tooltip: "子节点 Toggle, 不填则自动按名称查找 (Toggle / toggle)"
        },
        checkmark: {
            default: null,
            type: cc.Node,
            tooltip: "勾选图标 Toggle/checkmark"
        },
        label: {
            default: null,
            type: cc.Label,
            tooltip: "文字标签 Label"
        },

        // === 状态配置 ===
        isOn: {
            default: false,
            tooltip: "默认勾选状态"
        },
        interactable: {
            default: true,
            tooltip: "是否可点击; 关闭后点击无效, 整体变半透明"
        },

        // === 文字颜色 (可选) ===
        useLabelColor: {
            default: false,
            tooltip: "是否根据勾选状态切换文字颜色"
        },
        onColor: {
            default: new cc.Color(255, 255, 255),
            type: cc.Color,
            tooltip: "勾选时文字颜色 (useLabelColor 开启时生效)"
        },
        offColor: {
            default: new cc.Color(120, 120, 120),
            type: cc.Color,
            tooltip: "未勾选时文字颜色 (useLabelColor 开启时生效)"
        },

        // === 布局 ===
        spacing: {
            default: 10,
            tooltip: "图标与文字的间距"
        },
        paddingLeft: {
            default: 0,
            tooltip: "左内边距"
        },
        paddingRight: {
            default: 0,
            tooltip: "右内边距"
        },

        // === 事件 (和 cc.Toggle 的 checkEvents 用法一致) ===
        checkEvents: {
            default: [],
            type: [cc.Component.EventHandler],
            tooltip: "勾选状态变化时触发. 回调参数: (本组件, customEventData), 本组件上有 isChecked"
        },

        // 兼容 cc.Toggle 的 isChecked 读写 (回调里 event.isChecked 就靠它)
        isChecked: {
            visible: false,
            get () {
                return this.isOn;
            },
            set (value) {
                this.SetState(value);
            }
        }
    },

    onLoad () {
        // 按实际层级自动查找节点, 名字一致无需手动拖入
        if (!this.toggle) {
            this.toggle = this.node.getChildByName("Toggle") || this.node.getChildByName("toggle");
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

        // 文字宽度要随内容变化, Overflow 必须是 NONE
        if (this.label) {
            this.label.overflow = cc.Label.Overflow.NONE;
        }

        this._setupLayout();

        // 防止 Toggle/Background/checkmark 上残留的 cc.Button / cc.Toggle
        // 组件抢先截获触摸事件并 stopPropagation, 导致点击图标区域无反应
        // (点文字正常是因为 Label 节点上没有这类组件, 事件能正常冒泡到根节点)
        this._disableChildTouchComponents(this.toggle);
        this._disableChildTouchComponents(this.checkmark);

        // 整个根节点都可点击
        this.node.on(cc.Node.EventType.TOUCH_END, this.ToggleState, this);
    },

    // 关闭指定节点及其所有子节点上的 cc.Button / cc.Toggle, 避免它们拦截触摸事件
    _disableChildTouchComponents (node) {
        if (!node) { return; }
        const btn = node.getComponent(cc.Button);
        if (btn) { btn.interactable = false; }
        const tgl = node.getComponent(cc.Toggle);
        if (tgl) { tgl.interactable = false; }
        node.children.forEach((child) => this._disableChildTouchComponents(child));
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

    // 文字变化后调用, 重新计算宽度/高度
    RefreshLayout () {
        if (this.label) {
            // 强制 Label 立即计算出文字尺寸
            this.label._forceUpdateRenderData(true);
        }
        if (this._layout) {
            this._layout.updateLayout();
        }
        // 高度取图标和文字的较大值, 保证点击区域覆盖全部内容
        let h = 0;
        if (this.toggle) h = Math.max(h, this.toggle.height);
        if (this.label) h = Math.max(h, this.label.node.height);
        if (h > 0) this.node.height = h;
    },

    // 修改文字 (外部请用这个, 宽度会自适应)
    SetString (str) {
        if (this.label) {
            this.label.string = str;
            this.RefreshLayout();
        }
    },

    // 用户点击: 切换状态并通知
    ToggleState () {
        if (!this.interactable) { return; }
        this.isOn = !this.isOn;
        this.RefreshUI();
        this._notify();
    },

    // 外部设置状态. 默认不触发回调; 需要触发时 notify 传 true
    SetState (isOn, notify) {
        this.isOn = !!isOn;
        this.RefreshUI();
        if (notify) {
            this._notify();
        }
    },

    GetState () {
        return this.isOn;
    },

    // 外部设置是否可点击
    SetInteractable (value) {
        this.interactable = !!value;
        this.RefreshUI();
    },

    // 通知外部
    _notify () {
        // 代码监听: checkbox.onStateChanged = function (isOn) { ... }
        if (typeof this.onStateChanged === "function") {
            this.onStateChanged(this.isOn);
        }
        // 编辑器里配置的 checkEvents
        cc.Component.EventHandler.emitEvents(this.checkEvents, this);
    },

    // 更新界面
    RefreshUI () {
        if (this.checkmark) {
            this.checkmark.active = this.isOn;
        }
        if (this.useLabelColor && this.label) {
            this.label.node.color = this.isOn ? this.onColor : this.offColor;
        }
        this.node.opacity = this.interactable ? 255 : 128;
    }
});
