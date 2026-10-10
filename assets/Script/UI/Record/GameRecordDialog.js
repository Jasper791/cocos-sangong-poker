cc.Class({
    extends: cc.Component,

    properties: {
        recordItem: cc.Prefab,
        listContent: cc.Node,
        emptyNode: cc.Node
    },

    // LIFE-CYCLE CALLBACKS:

    onLoad () {
        this.startIndex = 0;
        this.perCount = 5;
        this.maxCount = 10;

        this.unionID = (this.dialogParameters && this.dialogParameters.unionID) || null;
        this.type = (this.dialogParameters && this.dialogParameters.type) || null;

        this.updateList();
    },

    onScrollEvent: function (target, eventType) {
        switch (eventType) {
            case cc.ScrollView.EventType.SCROLL_TO_BOTTOM:
                this.updateList();
                break;
        }
    },

    updateList () {
        if (this.startIndex >= this.maxCount) return;
        let page = Math.floor(this.startIndex / this.perCount) + 1;
        let size = this.perCount;
        let uid = (Global && Global.UserModel) ? Global.UserModel.uid : null;
        
        if (!uid) {
            cc.warn('[GameRecordDialog] uid is empty, cannot query records');
            this.emptyNode.active = true;
            return;
        }
        
        Global.DialogManager.addLoadingCircle();
        Global.API.hall.getGameRecordRequest(uid, page, size, function (data) {
            Global.DialogManager.removeLoadingCircle();
            let recordArr = (data && data.msg && (data.msg.list || data.msg.recordArr)) || [];
            this.maxCount = (data && data.msg && (data.msg.total || data.msg.totalCount)) || 0;
            this.emptyNode.active = (this.maxCount === 0);
            for (let i = 0; i < recordArr.length; i ++) {
                let record = recordArr[i];
                let item = cc.instantiate(this.recordItem);
                item.parent = this.listContent;
                let ctrl = item.getComponent("GameRecordItemWidgetCtrl");
                if (ctrl) {
                    ctrl.initWidget(record, this.type);
                }
            }
            if (recordArr.length > 0) {
                this.startIndex += recordArr.length;
            }
        }.bind(this), function(err) {
            Global.DialogManager.removeLoadingCircle();
            cc.warn('[GameRecordDialog] getGameRecordRequest failed:', err);
            this.emptyNode.active = true;
        }.bind(this));
    },

    onBtnClick: function (event, param) {
        Global.AudioManager.playCommonSoundClickButton();
        switch (param) {
            case 'close':
                Global.DialogManager.destroyDialog(this);
                break;
        }
    }
});
