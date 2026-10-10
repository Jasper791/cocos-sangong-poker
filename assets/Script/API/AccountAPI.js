let api = module.exports = {};

api.login = function (account, password, loginPlatform, cbSuccess, cbFail) {
    let route = "/login";
    let requestData = {
        account: account,
        password: password,
        loginPlatform: loginPlatform
    };
    Global.NetworkLogic.gameServerHttpRequest(route, 'POST', requestData, cbSuccess, cbFail);
};

api.register = function (account, password, loginPlatform, smsCode, cbSuccess, cbFail) {
    let route = "/register";
    let requestData = {
        account: account,
        password: password,
        loginPlatform: loginPlatform,
        smsCode: smsCode
    };
    Global.NetworkLogic.gameServerHttpRequest(route, 'POST', requestData, cbSuccess, cbFail);
};

api.resetPasswordByPhoneRequest = function (account, newPassword, smsCode, imgCodeInfo, cbSuccess, cbFail) {
    let route = "/resetPasswordByPhone";
    let requestData = {
        account: account,
        newPassword: newPassword,
        smsCode: smsCode,
        imgCodeInfo: imgCodeInfo
    };
    Global.NetworkLogic.gameServerHttpRequest(route, 'POST', requestData, cbSuccess, cbFail);
};

api.reconnectionRequest = function (token, cbSuccess, cbFail) {
    let route = "/reconnection";
    let requestData = {
        token: token
    };
    Global.NetworkLogic.gameServerHttpRequest(route, 'POST', requestData, cbSuccess, cbFail);
};

// ====================== 钱包签名登录 ======================
/**
 * 获取钱包签名挑战（nonce + message）
 * @param {string} address - 钱包地址 (0x...)
 */
api.walletChallenge = function (address, cbSuccess, cbFail) {
    let route = "/walletChallenge";
    let requestData = {address: address};
    Global.NetworkLogic.gameServerHttpRequest(route, 'POST', requestData, cbSuccess, cbFail);
};

/**
 * 钱包登录
 * @param {string} address   - 钱包地址 (0x...)
 * @param {string} signature - personal_sign 签名结果（0x...）
 * @param {string} nonce     - 服务端下发的 nonce
 * @param {string} clientVer - 客户端版本号
 */
api.walletLogin = function (address, signature, nonce, clientVer, cbSuccess, cbFail) {
    let route = "/walletLogin";
    let requestData = {
        address: address,
        signature: signature,
        nonce: nonce,
        clientVer: clientVer || ''
    };
    Global.NetworkLogic.gameServerHttpRequest(route, 'POST', requestData, cbSuccess, cbFail);
};