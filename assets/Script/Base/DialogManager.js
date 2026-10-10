let DialogManager = module.exports = {};

DialogManager.init = function (rootNode) {
    this.rootNode = rootNode;
    // 创建dialog node
    this.dialogNode = this.rootNode.getChildByName("dialogNode");
    // 用可视区尺寸作为 UI 根容器尺寸
    // WebView 模式下: visibleSize = WebView 物理尺寸 (如 392x766)
    // 普通浏览器: visibleSize = 1920x1080 (设计分辨率)
    let visibleSize = (cc.director && typeof cc.director.getVisibleSize === 'function')
        ? cc.director.getVisibleSize()
        : { width: rootNode.width, height: rootNode.height };
    this.dialogNode.width  = visibleSize.width ;
    this.dialogNode.height = visibleSize.height;
    this.frontNode = this.rootNode.getChildByName("frontNode");
    this.frontNode.width  = visibleSize.width ;
    this.frontNode.height = visibleSize.height ;

    // 兜底：确保 dialogNode / frontNode anchor=0.5,0.5
    try {
        let ensureCenterAnchor = function (n) {
            if (!n) return;
            if (typeof n.setAnchorPoint === 'function') { n.setAnchorPoint(0.5, 0.5); }
            else if (n._anchorPoint && typeof n._anchorPoint.x === 'number') { n._anchorPoint.x = 0.5; n._anchorPoint.y = 0.5; }
        };
        ensureCenterAnchor(this.dialogNode);
        ensureCenterAnchor(this.frontNode);
    } catch (e) { cc.warn('[DialogManager] ensureCenterAnchor failed:', e); }

    this.loadedDialogPrefabs = {};
    this.createdDialogs = {};

    this.loadingCircleDialog = this.frontNode.getChildByName("LoadingCircleDialog").getComponent('LoadingCircleDialog');
    this.popDialog = this.frontNode.getChildByName("PopDialog").getComponent('PopDialog');
    this.tipDialog = this.frontNode.getChildByName("TipDialog").getComponent('TipDialog');

    Global.MessageCallback.addListener("DesignResolutionChanged", this);

    // 延时重新同步容器尺寸 - 增加重试次数和间隔
    try {
        let self = this;
        let doReSync = function (tag) {
            try {
                let vs = null;
                try { vs = cc.director.getVisibleSize(); } catch (e) {}
                if (!vs || vs.width == null || vs.height == null) { return; }
                self.updateDialogNodeSize({ width: vs.width, height: vs.height });
                cc.log('[DialogManager] (' + tag + ') re-synced container size to ' + vs.width + 'x' + vs.height);
            } catch (e) { cc.warn('[DialogManager] (' + tag + ') re-sync failed:', e); }
        };
        // 多次延时同步，确保 ScreenAdapter.setFrameSize 完成后获取正确 visibleSize
        setTimeout(function () { doReSync('t0'); }, 0);
        setTimeout(function () { doReSync('t50'); }, 50);
        setTimeout(function () { doReSync('t200'); }, 200);
        setTimeout(function () { doReSync('t500'); }, 500);
        setTimeout(function () { doReSync('t1000'); }, 1000);
    } catch (e) { cc.warn('[DialogManager] schedule re-sync failed:', e); }
};

DialogManager.messageCallbackHandler = function (route, msg) {
    if (route === "DesignResolutionChanged"){
        DialogManager.updateDialogNodeSize(msg);
    }
};

