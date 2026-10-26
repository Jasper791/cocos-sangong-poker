function loadEthers() {
    if (window.ethers) return Promise.resolve(window.ethers);
    return new Promise(function (resolve, reject) {
        var script = document.createElement('script');
        script.src = 'https://cdn.jsdelivr.net/npm/ethers@5.7.2/dist/ethers.umd.min.js';
        script.onload = function () { resolve(window.ethers); };
        script.onerror = reject;
        document.head.appendChild(script);
    });
}

cc.Class({
    extends: cc.Component,

    properties: {
        recordItem: cc.Prefab,
        listContent: cc.Node,
        emptyNode: cc.Node,
    },

    // LIFE-CYCLE CALLBACKS:

    onLoad () {
        this.page = 1;
        this.perCount = 5;
        this.maxCount = 0;
        this.loading = false;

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
        if (this.loading || (this.maxCount > 0 && (this.page - 1) * this.perCount >= this.maxCount)) return;
        if (!cc.sys.isBrowser || !window.ethereum) {
            cc.warn('[ExchangeRecordDialog] wallet provider is unavailable');
            this.emptyNode.active = true;
            return;
        }

        this.loading = true;
        let page = this.page;
        let size = this.perCount;
        Global.DialogManager.addLoadingCircle();
        loadEthers().then(function (ethers) {
            let provider = new ethers.providers.Web3Provider(window.ethereum);
            return provider.getSigner().getAddress();
        }).then(function (address) {
            Global.API.hall.getDepositListRequest(address, page, size, size, function (data) {
                this.loading = false;
                this.page++;
                Global.DialogManager.removeLoadingCircle();
                let response = data && data.msg ? data.msg : data;
                let recordArr = (response && (response.list || response.records || response.recordArr || response.deposits)) || [];
                let total = Number(response && (response.total || response.totalCount || response.count));
                this.maxCount = total || (recordArr.length < size ? (page - 1) * size + recordArr.length : this.maxCount);
                this.emptyNode.active = this.maxCount === 0 && this.page === 2;
                for (let i = 0; i < recordArr.length; i ++) {
                    let item = cc.instantiate(this.recordItem);
                    item.parent = this.listContent;
                    let ctrl = item.getComponent('ExchangeRecordItemWidgetCtrl');
                    if (ctrl) ctrl.initWidget(recordArr[i]);
                }
            }.bind(this), function (err) {
                this.loading = false;
                Global.DialogManager.removeLoadingCircle();
                cc.warn('[ExchangeRecordDialog] getDepositListRequest failed:', err);
                this.emptyNode.active = true;
            }.bind(this));
        }.bind(this)).catch(function (err) {
            this.loading = false;
            Global.DialogManager.removeLoadingCircle();
            cc.warn('[ExchangeRecordDialog] wallet address failed:', err);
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
