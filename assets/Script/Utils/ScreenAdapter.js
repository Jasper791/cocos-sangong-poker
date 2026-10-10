/**
 * 屏幕/浏览器/WebView 适配管理器（死循环修复版）
 *
 * 核心修复:
 *   1. 关闭引擎自动 resizeWithBrowserSize(true) —— 避免引擎 setFrameSize → refreshWidgetOnResized → emit onResized → 再次 setFrameSize 的死循环
 *   2. setResizeCallback 里只做 CSS 调整，不再调 setFrameSize
 *   3. setFrameSize 只在两个时机调用: 初始化 + 手动 window.resize 监听
 *   4. WebView 下自动交换物理宽高（竖屏手机 → 横屏逻辑空间），让 FIXED_HEIGHT 策略正确工作
 *
 * 设计分辨率: 始终 1920x1080 (横屏)
 *   WebView: FIXED_HEIGHT + 物理宽高交换
 *   浏览器:  FIXED_WIDTH
 */

let ScreenAdapter = cc.Class({
    name: 'ScreenAdapter',

    ctor() {
        this._bInited = false;
    },

    statics: {
        _oInstance: null,
        _bPreInited: false,
        _bAudioResumed: false,
        _bIsInWebView: false,
        _nWebViewCheckTimer: 0,
        _nWebViewCheckCount: 0,
        _nLastFrameW: 0,
        _nLastFrameH: 0,
        _nLastCanvasW: 0,
        _nLastCanvasH: 0,
        _bSizeMonitorStopped: false,
        _bManualResizeBound: false,

        _nStandardScreenWidth: 1920,
        _nStandardScreenHeight: 1080,

        getInstance() {
            if (!ScreenAdapter._oInstance) {
                ScreenAdapter._oInstance = new ScreenAdapter();
            }
            return ScreenAdapter._oInstance;
        },

        preInit() {
            if (ScreenAdapter._bPreInited) return;
            ScreenAdapter._bPreInited = true;

            ScreenAdapter._blockFullscreenRequests();

            if (!cc.sys.isBrowser) return;

            try { cc.view.enableAutoFullScreen(false); } catch (e) {}

            ScreenAdapter._setupViewportMeta();
            ScreenAdapter._setupBrowserEnv();
            ScreenAdapter._setupAudioResumeOnInteraction();

            if (ScreenAdapter._detectWebView()) {
                ScreenAdapter._preSetupWebViewCanvas();
            }
        },

        stopSizeMonitor() {
            if (ScreenAdapter._bSizeMonitorStopped) return;
            ScreenAdapter._bSizeMonitorStopped = true;

            if (ScreenAdapter._nWebViewCheckTimer > 0) {
                clearInterval(ScreenAdapter._nWebViewCheckTimer);
                ScreenAdapter._nWebViewCheckTimer = 0;
                cc.log('[ScreenAdapter] WebView 尺寸监测定时器已停止');
            }
            cc.log('[ScreenAdapter] 尺寸监测已停止');
        },

        isSizeMonitorStopped() {
            return ScreenAdapter._bSizeMonitorStopped;
        },

        _detectWebView() {
            if (ScreenAdapter._bIsInWebView) return true;
            if (typeof navigator === 'undefined' || !navigator.userAgent) return false;

            let ua = navigator.userAgent.toLowerCase();
            if (ua.indexOf('wv') !== -1 ||
                ua.indexOf('webview') !== -1 ||
                (ua.indexOf('android') !== -1 && ua.indexOf('browser') === -1) ||
                (ua.indexOf('iphone') !== -1 && ua.indexOf('safari') === -1)) {
                ScreenAdapter._bIsInWebView = true;
                return true;
            }
            return false;
        },

        _blockFullscreenRequests() {
            if (typeof document === 'undefined' || typeof HTMLElement === 'undefined') return;
            let oProto = HTMLElement.prototype;

            let _origRF = oProto.requestFullscreen;
            if (_origRF) {
                oProto.requestFullscreen = function () {
                    cc.log('[ScreenAdapter] 已拦截 requestFullscreen');
                    return Promise.reject(new Error('Fullscreen disabled'));
                };
            }
            let _origWRF = oProto.webkitRequestFullscreen;
            if (_origWRF) {
                oProto.webkitRequestFullscreen = function () {
                    cc.log('[ScreenAdapter] 已拦截 webkitRequestFullscreen');
                };
            }
            let _origMSRF = oProto.msRequestFullscreen;
            if (_origMSRF) {
                oProto.msRequestFullscreen = function () {
                    cc.log('[ScreenAdapter] 已拦截 msRequestFullscreen');
                };
            }

            let _origExit = document.exitFullscreen;
            if (_origExit) {
                document.exitFullscreen = function () {
                    cc.log('[ScreenAdapter] 已拦截 exitFullscreen');
                    return Promise.reject(new Error('Fullscreen disabled'));
                };
            }
            cc.log('[ScreenAdapter] 全屏请求拦截已启用');
        },

        _preSetupWebViewCanvas() {
            let fnSetup = function () {
                let canvas = document.getElementById('GameCanvas');
                if (!canvas) canvas = document.querySelector('canvas');
                if (canvas) {
                    canvas.style.display = 'block';
                    canvas.style.position = 'absolute';
                    canvas.style.left = '0';
                    canvas.style.top = '0';
                    canvas.style.backgroundColor = '#000';
                }
            };
            fnSetup();
            setTimeout(fnSetup, 100);
            setTimeout(fnSetup, 300);
        },

        _setupAudioResumeOnInteraction() {
            if (ScreenAdapter._bAudioResumed) return;
            let resume = function () {
                if (ScreenAdapter._bAudioResumed) return;
                ScreenAdapter._bAudioResumed = true;
                cc.audioEngine.resumeAll();
                if (cc.sys.isBrowser) {
                    let actx = cc.audioEngine._audioContext;
                    if (actx && actx.state === 'suspended') {
                        actx.resume().catch(function () {});
                    }
                }
                document.removeEventListener('click', resume);
                document.removeEventListener('touchstart', resume);
            };
            document.addEventListener('click', resume);
            document.addEventListener('touchstart', resume);
        },

        _setupViewportMeta() {
            let meta = document.querySelector('meta[name="viewport"]');
            if (!meta) {
                meta = document.createElement('meta');
                meta.name = 'viewport';
                document.head.appendChild(meta);
            }
            meta.content = 'width=device-width, initial-scale=1.0, maximum-scale=1.0, minimum-scale=1.0, user-scalable=no, viewport-fit=cover';
        },

        _setupBrowserEnv() {
            if (document.body) {
                document.body.style.margin = '0';
                document.body.style.padding = '0';
                document.body.style.overflow = 'hidden';
                document.body.style.width = '100%';
                document.body.style.height = '100%';
                document.body.style.backgroundColor = '#000';
                document.body.style.position = 'fixed';
                document.body.style.left = '0';
                document.body.style.top = '0';
            }
            let html = document.documentElement;
            if (html) {
                html.style.margin = '0';
                html.style.padding = '0';
                html.style.overflow = 'hidden';
                html.style.width = '100%';
                html.style.height = '100%';
                html.style.backgroundColor = '#000';
            }
        },

        /**
         * 获取物理屏幕尺寸
         * WebView 下自动检测竖屏(w<h)并交换为横屏逻辑空间(h,w)
         * 这样 FIXED_HEIGHT 设计分辨率 1920x1080 才能正确缩放到全屏
         */
        _getPhysicalSize: function () {
            let w = window.innerWidth;
            let h = window.innerHeight;
            if (w <= 0 || h <= 0) {
                w = document.documentElement.clientWidth || screen.width;
                h = document.documentElement.clientHeight || screen.height;
            }
            if (w <= 0 || h <= 0) return { width: 0, height: 0 };

            // WebView 下: 竖屏手机(w < h) → 交换为横屏逻辑空间
            if (ScreenAdapter._detectWebView() && w < h) {
                let tmp = w; w = h; h = tmp;
                cc.log('[ScreenAdapter] WebView 竖屏检测, 交换为横屏逻辑: ' + w + 'x' + h);
            }
            return { width: w, height: h };
        },

        /**
         * 设置 Canvas CSS 尺寸 + 父容器样式
         * 纯 DOM 操作，不触发引擎 resize 事件
         */
        _applyCanvasCSS: function (w, h) {
            let canvas = document.getElementById('GameCanvas');
            if (!canvas) canvas = document.querySelector('canvas');
            if (!canvas) return;

            let parent = canvas.parentElement;
            if (parent) {
                parent.style.position = 'fixed';
                parent.style.left = '0';
                parent.style.top = '0';
                parent.style.width = '100%';
                parent.style.height = '100%';
                parent.style.overflow = 'hidden';
                parent.style.backgroundColor = '#000';
                parent.style.margin = '0';
                parent.style.padding = '0';
            }

            canvas.style.display = 'block';
            canvas.style.backgroundColor = '#000';
            canvas.style.zIndex = '1';
            canvas.style.margin = '0';
            canvas.style.padding = '0';
            canvas.style.transform = '';
            canvas.style.transformOrigin = '';
            canvas.style.position = 'absolute';
            canvas.style.left = '0';
            canvas.style.top = '0';
            canvas.style.width = w + 'px';
            canvas.style.height = h + 'px';

            ScreenAdapter._nLastCanvasW = w;
            ScreenAdapter._nLastCanvasH = h;
        },

        /**
         * 唯一安全的 setFrameSize 入口
         * 先检查尺寸是否真的变化，没变就跳过 —— 防止无效调用触发 Widget 循环
         */
        _safeSetFrameSize: function (w, h) {
            if (w <= 0 || h <= 0) return false;
            if (w === ScreenAdapter._nLastFrameW && h === ScreenAdapter._nLastFrameH) {
                return false; // 尺寸未变，跳过
            }
            cc.log('[ScreenAdapter] setFrameSize: ' + w + 'x' + h + ' (prev: ' +
                ScreenAdapter._nLastFrameW + 'x' + ScreenAdapter._nLastFrameH + ')');
            cc.view.setFrameSize(w, h);
            ScreenAdapter._nLastFrameW = w;
            ScreenAdapter._nLastFrameH = h;
            return true;
        },

        /**
         * 手动监听 window.resize —— 替代引擎 resizeWithBrowserSize(true)
         * 引擎的 resizeWithBrowserSize 会触发 setFrameSize → refreshWidgetOnResized → emit onResized
         * → 回到 setFrameSize，形成死循环。我们自己监听 window.resize 并加防抖，切断循环。
         */
        _bindManualResize: function () {
            if (ScreenAdapter._bManualResizeBound) return;
            ScreenAdapter._bManualResizeBound = true;

            let _pending = false;
            let onResize = function () {
                if (_pending) return; // 防抖: 一帧内多次触发只处理一次
                _pending = true;
                requestAnimationFrame(function () {
                    _pending = false;
                    if (ScreenAdapter._bSizeMonitorStopped) return;
                    if (!cc || !cc.view) return;

                    let size = ScreenAdapter._getPhysicalSize();
                    if (size.width <= 0 || size.height <= 0) return;

                    // 关键: 用 _safeSetFrameSize 带变化检测，防止无效调用触发 Widget 循环
                    let changed = ScreenAdapter._safeSetFrameSize(size.width, size.height);
                    // 无论 frameSize 是否变化，CSS 都要刷新（方向变了可能需要重新排版）
                    ScreenAdapter._applyCanvasCSS(size.width, size.height);

                    if (changed) {
                        cc.log('[ScreenAdapter] manual window.resize applied: ' + size.width + 'x' + size.height);
                    }
                });
            };

            window.addEventListener('resize', onResize, false);
            // orientationchange 也监听一下（移动端方向变化事件）
            window.addEventListener('orientationchange', onResize, false);
            cc.log('[ScreenAdapter] 已绑定手动 window.resize 监听');
        },

        /**
         * WebView 启动阶段尺寸校准定时器
         * 只在 init 前几秒运行，之后 stopSizeMonitor 停掉
         */
        _startWebViewSizeMonitor: function () {
            if (ScreenAdapter._bSizeMonitorStopped) return;
            if (ScreenAdapter._nWebViewCheckTimer > 0) return;

            ScreenAdapter._nWebViewCheckCount = 0;
            ScreenAdapter._nLastFrameW = 0;
            ScreenAdapter._nLastFrameH = 0;

            ScreenAdapter._nWebViewCheckTimer = setInterval(function () {
                ScreenAdapter._nWebViewCheckCount++;
                if (ScreenAdapter._bSizeMonitorStopped) {
                    clearInterval(ScreenAdapter._nWebViewCheckTimer);
                    ScreenAdapter._nWebViewCheckTimer = 0;
                    return;
                }

                let size = ScreenAdapter._getPhysicalSize();
                if (size.width > 0 && size.height > 0) {
                    let changed = ScreenAdapter._safeSetFrameSize(size.width, size.height);
                    if (changed) {
                        ScreenAdapter._applyCanvasCSS(size.width, size.height);
                        cc.log('[ScreenAdapter] WebView 校准 #' + ScreenAdapter._nWebViewCheckCount +
                            ': frame=' + size.width + 'x' + size.height);
                    }
                }

                if (ScreenAdapter._nWebViewCheckCount >= 25) {
                    clearInterval(ScreenAdapter._nWebViewCheckTimer);
                    ScreenAdapter._nWebViewCheckTimer = 0;
                    cc.log('[ScreenAdapter] WebView 初始尺寸校准完成');
                }
            }, 200);
        },
    },

    init: function () {
        if (this._bInited) {
            if (cc.sys.isBrowser) {
                let size = ScreenAdapter._getPhysicalSize();
                ScreenAdapter._applyCanvasCSS(size.width, size.height);
            }
            return;
        }
        this._bInited = true;

        let isWebView = ScreenAdapter._detectWebView();
        cc.log('[ScreenAdapter] init, WebView=' + isWebView + ', UA=' +
            (typeof navigator !== 'undefined' ? navigator.userAgent.substring(0, 80) : 'N/A'));

        // 设计分辨率 + 适配策略
        let policy = isWebView
            ? cc.ResolutionPolicy.FIXED_HEIGHT
            : cc.ResolutionPolicy.FIXED_WIDTH;

        cc.view.setDesignResolutionSize(
            ScreenAdapter._nStandardScreenWidth,
            ScreenAdapter._nStandardScreenHeight,
            policy
        );

        if (cc.sys.isBrowser) {
            // ====== 关键修复 #1: 关闭引擎自动 resize 监听 ======
            // 这是死循环的根源。改由我们自己监听 window.resize。
            cc.view.resizeWithBrowserSize(false);

            // ====== 关键修复 #2: setResizeCallback 只做 CSS 调整，不调 setFrameSize ======
            // 引擎内部某些操作(比如 Widget 刷新)可能触发 _resizeEvent → setResizeCallback
            // 如果回调里再 setFrameSize 就会回到 refreshWidgetOnResized → 循环
            cc.view.setResizeCallback(function () {
                let size = ScreenAdapter._getPhysicalSize();
                ScreenAdapter._applyCanvasCSS(size.width, size.height);
                cc.log('[ScreenAdapter] setResizeCallback (CSS only): ' + size.width + 'x' + size.height);
            });

            // ====== 关键修复 #3: 自己绑定 window.resize，带防抖和变化检测 ======
            ScreenAdapter._bindManualResize();

            // ====== 初始化: 一次性设置正确的物理帧尺寸 ======
            // WebView 下 _getPhysicalSize 会自动交换竖屏 w/h → 横屏逻辑空间
            let initSize = ScreenAdapter._getPhysicalSize();
            ScreenAdapter._safeSetFrameSize(initSize.width, initSize.height);
            ScreenAdapter._applyCanvasCSS(initSize.width, initSize.height);

            if (isWebView) {
                // WebView: 启动初始尺寸校准（前 5 秒，之后 stopSizeMonitor 停掉）
                ScreenAdapter._startWebViewSizeMonitor();
                cc.log('[ScreenAdapter] WebView 模式: FIXED_HEIGHT, design=1920x1080, frame=' +
                    initSize.width + 'x' + initSize.height + ' (竖屏已交换)');
            } else {
                cc.log('[ScreenAdapter] 浏览器模式: FIXED_WIDTH, design=1920x1080, frame=' +
                    initSize.width + 'x' + initSize.height);
            }

            // ====== 场景切换/回前台时重新校准 ======
            cc.game.on(cc.game.EVENT_SHOW, function () {
                if (ScreenAdapter._bSizeMonitorStopped) return;
                if (!cc || !cc.view) return;
                // 回前台时确保引擎自动 resize 仍然关闭
                try { cc.view.resizeWithBrowserSize(false); } catch (e) {}
                let size = ScreenAdapter._getPhysicalSize();
                ScreenAdapter._safeSetFrameSize(size.width, size.height);
                ScreenAdapter._applyCanvasCSS(size.width, size.height);
                cc.log('[ScreenAdapter] EVENT_SHOW: re-calibrate ' + size.width + 'x' + size.height);
            });

            cc.director.on(cc.Director.EVENT_AFTER_SCENE_LAUNCH, function () {
                if (ScreenAdapter._bSizeMonitorStopped) return;
                let size = ScreenAdapter._getPhysicalSize();
                ScreenAdapter._safeSetFrameSize(size.width, size.height);
                ScreenAdapter._applyCanvasCSS(size.width, size.height);
                // 场景加载完成，停止持续校准
                ScreenAdapter.stopSizeMonitor();
                cc.log('[ScreenAdapter] EVENT_AFTER_SCENE_LAUNCH: final calibrate ' + size.width + 'x' + size.height + ', monitor stopped');
            });
        }
    },
});

module.exports = ScreenAdapter;
