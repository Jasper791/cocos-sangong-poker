/**
 * Web3WalletManager - 钱包连接与签名工具（JS 版本，兼容 Cocos Creator 2.x）
 * 支持 MetaMask / TrustWallet / TokenPocket / Coinbase / Binance / OKX / MathWallet / Bitget / App 注入钱包
 * -------------------------------------------------------
 * 调用链路：
 *   connectWallet()      : eth_requestAccounts 获取用户地址
 *   signChallenge(msg)   : personal_sign 对消息签名
 *   accountsChanged 事件 : 监听用户钱包地址切换
 */
(function () {
    const WalletProviderType = cc.Enum({
        NONE: 'none',
        TOKENPOCKET: 'tokenpocket',
        TRUST_WALLET: 'trust_wallet',
        COINBASE: 'coinbase',
        BINANCE: 'binance',
        OKX: 'okx',
        METAMASK: 'metamask',
        MATH_WALLET: 'math_wallet',
        BITGET: 'bitget',
        APP_INJECTED: 'app_injected',
        UNKNOWN: 'unknown'
    });

    const STORAGE_KEY = 'mahjong_wallet_address';

    function Web3WalletManager() {
        this._isConnected = false;
        this._walletAddress = '';
        this._currentNonce = '';
        this._currentChallenge = '';
        this._providerType = WalletProviderType.NONE;
        this._bAccountsListenerSetup = false;

        this._loadWalletFromStorage();
        this._setupAccountsChangedListener();
    }

    let _instance = null;
    Web3WalletManager.getInstance = function () {
        if (_instance === null) {
            _instance = new Web3WalletManager();
        }
        return _instance;
    };

    // ======================================================================
    //                           工具方法
    // ======================================================================
    Web3WalletManager.prototype._isBrowserEnv = function () {
        return typeof window !== 'undefined';
    };

    /**
     * 统一获取钱包 provider 对象（兼容多种注入方式）
     *
     * 检测顺序:
     *   1. window.richmanWallet        (宿主 App JS Bridge — Richman Studios 约定)
     *   2. window.ethereum             (EIP-1193 标准 — MetaMask/新版 TP/Trust/OKX 等)
     *   3. Android addJavascriptInterface 桥接对象:
     *      window.Android / window.JSBridge / window.NativeBridge / window.WalletBridge /
     *      window.richmanBridge / window.appBridge / window.Bridge
     *   4. iOS WKWebView messageHandlers:
     *      window.webkit.messageHandlers.*
     *   5. 各钱包 App 非标准注入对象:
     *      TokenPocket / TrustWeb3Provider / okxwallet / mathwallet / bitkeep / imToken / ...
     *   6. 旧版 web3.currentProvider 兼容
     *
     * 注意: Android/iOS 原生桥接对象不遵循 EIP-1193, 后续 connect/sign 时需要特殊处理
     *
     * @returns {Object|null} provider 对象 (需至少有 request/sendAsync/connect/sign 之一)
     */
    Web3WalletManager.prototype.getWalletProvider = function () {
        if (!this._isBrowserEnv()) return null;
        const win = window;

        // 1. Richman Studios 宿主 App Bridge (最高优先级)
        if (typeof win.richmanWallet !== 'undefined' && win.richmanWallet) {
            return win.richmanWallet;
        }

        // 2. EIP-1193 标准 provider (新版钱包 App 都注入 window.ethereum)
        if (typeof win.ethereum !== 'undefined' && win.ethereum) {
            return win.ethereum;
        }

        // 3. Android addJavascriptInterface 桥接对象
        const androidBridgeNames = [
            'Android',        // 最通用的 Android bridge 名
            'JSBridge',       // 常见命名
            'NativeBridge',   // 常见命名
            'WalletBridge',   // 钱包专用 bridge
            'richmanBridge',  // Richman 可能用的变体
            'RichmanBridge',
            'richmanApp',
            'RichmanApp',
            'appBridge',
            'AppBridge',
            'Bridge',
            'WebViewBridge',
            'NativeInterface',
            'WebAppInterface'
        ];
        for (let i = 0; i < androidBridgeNames.length; i++) {
            const name = androidBridgeNames[i];
            if (typeof win[name] !== 'undefined' && win[name]) {
                // 检查是否有钱包相关方法 (getAddress, sign, connect, request, sendAsync 等)
                const obj = win[name];
                const hasWalletMethod =
                    typeof obj.request === 'function' ||
                    typeof obj.sendAsync === 'function' ||
                    typeof obj.connect === 'function' ||
                    typeof obj.getAddress === 'function' ||
                    typeof obj.sign === 'function' ||
                    typeof obj.signMessage === 'function' ||
                    typeof obj.personal_sign === 'function' ||
                    typeof obj.eth_accounts === 'function' ||
                    typeof obj.eth_requestAccounts === 'function';
                if (hasWalletMethod) {
                    cc.log('[Web3WalletManager] 检测到 Android bridge: window.' + name);
                    return obj;
                }
                // 递归找子对象
                if (obj.ethereum) return obj.ethereum;
                if (obj.wallet) return obj.wallet;
                if (obj.provider) return obj.provider;
            }
        }

        // 4. iOS WKWebView messageHandlers (异步桥接模式)
        if (typeof win.webkit !== 'undefined' && win.webkit && win.webkit.messageHandlers) {
            const handlers = win.webkit.messageHandlers;
            const iosHandlerNames = [
                'richmanWallet',
                'richmanBridge',
                'WalletBridge',
                'JSBridge',
                'NativeBridge',
                'AppBridge',
                'Bridge',
                'wallet',
                'ethereum',
                'provider'
            ];
            for (let j = 0; j < iosHandlerNames.length; j++) {
                const hName = iosHandlerNames[j];
                if (typeof handlers[hName] !== 'undefined' && handlers[hName]) {
                    cc.log('[Web3WalletManager] 检测到 iOS messageHandlers: webkit.messageHandlers.' + hName);
                    // iOS messageHandlers 只有 postMessage 方法, 需要包装成 EIP-1193 风格
                    return this._wrapIOSHandler(handlers[hName]);
                }
            }
        }

        // 5. 各钱包 App 非标准注入对象（旧版或特定版本）
        const walletCandidates = [
            'TokenPocket',           // 旧版 TokenPocket App 内浏览器
            'TrustWeb3Provider',     // TrustWallet App
            'TrustProvider',         // TrustWallet 别名
            'okxwallet',             // OKX Wallet App 内浏览器
            'mathwallet',            // MathWallet App
            'bitkeep',               // Bitget Wallet (原名 BitKeep)
            'imToken',               // imToken App
            'ONEINCH',               // 1inch
            'Dapper',                // Dapper Wallet
            'Fortmatic',             // Fortmatic (已归档)
            'squarelink',            // Squarelink (已归档)
            'confluxPortal',         // ConfluxPortal
            'FUSIONProvider',        // Fusion
            'EosEthereumRpc'         // EOS EVM
        ];
        for (let k = 0; k < walletCandidates.length; k++) {
            const name2 = walletCandidates[k];
            if (typeof win[name2] !== 'undefined' && win[name2]) {
                if (typeof win[name2].request === 'function' ||
                    typeof win[name2].sendAsync === 'function' ||
                    typeof win[name2].enable === 'function') {
                    return win[name2];
                }
                if (typeof win[name2].ethereum !== 'undefined' && win[name2].ethereum) {
                    return win[name2].ethereum;
                }
            }
        }

        // 6. 旧版 web3 对象（Web3.js 0.x 兼容）
        if (typeof win.web3 !== 'undefined' && win.web3 &&
            typeof win.web3.currentProvider !== 'undefined' && win.web3.currentProvider) {
            return win.web3.currentProvider;
        }

        return null;
    };

    /**
     * 将 iOS messageHandlers 包装成 EIP-1193 风格 provider
     * iOS WKWebView bridge 是异步的, 只能 postMessage + 等回调
     * 这里做一个简单包装, 实际回调需要宿主 App 注入 window.onWalletResponse 等全局函数
     */
    Web3WalletManager.prototype._wrapIOSHandler = function (handler) {
        const self = this;
        return {
            __iosHandler: handler,
            isIOSBridge: true,
            request: function (args) {
                return new Promise(function (resolve, reject) {
                    const msgId = 'ios_' + Date.now() + '_' + Math.random().toString(36).substr(2, 6);
                    // 注册临时回调
                    window['__wallet_resolve_' + msgId] = resolve;
                    window['__wallet_reject_' + msgId] = reject;
                    try {
                        handler.postMessage({
                            id: msgId,
                            method: args.method,
                            params: args.params || [],
                            type: 'eth_request'
                        });
                        // 超时兜底
                        setTimeout(function () {
                            if (window['__wallet_resolve_' + msgId]) {
                                delete window['__wallet_resolve_' + msgId];
                                delete window['__wallet_reject_' + msgId];
                                reject(new Error('iOS 钱包桥接超时 (5000ms)'));
                            }
                        }, 5000);
                    } catch (e) {
                        reject(e);
                    }
                });
            },
            connect: function () {
                return new Promise(function (resolve, reject) {
                    const msgId = 'ios_connect_' + Date.now();
                    window['__wallet_resolve_' + msgId] = resolve;
                    window['__wallet_reject_' + msgId] = reject;
                    try {
                        handler.postMessage({id: msgId, method: 'connect', type: 'wallet_connect'});
                        setTimeout(function () {
                            if (window['__wallet_resolve_' + msgId]) {
                                delete window['__wallet_resolve_' + msgId];
                                delete window['__wallet_reject_' + msgId];
                                reject(new Error('iOS 钱包连接超时'));
                            }
                        }, 5000);
                    } catch (e) { reject(e); }
                });
            }
        };
    };

    /**
     * 诊断 WebView 环境下的 JS Bridge 注入状态
     * 可以在 vConsole 中调用: Global.Web3WalletManager.diagnoseWebViewBridge()
     * 或直接: cc._instances[Object.keys(cc._instances).find(k=>k.indexOf('Web3')>=0)]?.diagnoseWebViewBridge()
     */
    Web3WalletManager.prototype.diagnoseWebViewBridge = function () {
        const report = [];
        const win = window;
        report.push('=== WebView Bridge 诊断 ===');
        report.push('UA: ' + (typeof navigator !== 'undefined' ? navigator.userAgent : 'N/A'));
        report.push('isWebView: ' + this._isWebViewEnv());
        report.push('');
        report.push('--- 检测 window 上的钱包相关属性 ---');

        const allNames = [
            'richmanWallet', 'richmanBridge', 'richmanApp',
            'ethereum', 'web3',
            'Android', 'JSBridge', 'NativeBridge', 'WalletBridge',
            'appBridge', 'Bridge', 'WebViewBridge', 'NativeInterface',
            'WebAppInterface', 'Native',
            'TokenPocket', 'TrustWeb3Provider', 'TrustProvider',
            'okxwallet', 'mathwallet', 'bitkeep', 'imToken',
            'ONEINCH', 'Dapper', 'confluxPortal', 'FUSIONProvider',
            'EosEthereumRpc'
        ];

        for (let i = 0; i < allNames.length; i++) {
            const name = allNames[i];
            const exists = typeof win[name] !== 'undefined' && win[name];
            if (exists) {
                const obj = win[name];
                const methods = [];
                ['request', 'sendAsync', 'connect', 'getAddress', 'sign', 'signMessage',
                 'personal_sign', 'eth_accounts', 'eth_requestAccounts', 'enable', 'on']
                    .forEach(function (m) {
                        if (typeof obj[m] === 'function') methods.push(m);
                    });
                report.push('  ✅ window.' + name + ' — 方法: [' + methods.join(', ') + ']');
            } else {
                report.push('  ❌ window.' + name);
            }
        }

        // iOS messageHandlers
        if (typeof win.webkit !== 'undefined' && win.webkit && win.webkit.messageHandlers) {
            report.push('');
            report.push('--- iOS webkit.messageHandlers ---');
            for (const key in win.webkit.messageHandlers) {
                if (win.webkit.messageHandlers.hasOwnProperty(key)) {
                    report.push('  ✅ webkit.messageHandlers.' + key);
                }
            }
        }

        report.push('');
        report.push('--- 当前 detectProvider 结果 ---');
        const provider = this.getWalletProvider();
        report.push('  provider: ' + (provider ? 'FOUND (' + (provider.isIOSBridge ? 'iOS bridge' : 'native object') + ')' : 'null'));
        report.push('  providerType: ' + this.detectProvider());

        const text = report.join('\n');
        cc.log(text);
        // 同时输出到 document 方便 vConsole 显示
        try {
            if (typeof console !== 'undefined' && console.log) {
                console.log(text);
            }
        } catch (e) {}
        return text;
    };

    Web3WalletManager.prototype._hasAppWallet = function () {
        return this.getWalletProvider() !== null;
    };

    Web3WalletManager.prototype._getAppWallet = function () {
        return this.getWalletProvider();
    };

    Web3WalletManager.prototype._stringToHex = function (str) {
        let hex = '';
        for (let i = 0; i < str.length; i++) {
            hex += str.charCodeAt(i).toString(16).padStart(2, '0');
        }
        return '0x' + hex;
    };

    Web3WalletManager.prototype._loadWalletFromStorage = function () {
        try {
            if (typeof cc === 'object' && cc.sys && cc.sys.localStorage) {
                const saved = cc.sys.localStorage.getItem(STORAGE_KEY);
                if (saved && (typeof saved === 'string') && saved.indexOf('0x') === 0) {
                    this._walletAddress = saved;
                    this._isConnected = false;
                }
                return;
            }
            if (typeof localStorage !== 'undefined') {
                const saved = localStorage.getItem(STORAGE_KEY);
                if (saved && saved.indexOf('0x') === 0) {
                    this._walletAddress = saved;
                    this._isConnected = false;
                }
            }
        } catch (e) {
            cc.log('[Web3WalletManager] 读取钱包地址失败:', e);
        }
    };

    Web3WalletManager.prototype._saveWalletToStorage = function (address) {
        try {
            if (typeof cc === 'object' && cc.sys && cc.sys.localStorage) {
                cc.sys.localStorage.setItem(STORAGE_KEY, address);
                return;
            }
            if (typeof localStorage !== 'undefined') {
                localStorage.setItem(STORAGE_KEY, address);
            }
        } catch (e) {
            cc.log('[Web3WalletManager] 保存钱包地址失败:', e);
        }
    };

    Web3WalletManager.prototype._removeWalletFromStorage = function () {
        try {
            if (typeof cc === 'object' && cc.sys && cc.sys.localStorage) {
                cc.sys.localStorage.removeItem(STORAGE_KEY);
                return;
            }
            if (typeof localStorage !== 'undefined') {
                localStorage.removeItem(STORAGE_KEY);
            }
        } catch (e) {
            cc.log('[Web3WalletManager] 清除钱包地址失败:', e);
        }
    };

    Web3WalletManager.prototype._detectSlowDevice = function () {
        try {
            let score = 0;
            const nav = (typeof navigator !== 'undefined') ? navigator : null;
            if (nav && nav.deviceMemory) {
                if (nav.deviceMemory <= 2) score += 2;
                else if (nav.deviceMemory <= 4) score += 1;
            }
            if (nav && nav.hardwareConcurrency) {
                if (nav.hardwareConcurrency <= 4) score += 2;
                else if (nav.hardwareConcurrency <= 6) score += 1;
            }
            if (nav && nav.userAgent && nav.userAgent.toLowerCase().indexOf('android') >= 0) {
                score += 1;
            }
            if (this._isWebViewEnv()) score += 1;
            return score >= 3;
        } catch (e) {
            return false;
        }
    };

    Web3WalletManager.prototype._isWebViewEnv = function () {
        try {
            if (typeof navigator === 'undefined') return false;
            const ua = navigator.userAgent.toLowerCase();
            const rules = [
                /wv\)/,
                /webview/,
                /version\/[\d.]+ mobile.*safari/,
                /android.*applewebkit(?!.*version\/[\d.]+ mobile.*safari)/
            ];
            for (let i = 0; i < rules.length; i++) {
                if (rules[i].test(ua)) return true;
            }
            if (this._hasAppWallet()) return true;
            return false;
        } catch (e) {
            return false;
        }
    };

    Web3WalletManager.prototype._setupAccountsChangedListener = function () {
        if (this._bAccountsListenerSetup) return;
        this._bAccountsListenerSetup = true;
        try {
            if (!this._isBrowserEnv()) return;
            const provider = this.getWalletProvider();
            if (!provider || typeof provider.on !== 'function') return;
            const self = this;
            provider.on('accountsChanged', function (accounts) {
                cc.log('[Web3WalletManager] accountsChanged 事件触发, 新账号列表:', accounts);
                if (!accounts || accounts.length === 0) {
                    cc.log('[Web3WalletManager] 用户已断开钱包连接, 清除缓存');
                    self._isConnected = false;
                    self._walletAddress = '';
                    self._removeWalletFromStorage();
                    return;
                }
                const newAddr = accounts[0];
                if (newAddr && newAddr.toLowerCase() !== (self._walletAddress || '').toLowerCase()) {
                    cc.log('[Web3WalletManager] 钱包账号已切换: ' + self._walletAddress + ' -> ' + newAddr + ', 清除连接缓存');
                    self._isConnected = false;
                    self._walletAddress = '';
                    self._removeWalletFromStorage();
                }
            });
        } catch (e) {
            cc.log('[Web3WalletManager] 注册 accountsChanged 监听失败:', e);
        }
    };

    Web3WalletManager.prototype.getProviderType = function () {
        return this._providerType;
    };

    Web3WalletManager.prototype.detectProvider = function () {
        if (!this._isBrowserEnv()) return WalletProviderType.NONE;

        // 先统一拿 provider 对象（兼容多种注入方式）
        const provider = this.getWalletProvider();
        if (!provider) {
            cc.log('[Web3WalletManager] detectProvider: 未找到任何钱包 provider');
            return WalletProviderType.NONE;
        }

        // 通过 provider 的属性判断具体是哪种钱包
        try {
            if (typeof window.richmanWallet !== 'undefined') return WalletProviderType.APP_INJECTED;
            if (provider.isCoinbaseWallet || window.isCoinbaseBrowser) return WalletProviderType.COINBASE;
            if (provider.isBinance || typeof window.BinanceChain !== 'undefined') return WalletProviderType.BINANCE;
            if (typeof window.okxwallet !== 'undefined' || provider.isOkxWallet) return WalletProviderType.OKX;
            if (provider.isTokenPocket) return WalletProviderType.TOKENPOCKET;
            if (typeof window.TokenPocket !== 'undefined') return WalletProviderType.TOKENPOCKET;
            if (provider.isMathWallet) return WalletProviderType.MATH_WALLET;
            if (typeof window.mathwallet !== 'undefined') return WalletProviderType.MATH_WALLET;
            if (provider.isBitKeep) return WalletProviderType.BITGET;
            if (typeof window.bitkeep !== 'undefined') return WalletProviderType.BITGET;
            if (provider.isTrustWallet || provider.isTrust) return WalletProviderType.TRUST_WALLET;
            if (typeof window.TrustWeb3Provider !== 'undefined') return WalletProviderType.TRUST_WALLET;
            if (provider.isMetaMask) return WalletProviderType.METAMASK;
            if (typeof window.imToken !== 'undefined') return WalletProviderType.APP_INJECTED;
            if (typeof window.ethereum !== 'undefined') return WalletProviderType.APP_INJECTED;
            if (typeof window.web3 !== 'undefined') return WalletProviderType.APP_INJECTED;
        } catch (e) {
            cc.log('[Web3WalletManager] detectProvider 属性检测异常:', e);
        }

        // 有 provider 但无法识别类型，也算可用
        cc.log('[Web3WalletManager] detectProvider: 检测到 provider 但无法识别类型, 归类为 APP_INJECTED');
        return WalletProviderType.APP_INJECTED;
    };

    Web3WalletManager.prototype.isWalletAvailable = function () {
        return this.getWalletProvider() !== null;
    };

    /**
     * 等待钱包 provider 出现（处理宿主 App JS Bridge 注入延迟）
     * @param {number} maxDelayMs 最大等待时间，默认 3000ms
     * @param {number} intervalMs 轮询间隔，默认 200ms
     * @returns {Promise<boolean>} 是否检测到钱包
     */
    Web3WalletManager.prototype.waitForWalletAvailable = function (maxDelayMs, intervalMs) {
        maxDelayMs = maxDelayMs || 3000;
        intervalMs = intervalMs || 200;
        const self = this;
        return new Promise(function (resolve) {
            const provider = self.getWalletProvider();
            if (provider) {
                cc.log('[Web3WalletManager] waitForWalletAvailable: 立即检测到钱包');
                return resolve(true);
            }
            let elapsed = 0;
            const timer = setInterval(function () {
                elapsed += intervalMs;
                const p = self.getWalletProvider();
                if (p) {
                    clearInterval(timer);
                    cc.log('[Web3WalletManager] waitForWalletAvailable: 延迟 ' + elapsed + 'ms 后检测到钱包');
                    return resolve(true);
                }
                if (elapsed >= maxDelayMs) {
                    clearInterval(timer);
                    cc.log('[Web3WalletManager] waitForWalletAvailable: 等待 ' + maxDelayMs + 'ms 仍未检测到钱包');
                    return resolve(false);
                }
            }, intervalMs);
        });
    };

    Web3WalletManager.prototype._getCurrentAccount = function () {
        const self = this;
        return new Promise(function (resolve) {
            try {
                if (!self._isBrowserEnv()) return resolve('');
                const provider = self.getWalletProvider();
                if (!provider || typeof provider.request !== 'function') return resolve('');
                provider.request({method: 'eth_accounts'}).then(function (accounts) {
                    resolve((accounts && accounts.length > 0) ? accounts[0] : '');
                }).catch(function (e) {
                    cc.log('[Web3WalletManager] _getCurrentAccount 失败:', e && e.message ? e.message : e);
                    resolve('');
                });
            } catch (e) {
                resolve('');
            }
        });
    };

    /**
     * 连接钱包，返回钱包地址
     * 成功 -> resolve(address)
     * 失败 -> reject(err)
     */
    Web3WalletManager.prototype.connectWallet = function () {
        const self = this;
        return new Promise(function (resolve, reject) {
            self._getCurrentAccount().then(function (currentAddr) {
                if (self._isConnected && self._walletAddress) {
                    if (currentAddr && currentAddr.toLowerCase() === self._walletAddress.toLowerCase()) {
                        return resolve(self._walletAddress);
                    }
                    cc.log('[Web3WalletManager] 缓存地址 ' + self._walletAddress + ' 与当前账号 ' + currentAddr + ' 不一致, 重新连接');
                    self._isConnected = false;
                    self._walletAddress = '';
                }

                const providerType = self.detectProvider();

                function goConnect() {
                    try {
                        const provider = self.getWalletProvider();
                        if (!provider) {
                            return reject(new Error('未检测到可用的钱包提供者'));
                        }

                        // 优先调用 connect() 方法（某些钱包 App 特有）
                        if (typeof provider.connect === 'function') {
                            let promiseAddress = Promise.resolve(provider.connect());
                            promiseAddress.then(function (address) {
                                if (!address || typeof address !== 'string' || address.indexOf('0x') !== 0) {
                                    return reject(new Error('未获取到有效的钱包地址'));
                                }
                                self._providerType = providerType;
                                self._setConnected(address);
                                cc.log('[Web3WalletManager] 钱包连接成功 (connect), 地址:', address);
                                resolve(address);
                            }).catch(function (e) {
                                cc.log('[Web3WalletManager] connect() 失败, 尝试 request:', e && e.message ? e.message : e);
                                // connect 失败则 fallback 到 request eth_requestAccounts
                                self._doRequestAccounts(provider).then(resolve).catch(reject);
                            });
                            return;
                        }

                        // 标准 EIP-1193: 用 request 调用 eth_requestAccounts
                        self._doRequestAccounts(provider).then(resolve).catch(reject);
                    } catch (e) {
                        cc.log('[Web3WalletManager] 连接钱包失败(try/catch):', e && e.message ? e.message : e);
                        reject(e);
                    }
                }

                // WebView/钱包 App 环境下延迟一下（让 JS Bridge 稳定）
                if (self._isWebViewEnv()) {
                    const delay = self._detectSlowDevice() ? 1500 : 500;
                    cc.log('[Web3WalletManager] WebView 环境, 延迟 ' + delay + 'ms 后连接钱包');
                    setTimeout(goConnect, delay);
                } else {
                    goConnect();
                }
            }).catch(function (e) { reject(e); });
        });
    };

    Web3WalletManager.prototype._doRequestAccounts = function (provider) {
        const self = this;
        return new Promise(function (resolve, reject) {
            if (!provider) return reject(new Error('钱包 provider 为 null'));

            // 优先尝试 EIP-1193 request 方法
            if (typeof provider.request === 'function') {
                cc.log('[Web3WalletManager] 使用 Ethereum API (request eth_requestAccounts)');
                const bSlowDevice = self._detectSlowDevice();
                const maxRetries = bSlowDevice ? 5 : 3;
                const baseDelay = bSlowDevice ? 2000 : 1000;
                self._retryWithBackoff(function () {
                    return provider.request({method: 'eth_requestAccounts'}).then(function (result) {
                        if (!result || result.length === 0) throw new Error('未获取到账户列表');
                        return result;
                    });
                }, maxRetries, baseDelay).then(function (accounts) {
                    const address = (accounts && accounts.length > 0) ? accounts[0] : '';
                    if (!address || typeof address !== 'string' || address.indexOf('0x') !== 0) {
                        return reject(new Error('未获取到有效的钱包地址'));
                    }
                    self._providerType = self.detectProvider();
                    self._setConnected(address);
                    cc.log('[Web3WalletManager] 钱包连接成功 (request), 地址:', address);
                    resolve(address);
                }).catch(function (e) {
                    cc.log('[Web3WalletManager] request eth_requestAccounts 失败, 尝试 Android 直接方法:', e && e.message ? e.message : e);
                    // fallback: 尝试 Android 桥接的同步/异步方法
                    self._tryAndroidBridgeGetAddress(provider).then(resolve).catch(reject);
                });
                return;
            }

            // 没有 request 方法, 直接尝试 Android 桥接方法
            cc.log('[Web3WalletManager] provider 无 request 方法, 尝试 Android/iOS 桥接方法');
            self._tryAndroidBridgeGetAddress(provider).then(resolve).catch(reject);
        });
    };

    /**
     * 尝试 Android/iOS 原生桥接对象获取钱包地址
     * 宿主 App 可能注入的桥接对象有直接的方法调用 (同步或异步)
     */
    Web3WalletManager.prototype._tryAndroidBridgeGetAddress = function (provider) {
        const self = this;
        return new Promise(function (resolve, reject) {
            if (!provider) return reject(new Error('provider 为 null'));

            const methods = [
                // 1. 同步方法 (Android addJavascriptInterface 直接返回值)
                function () {
                    if (typeof provider.getAddress === 'function') {
                        cc.log('[Web3WalletManager] 尝试 provider.getAddress() (同步)');
                        try {
                            const addr = provider.getAddress();
                            if (addr && typeof addr === 'string' && addr.indexOf('0x') === 0) {
                                return addr;
                            }
                        } catch (e) { /* 忽略同步异常 */ }
                        // 可能返回 Promise
                        if (addr && typeof addr.then === 'function') {
                            return addr;
                        }
                        throw new Error('getAddress 返回无效');
                    }
                    throw new Error('getAddress 方法不存在');
                },
                // 2. eth_accounts 同步调用
                function () {
                    if (typeof provider.eth_accounts === 'function') {
                        cc.log('[Web3WalletManager] 尝试 provider.eth_accounts() (同步)');
                        try {
                            const result = provider.eth_accounts();
                            if (result && typeof result === 'string' && result.indexOf('0x') === 0) return result;
                            if (result && Array.isArray(result) && result.length > 0) return result[0];
                            if (result && typeof result.then === 'function') return result;
                        } catch (e) {}
                        throw new Error('eth_accounts 返回无效');
                    }
                    throw new Error('eth_accounts 方法不存在');
                },
                // 3. eth_requestAccounts 同步调用
                function () {
                    if (typeof provider.eth_requestAccounts === 'function') {
                        cc.log('[Web3WalletManager] 尝试 provider.eth_requestAccounts() (同步)');
                        try {
                            const result = provider.eth_requestAccounts();
                            if (result && typeof result === 'string' && result.indexOf('0x') === 0) return result;
                            if (result && Array.isArray(result) && result.length > 0) return result[0];
                            if (result && typeof result.then === 'function') return result;
                        } catch (e) {}
                        throw new Error('eth_requestAccounts 返回无效');
                    }
                    throw new Error('eth_requestAccounts 方法不存在');
                },
                // 4. connect() 方法
                function () {
                    if (typeof provider.connect === 'function') {
                        cc.log('[Web3WalletManager] 尝试 provider.connect()');
                        try {
                            const result = provider.connect();
                            if (result && typeof result.then === 'function') return result;
                            if (result && typeof result === 'string' && result.indexOf('0x') === 0) return result;
                        } catch (e) {}
                        throw new Error('connect 方法无效');
                    }
                    throw new Error('connect 方法不存在');
                }
            ];

            let idx = 0;
            let lastError = null;
            function next() {
                if (idx >= methods.length) {
                    cc.log('[Web3WalletManager] 所有 Android 桥接方法均失败, provider 方法列表:', Object.keys(provider));
                    return reject(new Error('宿主 App 钱包桥接对象无法获取地址 (已尝试 ' + methods.length + ' 种方法)'));
                }
                const m = methods[idx++];
                Promise.resolve().then(m).then(function (result) {
                    // 处理 Promise 结果
                    if (result && typeof result.then === 'function') {
                        return result.then(function (addr) {
                            if (addr && typeof addr === 'string' && addr.indexOf('0x') === 0) {
                                return addr;
                            }
                            if (addr && Array.isArray(addr) && addr.length > 0) {
                                const a = addr[0];
                                if (a && typeof a === 'string' && a.indexOf('0x') === 0) return a;
                            }
                            throw new Error('异步返回无效地址');
                        });
                    }
                    return result;
                }).then(function (address) {
                    if (address && typeof address === 'string' && address.indexOf('0x') === 0) {
                        self._providerType = self.detectProvider();
                        self._setConnected(address);
                        cc.log('[Web3WalletManager] Android 桥接钱包连接成功, 地址:', address);
                        return resolve(address);
                    }
                    throw new Error('地址格式无效');
                }).catch(function (e) {
                    lastError = e;
                    cc.log('[Web3WalletManager] Android 桥接方法 ' + idx + ' 失败:', e && e.message ? e.message : e);
                    next();
                });
            }
            next();
        });
    };

    Web3WalletManager.prototype.disconnectWallet = function () {
        this._isConnected = false;
        this._walletAddress = '';
        this._currentNonce = '';
        this._currentChallenge = '';
        this._removeWalletFromStorage();
    };

    Web3WalletManager.prototype.getWalletAddress = function () {
        return this._walletAddress;
    };

    Web3WalletManager.prototype.isConnected = function () {
        return this._isConnected;
    };

    /**
     * 签名消息
     * 成功 -> resolve(signature hex string)
     * 失败 -> reject(err)
     */
    Web3WalletManager.prototype.signChallenge = function (challenge) {
        const self = this;
        return new Promise(function (resolve, reject) {
            if (!self._walletAddress) {
                return reject(new Error('钱包未连接'));
            }
            try {
                const provider = self.getWalletProvider();
                if (!provider) {
                    return reject(new Error('未检测到可用的钱包提供者'));
                }

                let signaturePromise = null;
                // 优先用 provider 原生签名（App 注入钱包可能有自定义签名方法）
                const bSlowDevice = self._detectSlowDevice();
                const maxRetries = bSlowDevice ? 5 : 3;
                const baseDelay = bSlowDevice ? 2000 : 1000;

                if (typeof provider.signMessage === 'function' ||
                    typeof provider.sign === 'function' ||
                    typeof provider.personal_sign === 'function') {
                    signaturePromise = self._retryWithBackoff(function () {
                        return self._trySignWithAppWallet(provider, challenge);
                    }, maxRetries, baseDelay);
                } else if (typeof provider.request === 'function') {
                    signaturePromise = self._retryWithBackoff(function () {
                        return self._trySignWithEthereumAPI(provider, challenge);
                    }, maxRetries, baseDelay);
                } else {
                    return reject(new Error('钱包 provider 不支持签名方法'));
                }

                signaturePromise.then(function (signature) {
                    if (!signature || signature.length < 66) {
                        return reject(new Error('签名无效'));
                    }
                    cc.log('[Web3WalletManager] 签名成功, 签名长度:', signature.length);
                    resolve(signature);
                }).catch(function (e) {
                    cc.log('[Web3WalletManager] 签名失败:', e && e.message ? e.message : e);
                    reject(e);
                });
            } catch (e) {
                reject(e);
            }
        });
    };

    Web3WalletManager.prototype._setConnected = function (address) {
        this._isConnected = true;
        this._walletAddress = address;
        this._saveWalletToStorage(address);
    };

    Web3WalletManager.prototype._trySignWithAppWallet = function (appWallet, challenge) {
        const self = this;
        const hexMessage = self._stringToHex(challenge);
        const methods = [
            function () {
                if (typeof appWallet.request === 'function') {
                    return Promise.resolve(appWallet.request({
                        method: 'personal_sign',
                        params: [challenge, self._walletAddress]
                    }));
                }
                return Promise.reject(new Error('request personal_sign not available'));
            },
            function () {
                if (typeof appWallet.signMessage === 'function') {
                    return Promise.resolve(appWallet.signMessage(challenge, self._walletAddress));
                }
                return Promise.reject(new Error('signMessage not available'));
            },
            function () {
                if (typeof appWallet.sign === 'function') {
                    return Promise.resolve(appWallet.sign(challenge, self._walletAddress));
                }
                return Promise.reject(new Error('sign not available'));
            },
            function () {
                if (typeof appWallet.request === 'function') {
                    return Promise.resolve(appWallet.request({
                        method: 'eth_sign',
                        params: [self._walletAddress, hexMessage]
                    }));
                }
                return Promise.reject(new Error('request eth_sign not available'));
            }
        ];

        return new Promise(function (resolve, reject) {
            let lastError = null;
            let idx = 0;
            function next() {
                if (idx >= methods.length) {
                    return reject(new Error('所有 App 钱包签名方法均失败: ' + (lastError && lastError.message ? lastError.message : 'Unknown error')));
                }
                const m = methods[idx++];
                m().then(function (result) {
                    if (result && result.length >= 66) return resolve(result);
                    cc.log('[Web3WalletManager](App) 方法 ' + idx + ' 返回无效签名, 长度:', result ? result.length : 0);
                    next();
                }).catch(function (e) {
                    lastError = e;
                    cc.log('[Web3WalletManager](App) 方法 ' + idx + ' 失败:', e && e.message ? e.message : e);
                    next();
                });
            }
            next();
        });
    };

    Web3WalletManager.prototype._trySignWithEthereumAPI = function (provider, challenge) {
        const self = this;
        if (!provider || typeof provider.request !== 'function') {
            return Promise.reject(new Error('Ethereum provider not available'));
        }
        const hexMessage = self._stringToHex(challenge);
        const methods = [
            function () {
                // personal_sign 标准
                return Promise.resolve(provider.request({
                    method: 'personal_sign',
                    params: [challenge, self._walletAddress]
                }));
            },
            function () {
                // eth_signTypedData_v4 结构化签名
                const typedData = {
                    types: {
                        EIP712Domain: [],
                        Message: [{name: 'message', type: 'string'}]
                    },
                    domain: {},
                    primaryType: 'Message',
                    message: {message: challenge}
                };
                return Promise.resolve(provider.request({
                    method: 'eth_signTypedData_v4',
                    params: [self._walletAddress, JSON.stringify(typedData)]
                }));
            },
            function () {
                // eth_sign fallback
                return Promise.resolve(provider.request({
                    method: 'eth_sign',
                    params: [self._walletAddress, hexMessage]
                }));
            }
        ];

        return new Promise(function (resolve, reject) {
            let lastError = null;
            let idx = 0;
            function next() {
                if (idx >= methods.length) {
                    return reject(new Error('所有签名方法均失败: ' + (lastError && lastError.message ? lastError.message : 'Unknown error')));
                }
                const m = methods[idx++];
                m().then(function (result) {
                    if (result && result.length >= 66) return resolve(result);
                    cc.log('[Web3WalletManager](Eth) 方法 ' + idx + ' 返回无效签名, 长度:', result ? result.length : 0);
                    next();
                }).catch(function (e) {
                    lastError = e;
                    cc.log('[Web3WalletManager](Eth) 方法 ' + idx + ' 失败: ' + (e && e.message ? e.message : e) + ', code=' + (e && e.code ? e.code : 'N/A'));
                    next();
                });
            }
            next();
        });
    };

    Web3WalletManager.prototype._retryWithBackoff = function (fn, maxRetries, baseDelay) {
        const self = this;
        maxRetries = maxRetries || 3;
        baseDelay = baseDelay || 1000;
        return new Promise(function (resolve, reject) {
            let lastError = null;
            let attempt = 1;
            function doAttempt() {
                Promise.resolve().then(function () {
                    return fn();
                }).then(function (result) {
                    resolve(result);
                }).catch(function (error) {
                    lastError = error;
                    const errorCode = (error && error.code) ||
                                      (error && error.data && error.data.code) ||
                                      null;
                    const msg = error && error.message ? error.message : '';
                    const shouldRetry = errorCode === 4100 ||
                                        errorCode === -32603 ||
                                        (typeof msg === 'string' &&
                                            (msg.indexOf('No active wallet') >= 0 ||
                                             msg.indexOf('wallet not found') >= 0 ||
                                             msg.indexOf('not connected') >= 0));
                    if (!shouldRetry) return reject(error);
                    if (attempt >= maxRetries) return reject(lastError || new Error('重试失败'));
                    attempt++;
                    const delay = baseDelay * (attempt - 1);
                    cc.log('[Web3WalletManager] 可重试错误 code=' + errorCode + ', ' + delay + 'ms 后重试');
                    setTimeout(doAttempt, delay);
                });
            }
            doAttempt();
        });
    };

    // 挂到全局，这样 Cocos require 可以拿到
    module.exports = {
        Web3WalletManager: Web3WalletManager,
        WalletProviderType: WalletProviderType
    };
})();
