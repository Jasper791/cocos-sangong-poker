cc.Class({
    extends: cc.Component,

    properties: {
        roomID: cc.Label,
        timeLabel: cc.Label,
        recordItem: cc.Prefab,
        listContent: cc.Node,
        gameName: cc.Label,
		btnVideo: cc.Node,
    },

    // LIFE-CYCLE CALLBACKS:

    onLoad () {
        let gameRecord = (this.dialogParameters && this.dialogParameters.gameRecord) || {};
        let bigWinUidArr = (this.dialogParameters && this.dialogParameters.bigWinUidArr) || [];

        let userList = gameRecord.userList || []; /* 服务端 Go nil 切片序列化为 null, 需兜底防 TypeError */
        for (let i = 0; i < userList.length; ++i){
            let node = null;
            try { node = cc.instantiate(this.recordItem); } catch(e) { node = null; }
            if (!node) { continue; }
            try {
                let ctrl = node.getComponent("UserScoreItemCtrl");
                if (ctrl && typeof ctrl.initWidget === 'function') { ctrl.initWidget(userList[i], bigWinUidArr); }
            } catch(e) { console.warn('[GameRecordDetailDialog] user item err:', e && e.message ? e.message : e); }
            node.parent = this.listContent;
        }

        /* 三公独立端只有三公战绩, 直接显示, 无其它游戏分支 */
        if (this.gameName) { this.gameName.string = "三公"; }
        try {
            if (this.timeLabel) { this.timeLabel.string = "时间：" + new Date(gameRecord.createTime || Date.now()).format("yy-MM-dd hh:mm:ss"); }
        } catch(e) { if(this.timeLabel) { this.timeLabel.string = ''; } }
        if (this.roomID) { this.roomID.string = "房号:" + (gameRecord.roomId || gameRecord.roomID || gameRecord.recordId || '-'); }

        this.gameRecord = gameRecord;
    },

    /** 从 gameRecord 中提取牌面回顾二维数组 list[局][玩家].
     *  多来源兼容 (按优先级, 命中即返回, 全空返回 null):
     *    1. reviewRecord         : 新服务端 union.GetGameRecord 直接回传的二维数组 ([][]BureauReview)
     *    2. detail               : 历史客户端字段, 预期 JSON 字符串 -> 二维数组
     *    3. operationLog         : 两种 schema:
     *         a) 对象 {"ops":[], "reviewRecord":[[...], ...]} 取 .reviewRecord
     *         b) 对象/字符串本身能 JSON.parse 出 reviewRecord 或 detail 字段
     *    4. Detail               : 大小写变体 (Go 有时保留大写 struct tag 前名)
     *    5. gameRule             : 兜底防止误传
     *  返回非空时必须满足 Array.isArray(list) && 至少 list[0] 也是数组/类数组 (SGReview 按 list[局] -> 玩家数组 遍历)
     */
    _extractReviewList: function () {
        var rec = this.gameRecord || {};
        var tryParseJSON = function (raw, fallback) {
            if (raw == null) { return fallback; }
            if (typeof raw !== 'string') { return raw; }
            raw = raw.trim();
            if (!raw) { return fallback; }
            try { return JSON.parse(raw); } catch(e) { return fallback; }
        };
        // 1) reviewRecord 直给 (服务端新路径 GetGameRecordResponse 已拆出 reviewRecord 列)
        var list = null;
        if (Array.isArray(rec.reviewRecord) && rec.reviewRecord.length > 0) { list = rec.reviewRecord; }
        // 2) detail (JSON 字符串)
        if (!list && rec.detail != null) {
            var d = tryParseJSON(rec.detail, null);
            if (Array.isArray(d) && d.length > 0) { list = d; }
        }
        // 3) Detail 大小写变体
        if (!list && rec.Detail != null) {
            var d2 = tryParseJSON(rec.Detail, null);
            if (Array.isArray(d2) && d2.length > 0) { list = d2; }
        }
        // 4) operationLog: 对象/字符串两种可能, 提取 .reviewRecord / .detail
        if (!list && rec.operationLog != null) {
            var op = tryParseJSON(rec.operationLog, null);
            if (op && typeof op === 'object') {
                if (Array.isArray(op.reviewRecord) && op.reviewRecord.length > 0) { list = op.reviewRecord; }
                else if (Array.isArray(op.detail) && op.detail.length > 0) { list = op.detail; }
                else if (typeof op.reviewRecord === 'string') {
                    var r = tryParseJSON(op.reviewRecord, null);
                    if (Array.isArray(r) && r.length > 0) { list = r; }
                }
            } else if (Array.isArray(op) && op.length > 0) {
                // 万一 operationLog 本身就是二维数组 (极少见)
                list = op;
            }
        }
        // 5) 其它常见字段兜底 (review/records/rounds)
        if (!list) {
            var alts = ['review', 'records', 'rounds', 'bureaus', 'bureauReviews', 'BureauReview'];
            for (var i = 0; i < alts.length; ++i) {
                var v = rec[alts[i]];
                if (v == null) { continue; }
                if (Array.isArray(v) && v.length > 0) { list = v; break; }
                var parsed = tryParseJSON(v, null);
                if (Array.isArray(parsed) && parsed.length > 0) { list = parsed; break; }
            }
        }
        if (!list || !Array.isArray(list) || list.length === 0) { return null; }
        // 保底: 至少首项是数组 (SGReview refrushLayout: this.list[this.curIndex] -> for... 玩家数组)
        if (!Array.isArray(list[0])) {
            // 防御: 若 list 是扁平的 BureauReview 数组 (没按局分档), 套一层当成 1 局回放
            list = [list];
        }
        return list;
    },

    onBtnClick: function (event, param) {
        try { Global.AudioManager.playCommonSoundClickButton(); } catch(e) {}
        switch (param) {
            case 'close':
                try { Global.DialogManager.destroyDialog(this); } catch(e) {}
                break;
            case 'review': {
                /* 三公独立端仅保留三公牌局回顾, 其它游戏回顾分支已移除 */
                var gameType = (this.gameRecord && this.gameRecord.gameType) || 0;
                var SG = (Global && Global.Enum && Global.Enum.gameType) ? Global.Enum.gameType.SG : 4;
                if (gameType !== 0 && gameType !== SG) {
                    try { Global.DialogManager.addPopDialog('该游戏暂不支持牌面回放'); } catch(e) {}
                    return;
                }
                var reviewList = null;
                try { reviewList = this._extractReviewList(); } catch(e) {
                    console.warn('[GameRecordDetailDialog] _extractReviewList err:', e && e.message ? e.message : e);
                    reviewList = null;
                }
                if (!reviewList || reviewList.length === 0) {
                    // 老数据: operationLog 只有流水未带 reviewRecord → 不抛 SyntaxError, 直接给用户提示
                    try { Global.DialogManager.addPopDialog('暂无牌面回顾数据'); } catch(e) {}
                    return;
                }
                try {
                    console.log('[GameRecordDetailDialog] review open, bureaus=' + reviewList.length);
                    Global.DialogManager.createDialog('Game/Sangong/SGReview', {list: reviewList}, function(dialog){
                        try { Global.DialogManager.removeLoadingCircle(); } catch(_){}
                    });
                } catch (e) {
                    console.warn('[GameRecordDetailDialog] open SGReview err:', e && e.message ? e.message : e);
                    try { Global.DialogManager.addPopDialog('打开牌面回放失败'); } catch(_){}
                }
                break;
            }
		}
	}
});