DialogManager.updateDialogNodeSize = function (size) {
    if (!size || size.width == null || size.height == null) { return; }
    this.dialogNode.width  = size.width ;
    this.dialogNode.height = size.height ;

    this.frontNode.width  = size.width ;
    this.frontNode.height = size.height ;

    if (this.createdDialogs && typeof this.createdDialogs === 'object') {
        for (let key in this.createdDialogs) {
            if (!this.createdDialogs.hasOwnProperty(key)) { continue; }
            let dialogNode = this.createdDialogs[key];
            if (!dialogNode || !dialogNode.isValid) { continue; }
            try {
                if (typeof dialogNode.setPosition === 'function') {
                    dialogNode.setPosition(0, 0);
                } else {
                    dialogNode.x = 0;
                    dialogNode.y = 0;
                }
                if (typeof dialogNode.setScale === 'function') { dialogNode.setScale(1, 1); }
                else { dialogNode.scaleX = 1; dialogNode.scaleY = 1; }
            } catch (e) {
                cc.warn('[DialogManager] recenter dialog err key=' + key, e);
            }
        }
    }
};

/**
 * 创建dialog
 * @param dialogRes dialog种类，必须与prefab和dialog对应的管理js脚本名字相同
 * @param params 创建dialog需要传入的参数
 * @param cb 创建完成的会调
 * @param dialogKey 设置特殊dialogKey，一个界面需要多次创建时所用
 */
DialogManager.createDialog = function (dialogRes, params, cb, dialogKey) {
    console.log('create dialog', dialogRes);
    let fileName = dialogRes;
    let arr = dialogRes.split('/');
    let dialogType = arr[arr.length-1];
    dialogKey = dialogKey || dialogRes;
    // 验证数据
    if (!dialogRes){
        cc.error('Create Dialog failed: dialog type is null');
        Global.Utils.invokeCallback(cb, Global.Code.FAIL);
        return;
    }
    let createdDialogs = this.createdDialogs;
    // 判定是否已创建
    let createDialog = createdDialogs[dialogKey] || null;
    if (!!createDialog){
        cc.error('Create dialog is exist');
        createDialog.zIndex += 5;
        Global.Utils.invokeCallback(cb, null, createDialog);
    }
    else{
        // 把实例化出来的 dialog node 放到 dialogNode 中心,
        // 并保证预制体自身 trs 的 (667,375) 不影响父 anchor=0.5,0.5 的居中布局
        var _recenterDialog = function (node) {
            if (!node) { return; }
            try {
                if (typeof node.setPosition === 'function') {
                    node.setPosition(0, 0);
                } else {
                    node.x = 0;
                    node.y = 0;
                }
                if (typeof node.setScale === 'function') { node.setScale(1, 1); }
                else { node.scaleX = 1; node.scaleY = 1; }
                try {
                    let parent = node.parent;
                    if (parent && typeof parent.width === 'number' && typeof parent.height === 'number') {
                        if (typeof node.setContentSize === 'function') {
                            node.setContentSize(parent.width, parent.height);
                        } else {
                            node.width = parent.width; node.height = parent.height;
                        }
                    }
                } catch (e) {}
            } catch (e) {
                cc.warn('[DialogManager._recenterDialog] err:', e);
            }
        };
        // 加载过则直接创建
        let loadedDialogPrefabs = this.loadedDialogPrefabs;
        if (!!loadedDialogPrefabs[dialogRes]){
            createDialog = cc.instantiate(loadedDialogPrefabs[dialogRes]);
            createdDialogs[dialogKey] = createDialog;
            createDialog.getComponent(dialogType).dialogParameters = params || {};
            createDialog.getComponent(dialogType).isDestroy = false;
            _recenterDialog(createDialog);
            createDialog.parent = this.dialogNode;
            // parent 设置后再 recenter 一次：因为有些 Widget 会在挂载父节点时才读取父尺寸，
            // 挂载前设置的 setContentSize 在 parent change 后可能失效。
            _recenterDialog(createDialog);
            Global.Utils.invokeCallback(cb, null, createDialog);
        }else{
            cc.loader.loadRes(fileName, function(err, data){
                if (!!err){cc.error(err);
                    Global.Utils.invokeCallback(cb, err);
                }
                else{
                    loadedDialogPrefabs[dialogRes] = data;
                    createDialog = cc.instantiate(data);
                    createdDialogs[dialogKey] = createDialog;
                    createDialog.getComponent(dialogType).dialogParameters = params || {};
                    createDialog.getComponent(dialogType).isDestroy = false;
                    _recenterDialog(createDialog);
                    createDialog.parent = this.dialogNode;
                    _recenterDialog(createDialog);
                    Global.Utils.invokeCallback(cb, null, createDialog);
                }
            }.bind(this));
        }
    }
};

