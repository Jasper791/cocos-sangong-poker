/*
 * 兑换房卡弹窗
 * ------------------------------------------------------------
 * 业务逻辑参照 card.ts 的兑换流程(获取代币配置 -> 选择代币 -> 输入校验 -> 链上购买):
 *   1. 代币配置 (TokenConfig) 数据结构与 card.ts 保持一致
 *   2. "获取代币配置" 这次数据请求改为使用本项目 CreateRoomDialog.js 里
 *      Global.API.hall.xxxRequest(data, callback, flag) 的调用方式,
 *      不再使用 card.ts 里的 GameNetwork.sendCommand(WebSocket RPC)
 *   3. 实际"兑换"(链上购买房卡)仍然需要钱包签名 + 合约调用(MetaMask + ethers),
 *      这一步和"数据请求方式"无关, 从 card.ts 原样移植过来, 否则兑换按钮点了也无法真正完成购买
 *
 */

/**
 * 代币配置信息结构 (与 card.ts TokenConfig 一致):
 * {
 *   tokenAddress:      String,  // 代币合约地址 (原生代币为 0xEeee...EEeE)
 *   symbol:            String,  // 代币符号, 如 USDT
 *   decimals:          Number,  // 代币精度
 *   roomcardPerToken:  String,  // 兑换比例, 形如 "1/10" 表示 1 代币能换的房卡分数比例
 *   minRoomCards:      String,  // 单次最小可兑换房卡数
 *   maxRoomCards:      String,  // 单次最大可兑换房卡数
 *   chainId:           String,  // 链 ID
 *   chainName:         String,  // 链名称
 *   chainSymbol:        String,  // (可选) 链原生代币符号
 *   contractAddress:   String,  // 兑换合约地址
 *   isActive:          Boolean, // 是否启用
 *   rpcUrl:            String,  // (可选) RPC 地址
 * }
 */

// ✅ 原生代币地址(与 card.ts / Vue 前端保持一致)
const NATIVE_TOKEN_ADDRESS = '0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE';

// ✅ ethers.js 走 CDN UMD 版本按需加载, 避免 Buffer 未定义问题(与 card.ts 一致)
let ethers = null;
function ensureEthersLoaded() {
	if (ethers) { return Promise.resolve(ethers); }
	if (window.ethers) {
		ethers = window.ethers;
		return Promise.resolve(ethers);
	}
	return new Promise(function (resolve, reject) {
		var script = document.createElement('script');
		script.src = 'https://cdn.jsdelivr.net/npm/ethers@5.7.2/dist/ethers.umd.min.js';
		script.onload = function () {
			ethers = window.ethers;
			resolve(ethers);
		};
		script.onerror = function () { reject(new Error('ethers.js 加载失败')); };
		document.head.appendChild(script);
	});
}

function fractionToNumber(value) {
	if (!value) { return 1; }
	var parts = String(value).split('/').map(Number);
	var a = parts[0], b = parts[1];
	if (!b) { return a || 1; }
	return a / b;
}

