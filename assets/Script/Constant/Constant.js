let enumeration = require('../Constant/enumeration');
let DEBUG = false;
const isProduct = true;
// 测试版本
const testWsUrl = 'wss://ws-connector-pre.richmanstudios.com'
const testHttpUrl = 'https://gate-api-pre.richmanstudios.com'
// 正式发布版本
const prodWsUrl = 'wss://ws-connector.richmanstudios.com'
const prodHttpUrl = 'https://gate-api.richmanstudios.com'
// 网页发布版本
let WEB_PRODUCTION = false;
module.exports = {
    // ==================== 调试与模式 ====================
    // 是否为测试包(测试包则可以在登录界面切换服务器连接地址)
	debug: DEBUG,
    // 开发模式(开发模式标识，开发时特有功能可用该标识控制，正式版本必须为false)
    development: false,

    // ==================== 服务器地址配置 ====================
    // 说明：所有服务器地址统一在此集中配置，修改地址只需改此文件
    // gateServerAddress  — HTTP API 网关地址（登录/注册/钱包等HTTP请求走此地址）
    // wsServerAddress    — WebSocket 连接地址（游戏长连接走此地址）
    // webServerAddress   — 网页静态资源服务器地址
    // hotUpdateAddress   — 热更新服务器地址
    // wxAccountConfigAddress — 微信账号配置地址
    // useConstantWS      — 是否使用 Constant.js 中的 WS 地址覆盖服务端返回的地址
    //                      true  = 忽略服务端 login 返回的 serverInfo.host/port，直接用下面的 wsServerAddress
    //                      false = 使用服务端返回的 serverInfo.host/port

    // 可切换服务器列表（调试模式下登录界面可切换）
    serverAddressArr: [
        {
            name: "本机服务器",
            gateServerAddress: isProduct ? prodHttpUrl: testHttpUrl ,
            wsServerAddress: isProduct ? prodWsUrl: testWsUrl ,
            useConstantWS: true
        },
        {
            name: "远程测试服",
            gateServerAddress: isProduct ? prodHttpUrl: testHttpUrl ,
            wsServerAddress: isProduct ? prodWsUrl: testWsUrl ,
            useConstantWS: true
        }
    ],

    // 当前使用的服务器地址（默认远程测试服，Nginx已配置CORS和SSL）
    gateServerAddress: isProduct ? prodHttpUrl: testHttpUrl ,
    wsServerAddress: isProduct ? prodWsUrl: testWsUrl ,
    // 是否使用 Constant.js 中的 WS 地址（true=覆盖服务端返回，false=使用服务端返回）
    useConstantWS: true,

    // 网页服务器(默认网页服务器) - 指向 gate 服务的 HTTP 端口 (用于加载静态资源如头像)
    webServerAddress: isProduct ? prodHttpUrl: testHttpUrl ,
    // 热更新服务器(默认热更新)
    hotUpdateAddress: DEBUG ? 'https://gate-api-pre.richmanstudios.com/game-static/hot-update' : 'https://gate-api-pre.richmanstudios.com/game-static/hot-update',
    // 模拟微信账号配置文件地址
    wxAccountConfigAddress: 'https://gate-api-pre.richmanstudios.com/game-static/user_info_config.csv',

    // ==================== 登录与更新 ====================
    // 是否自动登录
    isAutoLogin: !DEBUG && cc.sys.isNative,
    // 是否检查更新(正式出版本必须为true)
    isCheckUpdate: cc.sys.isNative,
    // 版本号(每次出版本必须提升小版本号)
    version: 'v1.0.00',

    // ==================== UI 配置 ====================
    // 设计分辨率
    designSize: cc.Size(1920, 1080),
    // 游戏主界面
    gameDialogList: [
        //{gameType: enumeration.gameType.PDK, gameDialog: "Game/PaoDeKuai/PDKMainDialog", loadDirArr: ["Game/PaoDeKuai"]},
		//{gameType: enumeration.gameType.NN, gameDialog: "Game/Niuniu/NNMainDialog", loadDirArr: ["Game/Niuniu"]},
		{gameType: enumeration.gameType.SG, gameDialog: "Game/Sangong/SGMainDialog", loadDirArr: ["Game/Sangong"]},
		//{gameType: enumeration.gameType.SZ, gameDialog: "Game/Sanzhang/SZMainDialog", loadDirArr: ["Game/Sanzhang"]},
        //{gameType: enumeration.gameType.ZNMJ, gameDialog: "Game/Majiang/MJMainDialog", loadDirArr: ["Game/Majiang"]},
		//{gameType: enumeration.gameType.DGN, gameDialog: "Game/Dougongniu/DGNMainDialog", loadDirArr: ["Game/Niuniu", "Game/Dougongniu"]},
    ],

    // ==================== 社交与日志 ====================
    // 聊天间隔时间
	chatCool: 3,
    // 刷新联盟间隔时间
    updateUnionTime: 3,
    // 是否启用日志报告
    isLogReportEnable: DEBUG,
    // 日志打印等级
    logPrintLevel: WEB_PRODUCTION ? "ERROR" : "LOG",
    // 日志写入地址
    logReportAddress: "",

    // ==================== 微信相关 ====================
    // 是否模拟微信登录（正式版本必须为false）
    simulationWXLogin: (DEBUG || WEB_PRODUCTION) && !cc.sys.isNative,
    // 是否开启微信随机账号(开启点击微信登录时，每次自动生成不同账号)
    wxRandomAccount: false,
    // 是否开启微信账号切换
    switchAccountEnable: WEB_PRODUCTION
};
