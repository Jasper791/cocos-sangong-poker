let exp = module.exports = {};

exp.init = function (data) {
    //服务器发过来的数据初始化（包含字段别名兼容映射）
    this.setProperties(data);

    Global.MessageCallback.addListener('UpdateUserInfoPush', this);
};

exp.messageCallbackHandler = function (router, msg) {
    switch (router) {
        case 'UpdateUserInfoPush':
            delete msg.pushRouter;
            this.setProperties(msg);
            Global.MessageCallback.emitMessage('UpdateUserInfoUI');
            break;
    }
};

exp.setProperties = function (properties) {
    for (let key in properties) {
        if (properties.hasOwnProperty(key)) {
            this[key] = properties[key];
        }
    }
    // ======== t_user 表结构字段名兼容映射（服务端字段 ↔ 客户端历史字段） ========
    // 1. 金币：服务端 gameCoin ↔ 客户端 gold（Hall/UserInfo 都在用 gold）
    if (this.gameCoin !== undefined && this.gold === undefined) {
        this.gold = this.gameCoin;
    } else if (this.gold !== undefined && this.gameCoin === undefined) {
        this.gameCoin = this.gold;
    }
    // 2. 手机号：服务端 phoneNumber ↔ 客户端 mobilePhone（UserInfo 在用 mobilePhone）
    if (this.phoneNumber !== undefined && this.mobilePhone === undefined) {
        this.mobilePhone = this.phoneNumber;
    } else if (this.mobilePhone !== undefined && this.phoneNumber === undefined) {
        this.phoneNumber = this.mobilePhone;
    }
    // 3. 等级：服务端已合并 rank_score → level；老代码如果还读 rankScore/rank_score → 映射为 level
    if (this.level !== undefined) {
        if (this.rankScore === undefined) this.rankScore = this.level;
        if (this.rank_score === undefined) this.rank_score = this.level;
    } else if (this.rankScore !== undefined && this.level === undefined) {
        this.level = this.rankScore;
    } else if (this.rank_score !== undefined && this.level === undefined) {
        this.level = this.rank_score;
    }
    // 4. is_agent：服务端 tinyint(int: 0/1) ↔ 客户端历史可能按 bool 使用；同时保留两种可读性
    if (this.isAgent !== undefined) {
        this.isAgentBool = !!this.isAgent;
    }
    // 5. 邮件 email_arr：MySQL JSON → 客户端收到就是数组；但历史 text 会是 JSON 字符串。统一归一化为数组，同时保留 _emailArrRaw 便于回显
    if (this.emailArr !== undefined && this.emailArr !== null) {
        if (typeof this.emailArr === 'string') {
            try {
                this.emailArr = JSON.parse(this.emailArr || '[]');
            } catch (e) {
                this.emailArr = [];
            }
        } else if (!Array.isArray(this.emailArr)) {
            this.emailArr = [];
        }
    } else {
        this.emailArr = [];
    }
    // 6. uid：服务端返回的 id (number) 和 uid (数字字符串) 都保留。若只返回 id，自动补齐 uid 数字字符串
    if (this.uid === undefined && this.id !== undefined && this.id !== null) {
        this.uid = String(this.id);
    } else if (this.id === undefined && this.uid !== undefined) {
        let n = Number(this.uid);
        if (!isNaN(n) && isFinite(n)) this.id = n;
    }
    // 7. 昵称兜底：nickname 为空/null 时，用默认值 "玩家" + uid 后缀
    if (!this.nickname || this.nickname === '' || this.nickname === null) {
        if (this.uid) {
            this.nickname = '玩家' + String(this.uid).slice(-4);
        } else {
            this.nickname = '玩家';
        }
    }
    // 8. 头像路径统一 (服务端/老数据兼容 → material/avatar/ 主路径)
    if (!this.avatar || this.avatar === '' || this.avatar === null) {
        // 空值兜底
        this.avatar = 'material/avatar/avatar_1';
    } else if (typeof this.avatar === 'string' && this.avatar.indexOf('Common/avatar/') === 0) {
        // 老数据 Common/avatar/ 前缀 → material/avatar/ (兼容迁移)
        this.avatar = 'material/avatar/' + this.avatar.substring('Common/avatar/'.length);
    } else if (typeof this.avatar === 'string' && this.avatar.indexOf('material/avatar/') === 0) {
        // 已经是 material/avatar/ 主路径, 保持不变
    }
    // 确保短横线格式也能被 HeadImgLoader 正确转换 (avatar-5 → avatar_5 在 HeadImgLoader 里处理)
};

exp.isInRoom = function () {
    return !!this.roomID && this.roomID > 0;
};

//是否有可领取邮件（兼容两种 email_arr 格式：对象数组 / 字符串 JSON 数组；内部都已归一化为对象数组）
exp.canGetEmailCount = function () {
    let mails = this.emailArr || [];
    // 若数组中元素还是字符串(老格式嵌套)，再解析一次
    let count = 0;
    for (let i = mails.length - 1; i >= 0; i --) {
        let data = mails[i];
        if (typeof data === 'string') {
            try { data = JSON.parse(data); } catch (e) { continue; }
        }
        if (!data) continue;
        if (data.gold && parseInt(data.gold) > 0) {
            if (parseInt(data.status) === Global.Enum.emailStatus.NOT_RECEIVE) {
                count++;
            }
        }
    }
    return count;
};

exp.unreadEmailCount = function () {
    let mails = this.emailArr || [];
    let unReadCount = 0;
    for (let i = mails.length - 1; i >= 0; i --) {
        let data = mails[i];
        if (typeof data === 'string') {
            try { data = JSON.parse(data); } catch (e) { continue; }
        }
        if (!data) continue;
        if (!data.isRead) {
            unReadCount ++;
        }
    }
    return unReadCount;
};

exp.setMailRead = function (mailId) {
    let mails = this.emailArr || [];
    if (typeof mails === 'string') {
        try { mails = JSON.parse(mails || '[]'); } catch (e) { mails = []; }
    }
    for (let i = mails.length - 1; i >= 0; i --) {
        let data = mails[i];
        if (typeof data === 'string') {
            try { data = JSON.parse(data); } catch (e) { continue; }
        }
        if (!data) continue;
        if (data.id + '' === mailId + '') {
            data.isRead = true;
            mails[i] = data;
        }
    }
    this.emailArr = mails;
};
exp.convertNickname = function (nickname) {
    let isNumber = true;
    let newNickname = nickname;
    if (nickname.length > 7) {
        for (let i = 0; i < nickname.length; i ++) {
            if (isNaN(nickname[i])) {
                isNumber = false;
            }
        }
        if (isNumber) {
            newNickname = nickname.substring(0, 3) + '****' + nickname.substring(nickname.length-4, nickname.length);
        }
    }
    return newNickname;
};

exp.getUnionInfoItemByUnionID = function (unionID) {
    return this.unionInfo.find(function (ele) {
        return ele.unionID === unionID;
    })
};

/*
 * 解析 game.unionHandler.getRoomCardBalance 的响应, 返回房卡数量(Number), 解析失败返回 NaN。
 * 响应结构需与服务端对齐, 目前兼容: msg 直接是数字 / msg.roomCard / msg.balance。
 */
exp.parseRoomCardBalance = function (res) {
    let data = (res && res.msg !== undefined) ? res.msg : res;
    let value = (data && typeof data === 'object')
        ? (data.roomCard !== undefined ? data.roomCard : data.balance)
        : data;
    if (value === undefined || value === null || value === '') return NaN;
    return Number(value);
};