DialogManager.isDialogExit = function(dialogRes) {
    return !!this.createdDialogs[dialogRes];
};

/**
 * 将dialog添加进dialogManager
 * @param dialogType dialog类型
 * @param dialog dialog节点
 */
DialogManager.addDialogToManager = function (dialogType, dialog) {
    this.createdDialogs[dialogType] = this.createdDialogs[dialogType] || dialog;
};

/**
 * 删除dialog
 * @param dialogRes 删除的dialog类型
 * @param isClearPrefabs 是否清除dialog对应的prefab
 */
DialogManager.destroyDialog = function (dialogRes, isClearPrefabs) {
    isClearPrefabs = isClearPrefabs || false;
    let createdDialogs = this.createdDialogs;
    let dialog = null;
    let dialogController = null;
    if (typeof (dialogRes) === 'object'){
        dialog = dialogRes.node;
        dialogController = dialogRes;

        for (let key in createdDialogs){
            if (createdDialogs.hasOwnProperty(key)){
                if (createdDialogs[key] === dialog){
                    dialogRes = key;
                    break;
                }
            }
        }
    } else{
        dialog = createdDialogs[dialogRes] || null;

        let arr = dialogRes.split('/');
        let dialogType = arr[arr.length-1];

		if(dialog) {
			dialogController = dialog.getComponent(dialogType);
		}
    }
    if (!dialog){
        cc.error('destroy dialog not exist:' + dialogRes);
    }
    else{
        let dialogActionWidgetCtrl = dialog.getComponent("DialogActionWidgetCtrl");
        if (!!dialogActionWidgetCtrl){
            dialogActionWidgetCtrl.dialogOut(function () {
                // 删除界面
                dialog.destroy();
                dialogController.isDestroy = true;
                // 移除属性
                delete createdDialogs[dialogRes];
                if (isClearPrefabs){
                    cc.loader.releaseRes(dialogRes);
                    delete this.loadedDialogPrefabs[dialogRes];
                }
                console.log('destroy dialog succeed', dialogRes);
            }.bind(this))
        }else{
            // 删除界面
            dialog.destroy();
            dialogController.isDestroy = true;
            // 移除属性
            delete createdDialogs[dialogRes];
            if (isClearPrefabs){
                cc.loader.releaseRes(dialogRes);
                delete this.loadedDialogPrefabs[dialogRes];
            }
            console.log('destroy dialog succeed', dialogRes);
        }
    }
};

DialogManager.destroyAllDialog = function(exceptArr){
    console.log('destroyAllDialog');
    for (let key in this.createdDialogs){
        if (this.createdDialogs.hasOwnProperty(key)){
            if (!!exceptArr && exceptArr.indexOf(key) >= 0) continue;
            let dialog = this.createdDialogs[key];
            // 删除界面
            dialog.destroy();
            let arr = key.split('/');
            let dialogType = arr[arr.length-1];
            dialog.getComponent(dialogType).isDestroy = true;
            // 移除属性
            delete this.createdDialogs[key];
        }
    }
};

DialogManager.addLoadingCircle = function (delay){
    this.loadingCircleDialog.addLoadingCircle(delay);
};

DialogManager.removeLoadingCircle = function (){
    this.loadingCircleDialog.removeLoadingCircle();
};

DialogManager.addPopDialog = function(content, cbOK, cbCancel, isRotate ){
    this.popDialog.node.active = true;
    this.popDialog.addPopDialog(content, cbOK, cbCancel, isRotate);
};

DialogManager.addTipDialog = function (content) {
    this.tipDialog.addTip(content);
};
