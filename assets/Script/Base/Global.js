window.Global = {};

// 注意：ScreenAdapter.preInit() 已移至 MainScene.onLoad() 中调用
// 因为 Global.js 作为最早加载的 common project script，此时 require() 尚未就绪
// 预初始化逻辑（全屏拦截、viewport、body样式等）在 MainScene 加载时执行