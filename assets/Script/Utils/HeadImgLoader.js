/**
 * 头像加载器 (统一版 - material/avatar/ 为主路径)
 * 支持本地 resources 路径和远程 HTTP/HTTPS URL
 */

// 本地头像路径前缀 (用于识别本地路径) — material/avatar/ 是唯一真实资源路径
const LOCAL_PREFIX = 'material/avatar/';
const DEFAULT_AVATAR = 'Common/head_icon_default';

// 头像路径白名单 (仅包含 material/avatar/, 因为 Common/avatar/ 目录不存在)
const localAvatarList = [
    'Common/head_icon_default',
    'material/avatar/avatar_1',
    'material/avatar/avatar_2',
    'material/avatar/avatar_3',
    'material/avatar/avatar_4',
    'material/avatar/avatar_5',
    'material/avatar/avatar_6',
    'material/avatar/avatar_7',
    'material/avatar/avatar_8',
    'material/avatar/avatar_9',
    'material/avatar/avatar_10',
];

const HeadImgLoader = {
    /**
     * 加载并显示头像到指定 Sprite 节点
     */
    loadAndShow: function (sprite, strHeadImg, cb) {
        if (!sprite || !strHeadImg) {
            strHeadImg = DEFAULT_AVATAR;
        }

        if (strHeadImg.startsWith('http://') || strHeadImg.startsWith('https://')) {
            // 远程 URL
            cc.assetManager.loadRemote(strHeadImg, function (err, texture) {
                if (err) {
                    cc.error('[HeadImgLoader] loadRemote err:', err);
                    this._loadLocalDefault(sprite, cb);
                    return;
                }
                if (sprite && sprite.isValid) {
                    sprite.spriteFrame = new cc.SpriteFrame(texture);
                }
                if (cb) cb(null);
            }.bind(this));
        } else {
            // 本地 resources 路径
            if (localAvatarList.indexOf(strHeadImg) < 0) {
                if (strHeadImg.indexOf('..') >= 0) {
                    strHeadImg = DEFAULT_AVATAR;
                }
            }
            // 路径标准化 (所有头像路径都经过这里):
            // 1. 短横线→下划线 (服务端可能返回 avatar-5, 但资源是 avatar_5)
            // 2. Common/avatar/ → material/avatar/ (老数据兼容)
            // 3. 其他非标准路径 → 直接尝试加载 (让 Cocos 自己报具体路径)
            if (strHeadImg.indexOf('avatar') >= 0) {
                strHeadImg = strHeadImg.replace(/-/g, '_');
                if (strHeadImg.indexOf('Common/avatar/') === 0) {
                    strHeadImg = 'material/avatar/' + strHeadImg.substring('Common/avatar/'.length);
                }
            }
            cc.loader.loadRes(strHeadImg, cc.SpriteFrame, function (err, spriteFrame) {
                if (err) {
                    cc.error('[HeadImgLoader] loadRes err:', strHeadImg, err);
                    this._loadLocalDefault(sprite, cb);
                    return;
                }
                if (sprite && sprite.isValid) {
                    sprite.spriteFrame = spriteFrame;
                }
                if (cb) cb(null);
            }.bind(this));
        }
    },

    /** 加载默认头像 */
    _loadLocalDefault: function (sprite, cb) {
        if (!sprite || !sprite.isValid) {
            if (cb) cb('sprite invalid');
            return;
        }
        cc.loader.loadRes(DEFAULT_AVATAR, cc.SpriteFrame, function (err, spriteFrame) {
            if (err) {
                cc.error('[HeadImgLoader] load default avatar err:', err);
                if (cb) cb(err);
                return;
            }
            if (sprite && sprite.isValid) {
                sprite.spriteFrame = spriteFrame;
            }
            if (cb) cb(null);
        });
    },

    getRandomAvatar: function () {
        let avatars = localAvatarList.filter(function (p) {
            return p.indexOf(LOCAL_PREFIX) === 0;
        });
        if (avatars.length === 0) return DEFAULT_AVATAR;
        return avatars[Math.floor(Math.random() * avatars.length)];
    },

    getAllLocalAvatars: function () {
        return localAvatarList.slice();
    },

    isLocalPath: function (path) {
        if (!path) return false;
        return !path.startsWith('http://') && !path.startsWith('https://');
    },

    getDefaultAvatar: function () {
        return DEFAULT_AVATAR;
    },
};

module.exports = HeadImgLoader;
