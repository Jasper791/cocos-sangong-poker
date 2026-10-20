/**
 * 三公 - 屏幕/浏览器/WebView 横屏适配管理器
 *
 * 与炸金花项目保持同一套方案（已验证解决 resize 回调死循环）:
 *   - 始终使用 1920x1080 设计分辨率
 *   - WebView: FIXED_HEIGHT 策略 + setOrientation(LANDSCAPE)，旋转及触摸坐标换算完全交给引擎
 *   - 浏览器: FIXED_WIDTH 策略
 *   - 不启用 resizeWithBrowserSize(true)，尺寸统一由 setResizeCallback + 启动期轮询管理
 *   - 所有 setFrameSize 调用都带"尺寸未变化则跳过"的去重判断
 *   - 不手动改 canvas 尺寸 / 容器 margin / transform / overflow，只设背景色
 *   - 对外接口不变: getInstance / preInit / init / stopSizeMonitor / isSizeMonitorStopped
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
        _nLastWidth: 0,
        _nLastHeight: 0,
        _bSizeMonitorStopped: false,
        // 用于 _forceSetWebViewFrameSize 的去重判断，防止 resize 回调死循环
        _nLastForceWidth: 0,
        _nLastForceHeight: 0,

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

            // 拦截全屏请求
            ScreenAdapter._blockFullscreenRequests();

            if (!cc.sys.isBrowser) return;

            try { cc.view.enableAutoFullScreen(false); } catch (e) {}

            ScreenAdapter._setupViewportMeta();
            ScreenAdapter._setupBrowserEnv();
            ScreenAdapter._setupAudioResumeOnInteraction();

            // WebView 下预设置 Canvas CSS 尺寸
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

            cc.log('[ScreenAdapter] 尺寸监测已停止 (resize回调保留)');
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

        _getPhysicalSize() {
            let w = window.innerWidth;
            let h = window.innerHeight;
            if (w <= 0 || h <= 0) {
                w = document.documentElement.clientWidth || screen.width;
                h = document.documentElement.clientHeight || screen.height;
            }
            return { width: w, height: h };
        },

        _forceSetWebViewFrameSize() {
            if (ScreenAdapter._bSizeMonitorStopped) return;
            if (!ScreenAdapter._detectWebView()) return;

            let size = ScreenAdapter._getPhysicalSize();
            if (size.width <= 0 || size.height <= 0) return;

            // 修复: 之前这里无条件调用 setFrameSize，而 setFrameSize 触发的引擎内部
            // onResized 在部分 WebView(如 TP 钱包)里会被当成一次新的 resize 事件，
            // 再次调用到 setResizeCallback -> _forceSetWebViewFrameSize -> setFrameSize
            // ...形成死循环，最终 "Maximum call stack size exceeded"。
            // 加上尺寸未变化时直接跳过的判断，从源头切断这个反复触发的链路。
            if (size.width === ScreenAdapter._nLastForceWidth && size.height === ScreenAdapter._nLastForceHeight) {
                return;
            }
            ScreenAdapter._nLastForceWidth = size.width;
            ScreenAdapter._nLastForceHeight = size.height;

            cc.view.setFrameSize(size.width, size.height);

            // 修复: TP 钱包等 WebView 里, 浏览器可视区域始终是竖屏形状(width<height)
            // 且不会随手机物理转向而互换宽高。要让设计上是横屏的游戏正确显示,
            // 必须依赖引擎自带的"设备方向不匹配时自动用 CSS rotate(90deg) 旋转
            // canvas 容器"的机制 —— 这套机制内置了正确的触摸坐标换算, 不能自己另外
            // 手写一套旋转, 否则会重现之前"点击位置和视觉位置对不上"的问题。
            // 引擎判断要不要旋转是基于调用 setOrientation 那一刻的帧尺寸, 所以
            // 每次 setFrameSize 换了新尺寸之后, 都要重新调用一次 setOrientation
            // 让引擎用最新尺寸重新判断并应用/更新旋转。
            cc.view.setOrientation(cc.macro.ORIENTATION_LANDSCAPE);

            // 注意: 不再调用 _updateCanvasCSSSize() 手动设置 canvas 的 width/height。
            // canvas 的尺寸和 transform 完全交给引擎自己管理(setFrameSize +
            // setOrientation + 当前的 ResolutionPolicy 会自动算好), 我们的代码只
            // 负责管外层容器的背景/铺满全屏, 不要跟引擎抢着改 canvas 本身。
        },

        _startWebViewSizeMonitor() {
            if (ScreenAdapter._bSizeMonitorStopped) return;
            if (ScreenAdapter._nWebViewCheckTimer > 0) return;

            ScreenAdapter._nWebViewCheckCount = 0;
            ScreenAdapter._nLastWidth = 0;
            ScreenAdapter._nLastHeight = 0;

            ScreenAdapter._nWebViewCheckTimer = setInterval(function () {
                ScreenAdapter._nWebViewCheckCount++;

                let size = ScreenAdapter._getPhysicalSize();
                if (size.width > 0 && size.height > 0) {
                    if (size.width !== ScreenAdapter._nLastWidth || size.height !== ScreenAdapter._nLastHeight) {
                        cc.log('[ScreenAdapter] WebView 尺寸监测: ' + size.width + 'x' + size.height + ' (第 ' + ScreenAdapter._nWebViewCheckCount + ' 次)');
                        ScreenAdapter._forceSetWebViewFrameSize();
                        ScreenAdapter._adjustCanvas();
                        ScreenAdapter._nLastWidth = size.width;
                        ScreenAdapter._nLastHeight = size.height;
                    }
                }

                // 5 秒后停止（25 次 × 200ms）
                if (ScreenAdapter._nWebViewCheckCount >= 25) {
                    clearInterval(ScreenAdapter._nWebViewCheckTimer);
                    ScreenAdapter._nWebViewCheckTimer = 0;
                    cc.log('[ScreenAdapter] WebView 尺寸监测完成');
                }
            }, 200);
        },

        _adjustCanvas() {
            if (ScreenAdapter._bSizeMonitorStopped) return;

            let canvas = document.getElementById('GameCanvas');
            if (!canvas) canvas = document.querySelector('canvas');
            if (!canvas) return;

            // 修复: 引擎在把设计上的横屏游戏旋转到竖屏窗口时, 会对
            // #Cocos2dGameContainer 设置 transform: rotate(90deg), 并通过
            // margin-left = 帧高度 把旋转后跑到屏幕左侧之外的画面推回屏幕内,
            // 同时把容器和 canvas 的 width/height 设成(交换后的)帧尺寸。
            // 之前这里把容器的 margin 清零、width/height 设为 100%、overflow 设为
            // hidden, 相当于把引擎的这些修正全部覆盖掉: 画面旋转后停留在屏幕左侧
            // 之外(getBoundingClientRect().left = -409), 于是整屏只剩背景色。
            // (另外 style-mobile.css 里也注明容器上不能设 overflow, 否则旋转后
            // 子元素会被裁掉。)
            // 因此这里对容器只设背景色, 尺寸/margin/transform/overflow 一律不碰,
            // 对 canvas 也只设跟尺寸旋转无关的样式。
            let parent = canvas.parentElement;
            if (parent) {
                parent.style.backgroundColor = '#000';
            }

            canvas.style.display = 'block';
            canvas.style.backgroundColor = '#000';
        },
    },

    /**
     * 场景 onLoad 阶段调用
     *
     * WebView: FIXED_HEIGHT + 1920x1080 + setOrientation(LANDSCAPE)
     * 浏览器: FIXED_WIDTH + 1920x1080
     * 原生: 不处理
     */
    init() {
        if (this._bInited) {
            if (cc.sys.isBrowser) {
                ScreenAdapter._adjustCanvas();
            }
            return;
        }
        this._bInited = true;

        let isWebView = ScreenAdapter._detectWebView();

        // 选择适配策略
        // WebView: FIXED_HEIGHT（保持高度 1080，按高度缩放）
        // 浏览器: FIXED_WIDTH（保持宽度 1920，按宽度缩放）
        let policy = isWebView
            ? cc.ResolutionPolicy.FIXED_HEIGHT
            : cc.ResolutionPolicy.FIXED_WIDTH;

        cc.view.setDesignResolutionSize(
            ScreenAdapter._nStandardScreenWidth,
            ScreenAdapter._nStandardScreenHeight,
            policy
        );

        if (cc.sys.isBrowser) {
            ScreenAdapter._adjustCanvas();

            if (isWebView) {
                // WebView: 设置横屏方向。
                // 修复: 不再启用 resizeWithBrowserSize(true)。引擎内置的这个开关会
                // 监听浏览器 resize 事件并自行调用 setFrameSize，跟下面我们自己的
                // setResizeCallback + _startWebViewSizeMonitor 各自独立地去改尺寸，
                // 两条路径互相触发，在 TP 钱包这类 WebView 里会形成死循环导致
                // "Maximum call stack size exceeded"。既然尺寸已经由我们自己的轮询
                // 和 resize 回调统一管理(且都带了去重判断)，这里就不需要引擎再重复监听了。
                cc.view.resizeWithBrowserSize(false);
                cc.view.setOrientation(cc.macro.ORIENTATION_LANDSCAPE);

                // 通过引擎 API 设置物理帧尺寸
                ScreenAdapter._forceSetWebViewFrameSize();

                // 启动 WebView 尺寸监测循环
                ScreenAdapter._startWebViewSizeMonitor();

                cc.log('[ScreenAdapter] WebView 模式: FIXED_HEIGHT + 1920x1080, frame=' +
                    ScreenAdapter._getPhysicalSize().width + 'x' + ScreenAdapter._getPhysicalSize().height);
            } else {
                // 普通浏览器: 直接使用窗口尺寸
                let size = ScreenAdapter._getPhysicalSize();
                cc.view.setFrameSize(size.width, size.height);

                cc.log('[ScreenAdapter] 浏览器模式: FIXED_WIDTH + 1920x1080, frame=' + size.width + 'x' + size.height);
            }

            // 统一的 resize 回调
            cc.view.setResizeCallback(function () {
                ScreenAdapter._adjustCanvas();
                if (ScreenAdapter._detectWebView()) {
                    ScreenAdapter._forceSetWebViewFrameSize();
                }
            });

            cc.game.on(cc.game.EVENT_SHOW, function () {
                if (ScreenAdapter._bSizeMonitorStopped) return;
                if (ScreenAdapter._detectWebView()) {
                    // 修复: 同上，不再重新打开 resizeWithBrowserSize，避免和
                    // 自管理的 resize 逻辑互相触发死循环。
                    cc.view.setOrientation(cc.macro.ORIENTATION_LANDSCAPE);
                    ScreenAdapter._adjustCanvas();
                    ScreenAdapter._forceSetWebViewFrameSize();
                }
            });

            cc.director.on(cc.Director.EVENT_AFTER_SCENE_LAUNCH, function () {
                if (ScreenAdapter._bSizeMonitorStopped) return;
                if (ScreenAdapter._detectWebView()) {
                    cc.view.setOrientation(cc.macro.ORIENTATION_LANDSCAPE);
                    ScreenAdapter._adjustCanvas();
                    ScreenAdapter._forceSetWebViewFrameSize();
                } else {
                    ScreenAdapter._adjustCanvas();
                }
            });
        }
    },
});

module.exports = ScreenAdapter;