cc.Class({
	extends: cc.Component,

	properties: {
		// 关闭按钮
		closeBtnNode: cc.Node,

		// 兑换数量输入框(购买房卡数量)
		cardValue: cc.EditBox,

		// 代币类型 ToggleGroup 容器节点(动态生成代币单选框)
		tokenType: cc.Node,
		// 代币类型 Toggle 预制体
		tokenTogglePrefab: cc.Prefab,

		// 选中代币的详情展示
		symbolText: cc.Label,
		// 比例
		rateText: cc.Label,

		cardNumTipText: cc.Label,
		chainNameText: cc.Label,
		chainIdText: cc.Label,

		// 兑换(购买)按钮
		buyCardBtn: cc.Button,

		// 复用原字段: 展示"预计消耗代币数量"预览(原用于建房所需钻石数, 这里语义改为兑换预览)
		diamondCount: cc.Label,
	},

	start: function () {
		this.tokenConfigs = [];
		this.selectedTokenConfig = null;
		this.canClick = true;

		// if (this.closeBtnNode) {
		// 	this.closeBtnNode.on('click', this.onCloseClick, this);
		// }
		// if (this.buyCardBtn && this.buyCardBtn.node) {
		// 	this.buyCardBtn.node.on('click', this.onBuyCardBtnClick, this);
		// }

		this._initInputRestrictions();

		// 请求代币配置(数据请求方式参照 CreateRoomDialog 的 Global.API.hall.xxxRequest 调用惯例)
		this.requestTokenConfig();
	},

	onDestroy: function () {
		// if (this.closeBtnNode) { this.closeBtnNode.off('click', this.onCloseClick, this); }
		// if (this.buyCardBtn && this.buyCardBtn.node) { this.buyCardBtn.node.off('click', this.onBuyCardBtnClick, this); }
	},

	onCloseClick: function () {
		Global.DialogManager.destroyDialog(this);
	},

	/* ==================== 输入框限制 & 校验 ==================== */

	_initInputRestrictions: function () {
		if (!this.cardValue) { return; }
		this.cardValue.inputMode = cc.EditBox.InputMode.NUMERIC;

		this.cardValue.node.on('text-changed', this.validateCardInput, this);
		this.cardValue.node.on('editing-did-ended', this.validateCardInput, this);
	},

	validateCardInput: function () {
		try {
			if (!this.cardValue || !this.selectedTokenConfig) { return; }

			var input = this.cardValue.string || '';
			input = input.replace(/[^\d]/g, '');
			this.cardValue.string = input;

			this._updateCostPreview();

			if (!input) { return; }

			var inputValue = parseInt(input, 10);
			var min = parseFloat(this.selectedTokenConfig.minRoomCards);
			var max = parseFloat(this.selectedTokenConfig.maxRoomCards);

			if (inputValue < min) {
				this.cardValue.string = String(min);
				console.warn('[ExchangeCardDialog] 输入数量不能小于最小值', min);
			} else if (inputValue > max) {
				this.cardValue.string = String(max);
				console.warn('[ExchangeCardDialog] 输入数量不能大于最大值', max);
			}
			this._updateCostPreview();
		} catch (e) {
			console.error('[ExchangeCardDialog] validateCardInput err:', e);
		}
	},

	/* 预览: 当前输入的房卡数量按选中代币汇率, 大约需要消耗多少代币 */
	_updateCostPreview: function () {
		if (!this.diamondCount) { return; }
		if (!this.selectedTokenConfig || !this.cardValue || !this.cardValue.string) {
			this.diamondCount.string = '';
			return;
		}
		var buyCount = parseInt(this.cardValue.string, 10) || 0;
		var rate = fractionToNumber(this.selectedTokenConfig.roomcardPerToken) || 1;
		var needToken = buyCount * rate;
		this.diamondCount.string = '预计消耗 ' + this._formatNumber(String(needToken)) + ' ' + this.selectedTokenConfig.symbol;
	},

	/* ==================== 代币配置请求 & 渲染 ==================== */

	/*
	 * 请求代币配置
	 */
	requestTokenConfig: function () {
		console.log('[ExchangeCardDialog] 请求代币配置');
		try {
			Global.API.hall.getExchangeConfig(this._onTokenConfigResponse.bind(this));
		} catch (e) {
			console.error('[ExchangeCardDialog] requestTokenConfig err:', e);
			Global.DialogManager.addTipDialog('获取代币配置失败, 请稍后重试');
		}
	},

	/*
	 * 代币配置响应回调
	 */
	_onTokenConfigResponse: function (response) {
		console.log('[ExchangeCardDialog] 获取代币配置响应:', response);

		var responseData = response && response.msg ? response.msg : response;
		if (Array.isArray(responseData)) { responseData = { configs: responseData }; }

		var configs = responseData && (responseData.configs || responseData.tokenConfigs || responseData.list);
		if (Array.isArray(configs)) {
			this.tokenConfigs = configs;
			console.log('[ExchangeCardDialog] 获取到', this.tokenConfigs.length, '个代币配置');
			this._populateTokenTypeOptions();
			if (this.tokenConfigs.length > 0) {
				this._onTokenTypeChanged(this.tokenConfigs[0]);
			}
		} else {
			console.error('[ExchangeCardDialog] 获取代币配置失败: 响应数据格式不正确', response);
			Global.DialogManager.addTipDialog('代币配置数据格式不正确');
		}
	},

	/* 动态生成代币类型单选框 */
	_populateTokenTypeOptions: function () {
		if (!this.tokenConfigs || this.tokenConfigs.length === 0) {
			console.warn('[ExchangeCardDialog] 没有可用的代币配置');
			return;
		}
		if (!this.tokenType) {
			console.error('[ExchangeCardDialog] tokenType 容器节点未绑定');
			return;
		}
		if (!this.tokenTogglePrefab) {
			console.error('[ExchangeCardDialog] tokenTogglePrefab 预制体未绑定');
			return;
		}

		// 清空旧的 toggle
		var children = this.tokenType.children.slice();
		for (var i = 0; i < children.length; ++i) { children[i].destroy(); }
	
		console.log('this.tokenConfigs----->', this.tokenConfigs)

		var self = this;

		this.tokenConfigs.forEach(function (config, index) {
			var toggleNode = cc.instantiate(self.tokenTogglePrefab);
			toggleNode.name = 'TokenToggle_' + index;
			toggleNode.parent = self.tokenType;   // 设置 parent 后 onLoad 已执行

			var customToggle = toggleNode.getComponent('CustomToggole');
			if (customToggle) {
				// ✅ 用 SetString 改文字, 宽度才会自适应
				customToggle.SetString(config.tokenSymbol);
				customToggle.SetState(index === 0);

				customToggle.onStateChanged = function (isOn) {
					if (!isOn) {
						// ✅ 单选: 不允许把已选中的项取消掉
						customToggle.SetState(true);
						return;
					}
					self.tokenType.children.forEach(function (child) {
						if (child === toggleNode) { return; }
						var other = child.getComponent('CustomToggole');
						if (other) { other.SetState(false); }
					});
					self._onTokenTypeChanged(config);
				};
			}
		});

		// ✅ 全部创建完后, 让父容器重新排版
		var containerLayout = this.tokenType.getComponent(cc.Layout);
		if (containerLayout) { containerLayout.updateLayout(); }
	},

	/* 代币类型选择改变 */
	_onTokenTypeChanged: function (config) {
		this.selectedTokenConfig = config;
		console.log('_onTokenTypeChanged', config)
		const _max = this._formatNumber(config.maxRoomCards);
		const _min = this._formatNumber(config.minRoomCards);

		if (this.symbolText) {
			this.symbolText.string = `代币符号: ${config.tokenSymbol}`;
		}
		// 比例
		if (this.rateText) {
			this.rateText.string = `${config.roomcardPerToken}`;
		}

		if (this.chainNameText) {
			this.chainNameText.string = `链网络：${config.chainName}`;
		}

		if (this.chainIdText) {
			this.chainIdText.string = `链ID：${config.chainId}`;
		}

		if (this.cardNumTipText) {
			this.cardNumTipText.string = `最小兑换数量为${_min}，最大兑换数量为${_max}`;
		}
		// 最小兑换数量为10，最大兑换数量为1000

		if (this.cardValue && this.cardValue.string) {
			this.validateCardInput();
		} else {
			this._updateCostPreview();
		}

		console.log('[ExchangeCardDialog] 选择代币:', config.symbol, ', 链:', config.chainName);
	},

	/* ==================== 兑换(购买房卡)主流程 ==================== */

	onBuyCardBtnClick: function () {
		this._onBuyCardBtnClickImpl().catch(function (e) {
			console.error('[ExchangeCardDialog] onBuyCardBtnClick 顶层异常:', e && e.stack ? e.stack : e);
			try { Global.DialogManager.hideLoadingCircle && Global.DialogManager.hideLoadingCircle(); } catch (_) { }
			this.disableBuyButtonTemporarily(false);
		}.bind(this));
	},

	_onBuyCardBtnClickImpl: async function () {
		await ensureEthersLoaded();
		console.log('_onBuyCardBtnClickImpl------->')

		if (!this.selectedTokenConfig || !this.cardValue) {
			Global.DialogManager.addTipDialog('请选择代币类型并输入兑换数量');
			return;
		}

		var buyCount = parseInt(this.cardValue.string, 10);
		if (!buyCount || buyCount <= 0) {
			Global.DialogManager.addTipDialog('请输入有效的兑换数量');
			return;
		}

		var min = parseFloat(this.selectedTokenConfig.minRoomCards);
		var max = parseFloat(this.selectedTokenConfig.maxRoomCards);
		if (buyCount < min || buyCount > max) {
			Global.DialogManager.addTipDialog('兑换数量必须在 ' + min + ' - ' + max + ' 之间');
			return;
		}

		if (!this.canClick) { return; }

		var decimals = this.selectedTokenConfig.decimals;
		var roomcardPerToken = fractionToNumber(this.selectedTokenConfig.roomcardPerToken) || 1;
		var displayAmount = buyCount * roomcardPerToken;

		this.disableBuyButtonTemporarily(true);

		var tokenAmount = ethers.utils.parseUnits(displayAmount.toString(), decimals);

		var valid = await this._checkTokenBalance(tokenAmount);
		if (valid === null) {
			// 切链失败 / 合约不存在 / 查询出错, 提示已在 _checkTokenBalance 内弹出
			this.disableBuyButtonTemporarily(false);
			return;
		}
		if (!valid) {
			Global.DialogManager.addTipDialog('代币余额不足');
			this.disableBuyButtonTemporarily(false);
			return;
		}

		Global.DialogManager.addLoadingCircle();
		try {
			await this._callBuyRoomCardContract(buyCount);
		} finally {
			try { Global.DialogManager.removeLoadingCircle && Global.DialogManager.removeLoadingCircle(); } catch (_) { }
			this.disableBuyButtonTemporarily(false);
		}
	},

	disableBuyButtonTemporarily: function (isDisabled) {
		this.canClick = !isDisabled;
		if (this.buyCardBtn) { this.buyCardBtn.interactable = !isDisabled; }
	},

	isNativeToken: function (tokenAddress) {
		return String(tokenAddress).toLowerCase() === NATIVE_TOKEN_ADDRESS.toLowerCase();
	},

	/*
	 * 确保钱包当前在目标链上:
	 *   - 已在目标链: 直接返回
	 *   - 不在: 请求 wallet_switchEthereumChain 切换
	 *   - 钱包里没有该链(错误码 4902): 用配置里的 rpcUrl 请求 wallet_addEthereumChain 添加
	 * 注意: 必须在创建 Web3Provider 之前调用, 切链后需要重新 new Provider(ethers v5 会缓存网络)
	 */
	_ensureChain: async function () {
		var cfg = this.selectedTokenConfig;
		if (!cfg || !cfg.chainId) { return; }

		var targetChainId = '0x' + Number(cfg.chainId).toString(16);
		var current = await window.ethereum.request({ method: 'eth_chainId' });
		if (String(current).toLowerCase() === targetChainId.toLowerCase()) { return; }

		console.log('[ExchangeCardDialog] 当前链:', current, ', 目标链:', targetChainId, ', 请求切换...');
		try {
			await window.ethereum.request({
				method: 'wallet_switchEthereumChain',
				params: [{ chainId: targetChainId }],
			});
		} catch (err) {
			var code = err && (err.code !== undefined ? err.code :
				(err.data && err.data.originalError ? err.data.originalError.code : undefined));
			if (code === 4902) {
				if (!cfg.rpcUrl) { throw new Error('钱包未添加该链, 且配置缺少 rpcUrl'); }
				console.log('[ExchangeCardDialog] 钱包未添加该链, 请求添加:', cfg.chainName);
				await window.ethereum.request({
					method: 'wallet_addEthereumChain',
					params: [{
						chainId: targetChainId,
						chainName: cfg.chainName,
						rpcUrls: [cfg.rpcUrl],
						nativeCurrency: {
							name: cfg.chainSymbol || 'ETH',
							symbol: cfg.chainSymbol || 'ETH',
							decimals: 18,
						},
					}],
				});
			} else {
				throw err; // 4001 = 用户拒绝切换
			}
		}

		// 再确认一次是否真的切过去了
		var after = await window.ethereum.request({ method: 'eth_chainId' });
		if (String(after).toLowerCase() !== targetChainId.toLowerCase()) {
			throw new Error('未能切换到目标链: ' + cfg.chainName);
		}
	},

	/*
	 * 检查钱包余额
	 * @param needAmount 已转换为最小单位(wei)的需求数量
	 * @return true=余额足够, false=余额不足, null=检查过程出错(已弹提示, 调用方直接中止即可)
	 */
	_checkTokenBalance: async function (needAmount) {
		try {
			if (!this.selectedTokenConfig) {
				console.error('[ExchangeCardDialog] 未选择代币');
				return false;
			}
			if (!window.ethereum) {
				Global.DialogManager.addTipDialog('未检测到 MetaMask 钱包, 请先安装');
				return null;
			}
			await ensureEthersLoaded();

			// ✅ 先确保钱包在目标链上, 再创建 provider
			try {
				await this._ensureChain();
			} catch (chainErr) {
				console.error('[ExchangeCardDialog] 切换链失败:', chainErr, chainErr && chainErr.message ? chainErr.message : chainErr);
				if (chainErr && chainErr.code === 4001) {
					Global.DialogManager.addTipDialog('已取消切换网络');
				} else {
					Global.DialogManager.addTipDialog('请先将钱包切换到 ' + this.selectedTokenConfig.chainName + ' 网络');
				}
				return null;
			}

			var provider = new ethers.providers.Web3Provider(window.ethereum);
			var signer = provider.getSigner();
			var walletAddress = await signer.getAddress();
			console.log('[ExchangeCardDialog] 钱包地址:', walletAddress);

			var tokenAddress = this.selectedTokenConfig.tokenAddress;
			var decimals = this.selectedTokenConfig.decimals;
			var balance;

			if (this.isNativeToken(tokenAddress)) {
				balance = await provider.getBalance(walletAddress);
				console.log('[ExchangeCardDialog] 钱包原生币余额:', ethers.utils.formatEther(balance));
			} else {
				// 目标地址在当前链上没有合约代码时, balanceOf 会返回 0x 并抛 CALL_EXCEPTION, 这里提前识别
				var code = await provider.getCode(tokenAddress);
				if (!code || code === '0x') {
					console.error('[ExchangeCardDialog] 当前链上不存在该代币合约, 请检查 tokenAddress / chainId 配置:', tokenAddress);
					Global.DialogManager.addTipDialog('代币合约在当前网络不存在, 请检查网络或联系客服');
					return null;
				}
				var erc20ABI = ['function balanceOf(address owner) view returns (uint256)'];
				var tokenContract = new ethers.Contract(tokenAddress, erc20ABI, provider);
				balance = await tokenContract.balanceOf(walletAddress);
				console.log('[ExchangeCardDialog] 钱包' + this.selectedTokenConfig.symbol + '余额:',
					ethers.utils.formatUnits(balance, decimals));
			}

			if (balance.lt(needAmount)) {
				console.warn('[ExchangeCardDialog] 余额不足, 需要:', ethers.utils.formatUnits(needAmount, decimals),
					', 当前:', ethers.utils.formatUnits(balance, decimals));
				return false;
			}
			return true;
		} catch (e) {
			console.error('[ExchangeCardDialog] 检查余额失败:', e, e && e.message ? e.message : e);
			Global.DialogManager.addTipDialog('查询余额失败, 请检查钱包网络后重试');
			return null;
		}
	},

	/*
	 * 调用合约购买房卡(完整流程: 授权 + 购买), 与 card.ts callBuyRoomCardContract 一致
	 * 合约方法: purchaseRoomCards(address _token, uint256 _tokenAmount)
	 */
	_callBuyRoomCardContract: async function (buyCount) {
		if (!this.selectedTokenConfig) {
			console.error('[ExchangeCardDialog] 未选择代币配置');
			return;
		}
		if (!cc.sys.isBrowser) {
			console.error('[ExchangeCardDialog] 当前仅支持 Web 平台');
			Global.DialogManager.addTipDialog('当前仅支持 Web 平台兑换');
			return;
		}
		if (!window.ethereum) {
			console.error('[ExchangeCardDialog] 未检测到 MetaMask 钱包');
			Global.DialogManager.addTipDialog('未检测到 MetaMask 钱包, 请先安装');
			return;
		}

		var contractAddress = this.selectedTokenConfig.contractAddress;
		var tokenAddress = this.selectedTokenConfig.tokenAddress;
		var decimals = this.selectedTokenConfig.decimals;

		try {
			await ensureEthersLoaded();

			// ✅ 确保钱包在目标链上(用户可能在余额检查之后又手动切了链)
			await this._ensureChain();

			var provider = new ethers.providers.Web3Provider(window.ethereum);
			var signer = provider.getSigner();
			var walletAddress = await signer.getAddress();
			console.log('[ExchangeCardDialog] 确认钱包地址:', walletAddress);

			var tokensPerRoomCard = fractionToNumber(this.selectedTokenConfig.roomcardPerToken) || 1;
			var totalTokens = (buyCount * tokensPerRoomCard).toString();
			var tokenAmount = ethers.utils.parseUnits(totalTokens, decimals);

			console.log('[ExchangeCardDialog] ========== 开始兑换房卡流程 ==========');
			console.log('[ExchangeCardDialog] 合约地址:', contractAddress, ', 代币地址:', tokenAddress,
				', 房卡数量:', buyCount, ', 兑换比例:', this.selectedTokenConfig.roomcardPerToken,
				', 需要代币(wei):', tokenAmount.toString());

			var isNative = this.isNativeToken(tokenAddress);
			var adjustedTokenAmount = ethers.BigNumber.from(tokenAmount.toString());

			if (!isNative) {
				console.log('[ExchangeCardDialog] [步骤1/2] 检查代币授权...');
				var isApproved = await this._checkTokenAllowance(signer, walletAddress, tokenAddress, contractAddress, adjustedTokenAmount, decimals);
				if (!isApproved) {
					console.log('[ExchangeCardDialog] [步骤2/2] 授权不足, 发起代币授权...');
					await this._approveToken(signer, tokenAddress, contractAddress, adjustedTokenAmount);
					console.log('[ExchangeCardDialog] 代币授权成功');
				} else {
					console.log('[ExchangeCardDialog] 当前授权充足, 跳过授权步骤');
				}
			} else {
				console.log('[ExchangeCardDialog] 原生代币无需授权, 跳过授权步骤');
			}

			console.log('[ExchangeCardDialog] [步骤3/3] 发起购买房卡交易...');
			var txHash = await this._executePurchase(signer, contractAddress, tokenAddress,
				isNative ? tokenAmount : adjustedTokenAmount, isNative);

			console.log('[ExchangeCardDialog] 交易已发送, 哈希:', txHash);
			console.log('[ExchangeCardDialog] ========== 兑换房卡流程完成 ==========');

			this._notifyExchangeSuccess(buyCount, txHash);
		} catch (error) {
			console.error('[ExchangeCardDialog] 合约调用失败:',error, error && error.message ? error.message : error);
			if (error && error.code === 4001) {
				Global.DialogManager.addTipDialog('已取消交易签名/切换网络');
			} else if (error && error.message && error.message.indexOf('insufficient funds') !== -1) {
				Global.DialogManager.addTipDialog('账户余额不足');
			} else {
				Global.DialogManager.addTipDialog('兑换失败, 请稍后重试');
			}
			throw error;
		}
	},

	_checkTokenAllowance: async function (signer, owner, tokenAddress, spender, amount, decimals) {
		try {
			var erc20ABI = ['function allowance(address owner, address spender) view returns (uint256)'];
			var tokenContract = new ethers.Contract(tokenAddress, erc20ABI, signer);
			var allowance = await tokenContract.allowance(owner, spender);
			console.log('[ExchangeCardDialog] 当前授权额度:', ethers.utils.formatUnits(allowance, decimals || 18));
			return allowance.gte(amount);
		} catch (e) {
			console.warn('[ExchangeCardDialog] 检查授权失败:', e && e.message ? e.message : e);
			return false;
		}
	},

	_approveToken: async function (signer, tokenAddress, spender, amount) {
		var erc20ABI = ['function approve(address spender, uint256 amount) returns (bool)'];
		var tokenContract = new ethers.Contract(tokenAddress, erc20ABI, signer);
		console.log('[ExchangeCardDialog] 正在发起代币授权...');
		var tx = await tokenContract.approve(spender, amount);
		console.log('[ExchangeCardDialog] 授权交易已发送, 哈希:', tx.hash);
		var receipt = await tx.wait();
		if (receipt.status !== 1) { throw new Error('授权交易失败'); }
		console.log('[ExchangeCardDialog] 授权交易已确认, 区块号:', receipt.blockNumber);
	},

	_executePurchase: async function (signer, contractAddress, tokenAddress, tokenAmount, isNative) {
		var contractABI = ['function purchaseRoomCards(address _token, uint256 _tokenAmount) payable'];
		var contract = new ethers.Contract(contractAddress, contractABI, signer);
		var gasLimit = ethers.BigNumber.from('2000000');

		var tx;
		if (isNative) {
			tx = await contract.purchaseRoomCards(tokenAddress, tokenAmount, { value: tokenAmount, gasLimit: gasLimit });
		} else {
			tx = await contract.purchaseRoomCards(tokenAddress, tokenAmount, { gasLimit: gasLimit });
		}
		console.log('[ExchangeCardDialog] 购买交易已发送, 哈希:', tx.hash);
		var receipt = await tx.wait();
		if (receipt.status !== 1) { throw new Error('购买交易失败'); }
		console.log('[ExchangeCardDialog] 购买交易已确认, 区块号:', receipt.blockNumber);
		return tx.hash;
	},

	/*
	 * 兑换成功: 链上交易已发出/确认, 服务端通常通过监听链上事件自动入账(与 card.ts 一致, 不做同步等待),
	 * 这里仅做本地提示; 如果项目需要主动通知服务端登记该笔兑换, 可以按 CreateRoomDialog 的请求方式加一次:
	 *   Global.API.hall.notifyExchangeSuccessRequest({ txHash: txHash, buyCount: buyCount }, callback, 1);
	 * (方法名同样是推测命名, 需要对照 Global.API.hall 实际实现确认是否需要这一步、以及真实方法名)
	 */
	_notifyExchangeSuccess: function (buyCount, txHash) {
		console.log('[ExchangeCardDialog] 兑换成功, 房卡数量:', buyCount, ', 交易哈希:', txHash);
		Global.DialogManager.addTipDialog('兑换成功! 已购买 ' + buyCount + ' 张房卡, 到账中...');
		this._pollRoomCardBalance();
	},

	/*
	 * 服务端是监听链上事件后异步入账, tx.wait() 返回时未必已入账,
	 * 所以每隔几秒查一次房卡余额, 发现变化后同步到 UserModel 并通知大厅刷新。
	 * 注意: 回调里不使用 this, 弹窗被关闭销毁后轮询仍可继续。
	 */
	_pollRoomCardBalance: function () {
		var oldCard = Number(Global.UserModel.roomCard) || 0;
		var tries = 0, maxTries = 10, interval = 3000;

		var poll = function () {
			// 期间如果已被服务端推送(UpdateUserInfoPush)更新过, 就不用再查了
			if ((Number(Global.UserModel.roomCard) || 0) !== oldCard) { return; }
			tries++;
			Global.API.hall.getRoomCardBalanceRequest(function (res) {
				console.log('[ExchangeCardDialog] 房卡余额响应:', res);
				var balance = Global.UserModel.parseRoomCardBalance(res);

				if (!isNaN(balance) && balance !== oldCard) {
					Global.UserModel.setProperties({ roomCard: balance });
					Global.MessageCallback.emitMessage('UpdateUserInfoUI');
					return;
				}
				if (tries < maxTries) { setTimeout(poll, interval); }
			});
		};
		setTimeout(poll, interval);
	},

	/* ==================== 工具方法 ==================== */

	_formatNumber: function (value) {
		if (!value) { return '0'; }
		var num = parseFloat(value);
		if (isNaN(num)) { return value; }
		return num.toString();
	},
});
